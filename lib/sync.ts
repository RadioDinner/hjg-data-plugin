// Sync orchestration: pull CoachAccountable (read-only, budget-guarded), apply
// HJG categorization/exclusion, and upsert the ca_* mirror tables. Each run is
// recorded in sync_runs. The dashboard reads only from the mirror, never CA.

import { getAdminClient } from "./supabase-admin.js";
import { CAClient } from "./ca.js";
import { makeTracker, BudgetExhaustedError, type BudgetTracker } from "./budget.js";
import {
  categorizeAppointmentName,
  isExcludedClientName,
  CONVERSION_OFFERING_IDS,
} from "./config.js";
import { caDateParts } from "./metrics.js";
import { deriveMenteeCaRecords, toMenteeCaUpsertRow } from "./menteeJourney.js";
import { planClientIdClaims } from "./notionCsv.js";
import { isJyfCourseName } from "./pipelineLegs.js";
import type {
  CAAppointment,
  SyncTrigger,
  CaCoachRow,
  CaClientRow,
  CaAppointmentRow,
  CaOfferingRow,
  CaOfferingSubmissionRow,
  CaEngagementRow,
  CaInvoiceRow,
  CaEngagementTemplateRow,
  CaCourseParticipantRow,
} from "./types.js";

export class SyncInProgressError extends Error {
  constructor() {
    super("A sync is already running");
    this.name = "SyncInProgressError";
  }
}

export interface SyncResult {
  runId: string | null;
  status: "success" | "error";
  callsMade: number;
  recordsSynced: number;
  years: number[];
  error?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function dateParts(raw: string | undefined): {
  date: string | null;
  year: number | null;
  month: number | null;
} {
  const p = caDateParts(raw ?? "");
  if (!p) return { date: null, year: null, month: null };
  return { date: `${p.year}-${pad2(p.month1)}-${pad2(p.day)}`, year: p.year, month: p.month1 };
}

function fullName(first?: string, last?: string, name?: string): string {
  return (name ?? [first, last].filter(Boolean).join(" ")).trim();
}

// Mirror-only appointment status for rows CoachAccountable no longer returns for
// the synced window (deleted in CA, or rescheduled outside the window). NOT a CA
// value — CA's own are A / C / P / D. Rows are marked rather than deleted so they
// stay auditable in Raw data and any discovery_outcomes stay attached; if CA ever
// returns the row again, the upsert overwrites status from CA, so it self-heals.
export const MIRROR_STATUS_GONE = "X";

// One CA appointment → one ca_appointments row. Pure, so it's unit-testable.
// `syncedAt` stamps the row with THIS run's timestamp (the DB default only fires
// on insert, so without it an upsert left synced_at frozen at first sight and
// the mirror could not tell which rows CA had stopped returning).
export function toAppointmentRow(a: CAAppointment, syncedAt: string): CaAppointmentRow {
  const dp = dateParts(a.startDate);
  const da = dateParts(a.dateAdded);
  return {
    id: a.ID,
    coach_id: a.CoachID ?? null,
    client_id: a.ClientID ?? null,
    engagement_id: a.EngagementID ?? null,
    name: a.name ?? "",
    category: categorizeAppointmentName(a.name),
    status: a.status,
    counts_in_engagement: a.countsInEngagement ?? null,
    start_raw: a.startDate ?? null,
    end_raw: a.endDate ?? null,
    start_date: dp.date,
    start_year: dp.year,
    start_month: dp.month,
    date_added_raw: a.dateAdded ?? null,
    date_added: da.date,
    date_added_year: da.year,
    date_added_month: da.month,
    synced_at: syncedAt,
  };
}

// After a successful appointment upsert: any mirror row whose start_date is inside
// the window CA was asked for, but whose synced_at predates this run, was NOT in
// CA's response — it was deleted in CA or moved outside the window — so it must
// stop counting. Returns how many rows were newly marked.
async function markAppointmentsGone(
  admin: ReturnType<typeof getAdminClient>,
  window: { from: string; to: string },
  runSyncedAt: string,
): Promise<number> {
  const { count, error } = await admin
    .from("ca_appointments")
    .update({ status: MIRROR_STATUS_GONE }, { count: "exact" })
    .gte("start_date", window.from)
    .lte("start_date", window.to)
    .lt("synced_at", runSyncedAt)
    .neq("status", MIRROR_STATUS_GONE);
  if (error) throw new Error(`mark gone ca_appointments: ${error.message}`);
  return count ?? 0;
}

export function syncYears(): number[] {
  const env = process.env.SYNC_YEARS;
  if (env && env.trim()) {
    const years = env
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 2000 && n < 3000);
    if (years.length) return [...new Set(years)].sort((a, b) => a - b);
  }
  const current = new Date().getFullYear();
  return [current - 2, current - 1, current];
}

// Strip anything resembling the CA credentials from an error string before it is
// stored or returned.
function sanitizeError(e: unknown): string {
  let msg = e instanceof Error ? e.message : String(e);
  for (const secret of [
    process.env.CA_API_ID,
    process.env.CA_API_KEY,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  ]) {
    if (secret) msg = msg.split(secret).join("[redacted]");
  }
  return msg.slice(0, 500);
}

async function chunkedUpsert<T extends object>(
  admin: ReturnType<typeof getAdminClient>,
  table: string,
  rows: T[],
): Promise<number> {
  if (rows.length === 0) return 0;
  const size = 500;
  let written = 0;
  for (let i = 0; i < rows.length; i += size) {
    const batch = rows.slice(i, i + size);
    const { error } = await admin.from(table).upsert(batch, { onConflict: "id" });
    if (error) throw new Error(`upsert ${table}: ${error.message}`);
    written += batch.length;
  }
  return written;
}

// Pull CoachAccountable engagement templates and upsert the ca_engagement_templates
// mirror. Shared by the full sync and the standalone "Refresh templates" endpoint.
async function syncEngagementTemplateRows(
  admin: ReturnType<typeof getAdminClient>,
  ca: CAClient,
): Promise<number> {
  const templates = await ca.getEngagementTemplates();
  const rows: CaEngagementTemplateRow[] = templates.map((t) => ({
    id: t.ID,
    name: t.name ?? null,
    managing_coach_id: t.managingCoachID ?? null,
    duration: t.duration ?? null,
    allocation_unit: t.allocationUnit ?? null,
    allocation: t.allocation ?? null,
  }));
  return chunkedUpsert(admin, "ca_engagement_templates", rows);
}

// Pull who is in the "JumpStart Your Freedom" Course(s) and when each started,
// into ca_course_participants. A participant's start date is day 1 of their
// course timeline (the first lesson going out): the JumpStart point of the
// pipeline-timing card (Metrics 011). Only courses whose name reads as JYF are
// pulled (1 call for the course list + 2 per matching course).
async function syncJyfCourseParticipantRows(
  admin: ReturnType<typeof getAdminClient>,
  ca: CAClient,
  warnings: string[],
): Promise<number> {
  const courses = await ca.getCourses();
  const jyf = courses.filter((c) => isJyfCourseName(c.name));
  if (jyf.length === 0) {
    const names = courses.map((c) => c.name ?? `#${c.ID}`).join("; ");
    warnings.push(`No JumpStart Your Freedom course found by name. Courses: ${names || "none"}`);
    return 0;
  }
  const rows: CaCourseParticipantRow[] = [];
  for (const course of jyf) {
    const courseName = course.name ?? null;
    for (const p of await ca.getCourseClientParticipants(course.ID)) {
      rows.push({
        id: `c:${p.ID}`,
        participant_id: p.ID,
        kind: "client",
        course_id: course.ID,
        course_name: courseName,
        client_id: p.ClientID ?? null,
        client_name: fullName(p.clientFirstName, p.clientLastName) || null,
        group_name: null,
        start_raw: p.startDate ?? null,
        start_date: dateParts(p.startDate).date,
        day_of: p.dayOf ?? null,
        is_paused: p.isPaused ?? null,
        is_complete: p.isComplete ?? null,
        date_completed: dateParts(p.dateCompleted).date,
      });
    }
    // Group runs are best-effort: most accounts add clients one by one.
    try {
      for (const g of await ca.getCourseGroupParticipants(course.ID)) {
        for (const m of g.includedMembers ?? []) {
          if (m.ClientID == null) continue;
          rows.push({
            id: `g:${g.ID}:${m.ClientID}`,
            participant_id: g.ID,
            kind: "group",
            course_id: course.ID,
            course_name: courseName,
            client_id: m.ClientID,
            client_name: m.clientName ?? null,
            group_name: g.groupName ?? null,
            start_raw: g.startDate ?? null,
            start_date: dateParts(g.startDate).date,
            day_of: g.dayOf ?? null,
            is_paused: g.isPaused ?? null,
            is_complete: g.isComplete ?? null,
            date_completed: dateParts(g.dateCompleted).date,
          });
        }
      }
    } catch (e) {
      if (e instanceof BudgetExhaustedError) throw e;
      warnings.push(`Course group participants skipped (${courseName}): ${sanitizeError(e)}`);
    }
  }
  return chunkedUpsert(admin, "ca_course_participants", rows);
}

// Standalone refresh of just the engagement-template mirror — for the Company
// options "Refresh templates" button, which shouldn't require a full sync. Its CA
// call is budget-guarded AND recorded in sync_runs (a short "manual" row) so the
// daily cap accounts for refreshes too — getUsedToday sums sync_runs.calls_made,
// so without the row a repeated Refresh would silently bypass the cap.
export async function syncEngagementTemplates(): Promise<{ count: number }> {
  const admin = getAdminClient();
  const tracker: BudgetTracker = await makeTracker(admin);
  const ca = new CAClient(() => tracker.spend());
  let count = 0;
  let status: "success" | "error" = "success";
  let error: string | null = null;
  try {
    count = await syncEngagementTemplateRows(admin, ca);
    return { count };
  } catch (e) {
    status = "error";
    error = sanitizeError(e);
    throw e;
  } finally {
    // Best-effort accounting write — never mask the real result/error.
    try {
      await admin.from("sync_runs").insert({
        trigger: "manual",
        status,
        finished_at: new Date().toISOString(),
        calls_made: tracker.callsMade,
        records_synced: count,
        error,
      });
    } catch {
      /* accounting row is best-effort */
    }
  }
}

export async function runSync(trigger: SyncTrigger): Promise<SyncResult> {
  const admin = getAdminClient();

  // Refuse to start if another run is in flight (best-effort serialization).
  const { data: running, error: runningErr } = await admin
    .from("sync_runs")
    .select("id")
    .eq("status", "running")
    .limit(1);
  if (runningErr) throw new Error(`sync_runs check: ${runningErr.message}`);
  if (running && running.length > 0) throw new SyncInProgressError();

  const { data: inserted, error: insErr } = await admin
    .from("sync_runs")
    .insert({ trigger, status: "running" })
    .select("id")
    .single();
  if (insErr || !inserted) throw new Error(`sync_runs insert: ${insErr?.message ?? "no row"}`);
  const runId = inserted.id as string;

  const years = syncYears();
  const from = `${years[0]}-01-01`;
  const to = `${years[years.length - 1]}-12-31`;

  const tracker: BudgetTracker = await makeTracker(admin);
  const ca = new CAClient(() => tracker.spend());

  let records = 0;
  const warnings: string[] = [];
  try {
    // Core data, sequential to keep call accounting clean. A failure here is a
    // real error (the dashboard's headline metrics depend on it).
    const coaches = await ca.getCoaches(true);
    const clients = await ca.getClients(true);
    // includeCanceled: CA omits canceled appointments by default, so a call
    // canceled AFTER its first sync was simply never returned again and its
    // mirror row kept status "A" forever — phantom discovery calls and meetings.
    // With it on, the same single call also returns the "C" rows and every
    // reader's status = 'A' filter drops them. (Pending "P" requests stay out.)
    const appointments = await ca.getAppointments({
      dateFrom: from,
      dateTo: to,
      includeCanceled: true,
    });

    const coachRows: CaCoachRow[] = coaches.map((c) => ({
      id: c.ID,
      name: fullName(c.firstName, c.lastName, c.name) || null,
      first_name: c.firstName ?? null,
      last_name: c.lastName ?? null,
      email: c.email ?? null,
      is_active: c.isActive ?? null,
    }));

    const clientRows: CaClientRow[] = clients.map((c) => {
      const full = fullName(c.firstName, c.lastName, c.name);
      return {
        id: c.ID,
        coach_id: c.CoachID ?? null, // CA primary coach = the mentee's owner
        name: full || null,
        first_name: c.firstName ?? null,
        last_name: c.lastName ?? null,
        email: c.email ?? null,
        is_active: c.isActive ?? null,
        is_excluded: isExcludedClientName(full, c.firstName, c.lastName),
      };
    });

    const apptSyncedAt = new Date().toISOString();
    const apptRows: CaAppointmentRow[] = appointments.map((a) => toAppointmentRow(a, apptSyncedAt));

    records += await chunkedUpsert(admin, "ca_coaches", coachRows);
    records += await chunkedUpsert(admin, "ca_clients", clientRows);
    records += await chunkedUpsert(admin, "ca_appointments", apptRows);

    // Rows CA stopped returning for the window (deleted / moved out) → status X.
    // Guarded: an empty response would otherwise mark the whole window gone.
    if (appointments.length === 0) {
      warnings.push("CA returned 0 appointments; stale-row pass skipped");
    } else {
      const gone = await markAppointmentsGone(admin, { from, to }, apptSyncedAt);
      if (gone > 0) {
        warnings.push(
          `${gone} appointment(s) no longer returned by CA marked status ${MIRROR_STATUS_GONE}`,
        );
      }
    }

    // Offerings/submissions feed only the sales panel, and the submissions
    // function name is unconfirmed (SPEC.md s7). Best-effort: a failure here
    // leaves the core sync intact and is reported as a warning, not a failure.
    // Budget exhaustion is the exception — it's a hard stop, so it propagates.
    try {
      const offerings = await ca.getOfferings();
      const submissions = await ca.getOfferingSubmissions({ dateFrom: from, dateTo: to });

      const offeringRows: CaOfferingRow[] = offerings.map((o) => ({ id: o.ID, name: o.name }));
      const submissionRows: CaOfferingSubmissionRow[] = submissions.map((s) => {
        const dp = dateParts(s.dateAdded);
        return {
          id: s.ID,
          offering_id: s.OfferingID ?? null,
          client_id: s.ClientID ?? null,
          client_invoice_id: s.ClientInvoiceID ?? null,
          offering_name: s.offeringName ?? null,
          client_name: s.clientName ?? null,
          client_email: s.clientEmail ?? null,
          amount_paid: Number(s.amountPaid) || 0,
          tracking_data: s.trackingData ?? null,
          date_added_raw: s.dateAdded ?? null,
          date_added: dp.date,
          date_year: dp.year,
          date_month: dp.month,
        };
      });

      records += await chunkedUpsert(admin, "ca_offerings", offeringRows);
      records += await chunkedUpsert(admin, "ca_offering_submissions", submissionRows);
    } catch (e) {
      if (e instanceof BudgetExhaustedError) throw e;
      warnings.push(`Offerings/submissions skipped: ${sanitizeError(e)}`);
    }

    // Engagements feed the pipeline-stage timeline (Journeys tab). READ-ONLY:
    // only Engagement.getAll is called; nothing is written back to CA. Pulled in
    // one unfiltered request. Best-effort like offerings — a failure here leaves
    // the core sync intact and is reported as a warning. Budget exhaustion still
    // hard-stops.
    try {
      const engagements = await ca.getEngagements({ includeAppointments: false });
      const engagementRows: CaEngagementRow[] = engagements.map((e) => {
        const sd = dateParts(e.startDate);
        const ed = dateParts(e.endDate);
        const dc = dateParts(e.dateClosed);
        const da = dateParts(e.dateAdded);
        const ni = dateParts(e.nextInvoiceDate);
        return {
          id: e.ID,
          type: e.type ?? null,
          client_id: e.ClientID ?? null,
          company_id: e.CompanyID ?? null,
          coach_id: e.CoachID ?? null,
          with_name: e.withName ?? null,
          name: e.name ?? null,
          start_raw: e.startDate ?? null,
          start_date: sd.date,
          end_raw: e.endDate ?? null,
          end_date: ed.date,
          allocation_units: e.allocationUnits ?? null,
          allocation: e.allocation ?? null,
          allocation_used_a: e.allocationUsedA ?? null,
          allocation_used_p: e.allocationUsedP ?? null,
          allocation_used_v: e.allocationUsedV ?? null,
          allocation_per_client: e.allocationPerClient ?? null,
          is_complete: e.isComplete ?? null,
          is_canceled: e.isCanceled ?? null,
          date_closed_raw: e.dateClosed ?? null,
          date_closed: dc.date,
          date_added_raw: e.dateAdded ?? null,
          date_added: da.date,
          next_invoice_raw: e.nextInvoiceDate ?? null,
          next_invoice_date: ni.date,
        };
      });
      try {
        records += await chunkedUpsert(admin, "ca_engagements", engagementRows);
      } catch (err) {
        // Pre-9963 database: the next-invoice columns don't exist yet. Retry
        // without them so the engagement mirror keeps refreshing, and say so in
        // the run note (the Margins tab reads next_invoice_date for "scheduled").
        if (!/next_invoice/i.test(String(err))) throw err;
        const legacy = engagementRows.map((r) => {
          const copy: Record<string, unknown> = { ...r };
          delete copy.next_invoice_raw;
          delete copy.next_invoice_date;
          return copy;
        });
        records += await chunkedUpsert(admin, "ca_engagements", legacy);
        warnings.push(
          "Engagements: next invoice date not stored — apply migration 9963_ca_engagements_next_invoice.sql and re-sync",
        );
      }
    } catch (e) {
      if (e instanceof BudgetExhaustedError) throw e;
      warnings.push(`Engagements skipped: ${sanitizeError(e)}`);
    }

    // Invoices feed the staff/mentor payment tool (a coach earns a % of a
    // mentee's monthly revenue). READ-ONLY: only Invoice.getAll is called.
    // `dateOf` is the service month the revenue belongs to. Best-effort like
    // engagements — a failure here leaves the core sync intact and is reported
    // as a warning. Budget exhaustion still hard-stops.
    try {
      const invoices = await ca.getInvoices({ dateFrom: from, dateTo: to });
      const invoiceRows: CaInvoiceRow[] = invoices.map((inv) => {
        const dof = dateParts(inv.dateOf);
        const dad = dateParts(inv.dateAdded);
        const ddu = dateParts(inv.dateDue);
        return {
          id: inv.ID,
          invoice_number: inv.invoiceNumber ?? null,
          client_id: inv.ClientID ?? null,
          company_id: inv.CompanyID ?? null,
          first_name: inv.firstName ?? null,
          last_name: inv.lastName ?? null,
          client_name: fullName(inv.firstName, inv.lastName) || null,
          email: inv.email ?? null,
          company_name: inv.companyName ?? null,
          currency: inv.currency ?? null,
          amount: inv.amount ?? null,
          amount_paid: inv.amountPaid ?? null,
          tax_rate: inv.taxRate ?? null,
          date_added_raw: inv.dateAdded ?? null,
          date_added: dad.date,
          date_of_raw: inv.dateOf ?? null,
          date_of: dof.date,
          date_of_year: dof.year,
          date_of_month: dof.month,
          date_due_raw: inv.dateDue ?? null,
          date_due: ddu.date,
          line_items: inv.lineItemSet ?? null,
          payments: inv.paymentSet ?? null,
        };
      });
      records += await chunkedUpsert(admin, "ca_invoices", invoiceRows);
    } catch (e) {
      if (e instanceof BudgetExhaustedError) throw e;
      warnings.push(`Invoices skipped: ${sanitizeError(e)}`);
    }

    // Engagement templates feed the Payment-groups grid (which templates count
    // toward which staff group's payout). Cheap (one call), best-effort like the
    // other satellite data — a failure here doesn't sink the core sync.
    try {
      records += await syncEngagementTemplateRows(admin, ca);
    } catch (e) {
      if (e instanceof BudgetExhaustedError) throw e;
      warnings.push(`Engagement templates skipped: ${sanitizeError(e)}`);
    }

    // JumpStart Your Freedom course start dates feed the pipeline-timing card
    // (Metrics 011). Best-effort; before migration 9959 the upsert fails and
    // the run note names the migration.
    try {
      records += await syncJyfCourseParticipantRows(admin, ca, warnings);
    } catch (e) {
      if (e instanceof BudgetExhaustedError) throw e;
      const msg = sanitizeError(e);
      warnings.push(
        /ca_course_participants/i.test(msg)
          ? "JYF course start dates not stored: apply migration 9959_ca_course_participants.sql and re-sync"
          : `JYF course participants skipped: ${msg}`,
      );
    }

    // Materialize the Mentee-management CA layer from the freshly-synced mirror.
    // Writes ONLY the ca_* columns of `mentees` (onConflict client_id), so a sync
    // refreshes the objective history without ever touching the hand layer (status,
    // *_override, notes, is_test). Best-effort: a failure (e.g. `mentees` not yet
    // migrated to the 9975 schema) is a warning, not a hard sync failure. Budget
    // exhaustion still hard-stops.
    try {
      const today = new Date().toISOString().slice(0, 10);
      const [cl, en, ap, co, sub] = await Promise.all([
        admin.from("ca_clients").select("id,name,coach_id,is_excluded"),
        admin
          .from("ca_engagements")
          .select("id,client_id,name,start_date,end_date,is_complete,is_canceled"),
        admin
          .from("ca_appointments")
          .select("client_id,coach_id,engagement_id,category,start_date")
          .eq("status", "A"),
        admin.from("ca_coaches").select("id,name"),
        admin.from("ca_offering_submissions").select("client_id,offering_id,date_added"),
      ]);
      const firstErr = cl.error || en.error || ap.error || co.error || sub.error;
      if (firstErr) throw new Error(firstErr.message);
      const purchases = (sub.data ?? [])
        .filter(
          (s) =>
            s.offering_id != null &&
            CONVERSION_OFFERING_IDS.includes(s.offering_id) &&
            s.client_id != null &&
            s.date_added,
        )
        .map((s) => ({ clientId: s.client_id as number, date: s.date_added as string }));
      const caRecords = deriveMenteeCaRecords({
        clients: (cl.data ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          coachId: c.coach_id ?? null,
          isExcluded: !!c.is_excluded,
        })),
        engagements: (en.data ?? []).map((e) => ({
          id: e.id,
          clientId: e.client_id ?? null,
          name: e.name,
          startDate: e.start_date,
          endDate: e.end_date,
          isComplete: !!e.is_complete,
          isCanceled: !!e.is_canceled,
        })),
        appointments: (ap.data ?? []).map((a) => ({
          clientId: a.client_id ?? null,
          coachId: a.coach_id ?? null,
          engagementId: a.engagement_id ?? null,
          category: a.category ?? "other",
          date: a.start_date,
        })),
        coaches: (co.data ?? []).map((c) => ({ id: c.id, name: c.name })),
        purchases,
        today,
        basis: "first_meeting",
      });
      // Claim Notion-only rows (client_id NULL) by name so the upsert MERGES the
      // CA zone onto them instead of inserting a duplicate row for the same person.
      const { data: exRows } = await admin
        .from("mentees")
        .select("id,client_id,ca_name,notion_name,name_override");
      const existing = (
        (exRows ?? []) as {
          id: string;
          client_id: number | null;
          ca_name: string | null;
          notion_name: string | null;
          name_override: string | null;
        }[]
      ).map((r) => ({
        id: r.id,
        clientId: r.client_id,
        name: r.name_override ?? r.notion_name ?? r.ca_name,
      }));
      for (const c of planClientIdClaims(
        existing,
        caRecords.map((r) => ({ clientId: r.clientId, name: r.name })),
      )) {
        await admin.from("mentees").update({ client_id: c.clientId }).eq("id", c.id);
      }
      const syncedAt = new Date().toISOString();
      const caRows = caRecords.map((r) => toMenteeCaUpsertRow(r, syncedAt));
      for (let i = 0; i < caRows.length; i += 500) {
        const batch = caRows.slice(i, i + 500);
        const { error } = await admin.from("mentees").upsert(batch, { onConflict: "client_id" });
        if (error) throw new Error(error.message);
      }
    } catch (e) {
      if (e instanceof BudgetExhaustedError) throw e;
      warnings.push(`Mentee materialize skipped: ${sanitizeError(e)}`);
    }

    await admin
      .from("sync_runs")
      .update({
        status: "success",
        finished_at: new Date().toISOString(),
        calls_made: tracker.callsMade,
        records_synced: records,
        error: warnings.length ? warnings.join(" · ") : null,
      })
      .eq("id", runId);

    return {
      runId,
      status: "success",
      callsMade: tracker.callsMade,
      recordsSynced: records,
      years,
      error: warnings.length ? warnings.join(" · ") : undefined,
    };
  } catch (e) {
    const error = sanitizeError(e);
    await admin
      .from("sync_runs")
      .update({
        status: "error",
        finished_at: new Date().toISOString(),
        calls_made: tracker.callsMade,
        records_synced: records,
        error,
      })
      .eq("id", runId);

    return {
      runId,
      status: "error",
      callsMade: tracker.callsMade,
      recordsSynced: records,
      years,
      error:
        e instanceof BudgetExhaustedError
          ? `Daily CA call budget reached (cap ${e.capDaily}). Partial data synced.`
          : error,
    };
  }
}
