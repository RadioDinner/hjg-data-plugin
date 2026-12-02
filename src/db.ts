// Browser-side data access. The dashboard reads the CA mirror and reads/writes
// discovery outcomes directly via supabase-js; row-level security enforces that
// only signed-in staff can touch them.

import { supabase } from "./lib/supabase";
import {
  CONVERSION_OFFERING_IDS,
  PIPELINE_TIERS,
  engagementTier,
  type PipelineTier,
} from "../lib/config";
import {
  computeJyfVsMentoring,
  computeJyfVsMentoringAsOf,
  engagementStateAsOf,
  type CohortEngagementInput,
  type CohortEngagementAsOfInput,
  type JyfVsMentoring,
  type JyfVsMentoringAsOf,
  type AsOfState,
  parseJyfCohortOverrides,
  serializeJyfCohortOverrides,
  JYF_COHORT_OVERRIDES_KEY as JYF_OVERRIDES_KEY,
  type JyfCohortOverrides,
} from "../lib/cohort";

export { PIPELINE_TIERS, engagementTier };
export type { PipelineTier };
import {
  resolveDiscoveryOutcome,
  todayYmd,
  type DiscoveryOutcomeValue,
  type ResolvedOutcome,
  type ResolvedOutcomeSource,
} from "../lib/conversion";

export { resolveDiscoveryOutcome };
export type { DiscoveryOutcomeValue, ResolvedOutcome, ResolvedOutcomeSource };

import {
  computePayReport,
  computePayTimeline,
  distinctServiceMonths,
  payoutMonths,
  PAY_RAMP,
  parseRampSpec,
  formatRampSpec,
  daysInMonth,
} from "../lib/pay";
import type {
  PayInvoiceInput,
  PayEngagementInput,
  PayReport,
  PayTimeline,
  PayMonth,
  PayLedgerRow,
  PayMenteeLine,
  PayLineSource,
  PayLineSourceLineItem,
  LineItemPayStatus,
  PayInvoicePayment,
  PayInvoiceLineItem,
} from "../lib/pay";
export {
  computePayReport,
  computePayTimeline,
  distinctServiceMonths,
  payoutMonths,
  PAY_RAMP,
  parseRampSpec,
  formatRampSpec,
  daysInMonth,
};
export type {
  PayReport,
  PayTimeline,
  PayMonth,
  PayLedgerRow,
  PayInvoiceInput,
  PayEngagementInput,
  PayMenteeLine,
  PayLineSource,
  PayLineSourceLineItem,
  LineItemPayStatus,
  PayInvoicePayment,
  PayInvoiceLineItem,
};

// Pure "Build payout" review math (per-line include/exclude/override + totals),
// re-exported so the frontend imports lib through db.ts — same pattern as above.
import {
  summarizeBuild,
  effectiveLinePayout,
  effectiveLineTotal,
  payoutAfterExclusions,
  payLineSourceKey,
  payLineItemKey,
  excludedInvoiceSet,
  excludedLineItemSet,
  includedLineItemSet,
  sourceIsClassified,
  sourceAutoBasis,
  lineItemCounts,
  lineItemsSplittable,
  sourceIncludedBilled,
  sourceRecognizedAfterExclusions,
  isDefaultLineState,
  DEFAULT_LINE_STATE,
  payoutDetailCsvRows,
  PAYOUT_DETAIL_CSV_COLUMNS,
  extraPayCsvRows,
  standingHourlyRate,
} from "../lib/payBuild";
import type {
  BuildLineState,
  BuildLineInput,
  BuildSummary,
  BuildStatus,
  BuildDetailLine,
} from "../lib/payBuild";
export {
  summarizeBuild,
  effectiveLinePayout,
  effectiveLineTotal,
  payoutAfterExclusions,
  payLineSourceKey,
  payLineItemKey,
  excludedInvoiceSet,
  excludedLineItemSet,
  includedLineItemSet,
  sourceIsClassified,
  sourceAutoBasis,
  lineItemCounts,
  lineItemsSplittable,
  sourceIncludedBilled,
  sourceRecognizedAfterExclusions,
  isDefaultLineState,
  DEFAULT_LINE_STATE,
  payoutDetailCsvRows,
  PAYOUT_DETAIL_CSV_COLUMNS,
  extraPayCsvRows,
  standingHourlyRate,
};
export type { BuildLineState, BuildLineInput, BuildSummary, BuildStatus, BuildDetailLine };

// Printable mentor pay stub (one-page summary + per-invoice breakdown), built
// from a Build-payout review — pure model + self-contained HTML (lib/payStub).
import { buildPayStubModel, payStubHtml, monthLabelLong } from "../lib/payStub";
import type {
  PayStubModel,
  PayStubInput,
  StubMenteeRow,
  StubInvoice,
  StubItem,
  StubItemDisposition,
} from "../lib/payStub";
export { buildPayStubModel, payStubHtml, monthLabelLong };

// Hourly (timesheet) staff pay — pure math + printable stub (lib/hourlyPay).
import {
  normalizeEntries,
  hoursTotal,
  hourlyTotal,
  laborTotal,
  entryRate,
  entryAmount,
  hasCustomRates,
  parseEntries,
  buildHourlyStubModel,
  hourlyStubHtml,
} from "../lib/hourlyPay";
import type { HourlyEntry, HourlyStubModel, HourlyStubInput } from "../lib/hourlyPay";
export {
  normalizeEntries,
  hoursTotal,
  hourlyTotal,
  laborTotal,
  entryRate,
  entryAmount,
  hasCustomRates,
  parseEntries,
  buildHourlyStubModel,
  hourlyStubHtml,
};
export type { HourlyEntry, HourlyStubModel, HourlyStubInput };
// Piece work — flat per-unit pay, shared by the hourly and mentor builders.
import {
  normalizePieces,
  pieceAmount,
  piecesTotal,
  piecesQty,
  parsePieces,
  emptyPiece,
} from "../lib/pieceWork";
import type { PieceEntry } from "../lib/pieceWork";
export { normalizePieces, pieceAmount, piecesTotal, piecesQty, parsePieces, emptyPiece };
export type { PieceEntry };
// Unmigrated-database save fallback (which migration owns a missing column).
import { PAYOUT_BUILD_COLUMN_MIGRATIONS, saveWithFallback } from "../lib/schemaFallback";
export type {
  PayStubModel,
  PayStubInput,
  StubMenteeRow,
  StubInvoice,
  StubItem,
  StubItemDisposition,
};

// Pay stubs by email (session 021): the PDF layout (lib/payStubPdf) and the
// recipient rules the server also enforces (lib/paystubEmail).
export { mentorStubPdfDoc, hourlyStubPdfDoc } from "../lib/payStubPdf";
export type { PdfDocDefinition } from "../lib/payStubPdf";
export {
  resolveMentorPayEmail,
  resolveHourlyPayEmail,
  isValidEmail,
  periodLabel,
  PAY_EMAIL_SOURCE_LABEL,
} from "../lib/paystubEmail";
export type { ResolvedPayEmail, PayEmailSource } from "../lib/paystubEmail";

// Payment groups (engagement templates × staff groups; Company options §451).
import {
  parsePayGroupsConfig,
  serializePayGroupsConfig,
  payEligibleForGroup,
  lineItemEligibleForGroup,
  findGroup,
  groupHasTemplates,
  normalizeTemplateName,
  slugifyGroupName,
  MENTORS_GROUP_ID,
  DEFAULT_PAY_GROUPS_CONFIG,
} from "../lib/payGroups";
import type { PayGroup, PayGroupsConfig } from "../lib/payGroups";
export {
  parsePayGroupsConfig,
  serializePayGroupsConfig,
  payEligibleForGroup,
  lineItemEligibleForGroup,
  findGroup,
  groupHasTemplates,
  normalizeTemplateName,
  slugifyGroupName,
  MENTORS_GROUP_ID,
  DEFAULT_PAY_GROUPS_CONFIG,
};
export type { PayGroup, PayGroupsConfig };

// Payment-run scheduling (Build payout §203/§204): default service month +
// per-month payment completion.
import { prevYm, defaultServiceMonth, monthPayProgress } from "../lib/paySchedule";
import type { MonthPayProgress } from "../lib/paySchedule";
export { prevYm, defaultServiceMonth, monthPayProgress };
export type { MonthPayProgress };

// User permissions bones (Admin §405): tab access per user.
import {
  APP_TABS,
  APP_TAB_KEYS,
  APP_ROLES,
  DEFAULT_ROLE_TABS,
  normalizeRole,
  resolveAllowedTabs,
} from "../lib/permissions";
import type { AppRole, AppTabDef, AppUserLike } from "../lib/permissions";
export { APP_TABS, APP_TAB_KEYS, APP_ROLES, DEFAULT_ROLE_TABS, normalizeRole, resolveAllowedTabs };
export type { AppRole, AppTabDef, AppUserLike };

// "Transition to..." options for the Update Mentee tab (§552) — org-editable in
// Company options, seeded by migration 9967.
import {
  parseTransitionOptions,
  serializeTransitionOptions,
  DEFAULT_TRANSITION_OPTIONS,
  MENTEE_TRANSITION_OPTIONS_KEY,
} from "../lib/transitionOptions";
export {
  parseTransitionOptions,
  serializeTransitionOptions,
  DEFAULT_TRANSITION_OPTIONS,
  MENTEE_TRANSITION_OPTIONS_KEY,
};

// Pure period-comparison helpers (Metrics "Compare" mode), re-exported so the
// frontend imports lib through db.ts — same pattern as the pay engine above.
export {
  COMPARE_PRESETS,
  ASOF_PRESETS,
  asOfDate,
  derivePeriodB,
  delta,
  shiftMonths,
} from "../lib/compare";
export type {
  CompareKey,
  ComparePreset,
  AsOfKey,
  AsOfPreset,
  Delta,
  Range as ComparePeriod,
} from "../lib/compare";

// Pure mentor-capacity helpers (1-on-1 mentees per coach, excluding group slots).
export { oneOnOneMenteesByCoach, groupSlotKeys } from "../lib/capacity";
export type { CapacityAppt } from "../lib/capacity";

// Pure Margins helpers ("Margins on Mentoring" — per-mentee margin per meeting).
import {
  isMentoringTier,
  type MarginInvoiceInput,
  type MarginMeetingInput,
  type MarginEngagementInput,
  type TierMemberInput,
  type MentorPayBuildInput,
} from "../lib/margins";
export {
  computeMenteeMargin,
  computeTierMargins,
  computeMentorPayCost,
  DEFAULT_TIER_PRICES,
  projectScheduledInvoices,
  invoiceTier,
  invoiceStatus,
  clampShare,
  addMonths,
  isMentoringTier,
  DEFAULT_MENTOR_SHARE,
  MENTORING_TIERS,
  TIER_MEETINGS_PER_MONTH,
} from "../lib/margins";
export type {
  MarginInvoiceInput,
  MarginMeetingInput,
  MarginEngagementInput,
  MenteeMarginInputs,
  MenteeMarginReport,
  MarginMonthRow,
  MarginInvoiceRow,
  MarginMeetingRow,
  MarginEngagementRow,
  ScheduledInvoices,
  InvoiceStatus,
  TierMemberInput,
  TierMarginInputs,
  TierMarginReport,
  TierMarginRow,
  TierMemberRow,
  MentorPayBuildInput,
  MentorPayCostInputs,
  MentorPayCostMonth,
  MentorPayCostMentor,
  MentorPayCostReport,
} from "../lib/margins";

// Pure "Meetings to Freedom!" metric (all 1-on-1 meetings per mentee, by outcome).
export {
  computeMeetingsToFreedom,
  applyFreedomStatus,
  freedomDistribution,
  FREEDOM_OUTCOMES,
  FREEDOM_OUTCOME_LABELS,
} from "../lib/freedom";
export type {
  FreedomMenteeInput,
  FreedomRow,
  FreedomReport,
  FreedomOutcome,
  FreedomStats,
} from "../lib/freedom";

// Pure "JYF vs Active Mentoring" cohort snapshot (open engagements by phase).
// computeJyfVsMentoring / the input + result types are imported at the top (used
// by fetchJyfVsMentoring below) and re-exported here for the view.
export { computeJyfVsMentoring, computeJyfVsMentoringAsOf, engagementStateAsOf };
export {
  jyfVsMentoringRoster,
  jyfGroupMembers,
  diffMembers,
  JYF_COHORT_LABELS,
  JYF_ASSIGNMENT_LABELS,
  JYF_COHORT_OVERRIDES_KEY,
  DEFAULT_JYF_COHORT_OVERRIDES,
  jyfEngagementNames,
  setJyfOverride,
  countJyfOverrides,
  resolveJyfCohort,
  autoJyfCohort,
} from "../lib/cohort";
export type { JyfCohortOverrides, JyfCohortAssignment, JyfEngagementNameRow } from "../lib/cohort";
export type {
  CohortEngagementInput,
  CohortEngagementAsOfInput,
  JyfVsMentoring,
  JyfVsMentoringAsOf,
  AsOfState,
};
export type {
  MentoringTier,
  JyfCohortKey,
  JyfRosterRow,
  JyfGroupKey,
  JyfMember,
} from "../lib/cohort";

// Pure Journeys per-stage color logic (gradient interpolation + config resolution).
export {
  STAGE_KEYS,
  STAGE_LABELS,
  STAGE_COUNT,
  DEFAULT_STAGE_COLORS,
  DEFAULT_STAGE_COLOR_CONFIG,
  DEFAULT_GRADIENT_FROM,
  DEFAULT_GRADIENT_TO,
  gradientColors,
  resolveStageColors,
  parseStageColorConfig,
  stageColorsFromRaw,
  serializeStageColorConfig,
} from "../lib/stageColors";
export type { StageKey, StageColorMode, StageColorConfig } from "../lib/stageColors";

// Pure conversion-rate trend-window logic (Metrics conversion card + its Company option).
export {
  DEFAULT_TREND_WINDOW,
  parseTrendWindow,
  serializeTrendWindow,
  trendWindowLabel,
  rollingConversionTrend,
} from "../lib/conversionTrend";
export type { TrendWindow, TrendUnit, TrendCall, TrendPoint } from "../lib/conversionTrend";

// Pure pipeline stage-date logic (engagement-start vs first-meeting basis).
import { type StageBasis } from "../lib/journey";
export type { StageBasis };

// Pure cohort-comparison logic for the Pipeline-timing "Compare start-date
// cohorts" tool (windowing + per-cohort roll-up).
export {
  monthsAgoYmd,
  inStartWindow,
  summarizeCohort,
  startWindowLabel,
  COHORT_TIERS,
} from "../lib/cohortCompare";
export type {
  CohortJourneyInput,
  CohortStats,
  CohortTier,
  StartWindow,
} from "../lib/cohortCompare";

// Pure CA-layer derivation + effective view-model for the rewritten Mentee
// management system (migration 9974 — three write zones: ca_* / notion_* / hand).
import { deriveMenteeCaRecords, toMenteeCaUpsertRow } from "../lib/menteeJourney";
import { toEffectiveMentee, type EffectiveMentee, type MenteeMgmtStatus } from "../lib/menteeView";
import {
  planNotionUpsert,
  planClientIdClaims,
  type NotionImportRow,
  type ExistingMentee,
} from "../lib/notionCsv";
import { computeMeetingsToFreedom } from "../lib/freedom";
export {
  toEffectiveMentee,
  reachedStage,
  aggregateLegDurations,
  mapNotionStatus,
  NOTION_STATUS_MAP,
  MENTEE_STATUSES,
  MENTEE_EXIT_STATUSES,
  OUT_OF_FUNNEL_STATUSES,
  FUNNEL_STAGES,
} from "../lib/menteeView";
export type {
  EffectiveMentee,
  FunnelStage,
  MenteeMgmtStatus,
  MenteeConflict,
  NotionStatusMapping,
} from "../lib/menteeView";
export { computeFunnel } from "../lib/menteeFunnel";
import { EMPTY_LEG_INPUTS, type PipelineLegInputs } from "../lib/pipelineLegs";
export { computePipelineLegs, EMPTY_LEG_INPUTS, JYF_LEGS_STARTED_SINCE } from "../lib/pipelineLegs";
export type { LegDetail, LegMember, PipelineLegInputs } from "../lib/pipelineLegs";
export type { FunnelReport, FunnelStageStat, FunnelExits } from "../lib/menteeFunnel";
// Notion CSV ingestion (pure parse/match; the upsert lives in upsertMenteeNotion).
export {
  parseCsv,
  parseNotionCsv,
  buildHeaderIndex,
  mapRowToNotion,
  stripNotionLink,
  normalizeName,
  reconcileCoach,
  parseNotionDate,
  planNotionUpsert,
  planClientIdClaims,
  DEFAULT_NOTION_MAP,
} from "../lib/notionCsv";
export type {
  NotionImportRow,
  NotionColumnMap,
  NotionUpsertPlan,
  ExistingMentee,
  CaIdentity,
} from "../lib/notionCsv";

// This client's qualifying (supervised JumpStart) purchase dates, keyed by
// client id and sorted ascending. Empty when nothing counts toward conversion.
async function fetchConversionPurchasesByClient(
  clientIds: number[],
): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>();
  if (!clientIds.length || !CONVERSION_OFFERING_IDS.length) return out;
  const chunk = 200;
  for (let i = 0; i < clientIds.length; i += chunk) {
    const slice = clientIds.slice(i, i + chunk);
    const { data, error } = await supabase
      .from("ca_offering_submissions")
      .select("client_id,date_added")
      .in("offering_id", CONVERSION_OFFERING_IDS)
      .in("client_id", slice)
      .not("date_added", "is", null);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { client_id: number | null; date_added: string | null }[]) {
      if (r.client_id == null || r.date_added == null) continue;
      const arr = out.get(r.client_id);
      if (arr) arr.push(r.date_added);
      else out.set(r.client_id, [r.date_added]);
    }
  }
  for (const arr of out.values()) arr.sort();
  return out;
}

// A discovery-call appointment pulled from the CA mirror, joined with whatever
// outcome staff have recorded against it.
export interface DiscoveryCall {
  appointmentId: number;
  clientId: number | null;
  prospect: string;
  type: "phone" | "zoom" | "other";
  date: string | null; // YYYY-MM-DD (account-local)
  month: number | null;
  outcomeId: string | null;
  outcome: DiscoveryOutcomeValue | null; // manual override, if any
  followUpOn: string | null;
  notes: string | null;
  // Resolved status: the manual override when present, otherwise the rule's
  // verdict. `autoOutcome` is always the rule's verdict (shown even when an
  // override hides it, so staff can see what the data says).
  resolvedOutcome: DiscoveryOutcomeValue;
  source: ResolvedOutcomeSource;
  resolvedReason: string;
  autoOutcome: DiscoveryOutcomeValue;
  autoReason: string;
}

export interface SyncRun {
  id: string;
  trigger: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  calls_made: number;
  records_synced: number;
  error: string | null;
}

function err<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? ([] as unknown)) as T;
}

// --- Discovery calls (mirror appointments + recorded outcomes) ---

export async function fetchDiscoveryCalls(year: number): Promise<DiscoveryCall[]> {
  const appts = err<
    {
      id: number;
      client_id: number | null;
      category: string;
      start_date: string | null;
      start_month: number | null;
    }[]
  >(
    await supabase
      .from("ca_appointments")
      .select("id,client_id,category,start_date,start_month")
      .in("category", ["discoveryPhone", "discoveryZoom"])
      .eq("start_year", year)
      .eq("status", "A")
      .order("start_date", { ascending: false }),
  );

  const clientIds = [
    ...new Set(appts.map((a) => a.client_id).filter((x): x is number => x != null)),
  ];
  const clientRows = clientIds.length
    ? err<{ id: number; name: string | null; is_excluded: boolean }[]>(
        await supabase.from("ca_clients").select("id,name,is_excluded").in("id", clientIds),
      )
    : [];
  const clientMap = new Map(clientRows.map((c) => [c.id, c]));

  const apptIds = appts.map((a) => a.id);
  const outcomeRows = apptIds.length
    ? err<
        {
          id: string;
          appointment_id: number;
          outcome: DiscoveryOutcomeValue;
          follow_up_on: string | null;
          notes: string | null;
        }[]
      >(
        await supabase
          .from("discovery_outcomes")
          .select("id,appointment_id,outcome,follow_up_on,notes")
          .in("appointment_id", apptIds),
      )
    : [];
  const outcomeMap = new Map(outcomeRows.map((o) => [o.appointment_id, o]));

  const purchasesByClient = await fetchConversionPurchasesByClient(clientIds);
  const today = todayYmd();

  const calls: DiscoveryCall[] = [];
  for (const a of appts) {
    const client = a.client_id != null ? clientMap.get(a.client_id) : undefined;
    if (client?.is_excluded) continue; // skip placeholder / group "clients"
    const o = outcomeMap.get(a.id);
    const manual = o?.outcome ?? null;
    const purchases = a.client_id != null ? (purchasesByClient.get(a.client_id) ?? []) : [];
    const auto = resolveDiscoveryOutcome({
      callDate: a.start_date,
      manual: null,
      conversionPurchaseDates: purchases,
      today,
    });
    const resolved = manual
      ? resolveDiscoveryOutcome({
          callDate: a.start_date,
          manual,
          conversionPurchaseDates: purchases,
          today,
        })
      : auto;
    calls.push({
      appointmentId: a.id,
      clientId: a.client_id,
      prospect: client?.name ?? (a.client_id != null ? `#${a.client_id}` : "Unknown"),
      type:
        a.category === "discoveryPhone"
          ? "phone"
          : a.category === "discoveryZoom"
            ? "zoom"
            : "other",
      date: a.start_date,
      month: a.start_month,
      outcomeId: o?.id ?? null,
      outcome: manual,
      followUpOn: o?.follow_up_on ?? null,
      notes: o?.notes ?? null,
      resolvedOutcome: resolved.outcome,
      source: resolved.source,
      resolvedReason: resolved.reason,
      autoOutcome: auto.outcome,
      autoReason: auto.reason,
    });
  }
  return calls;
}

export async function setDiscoveryOutcome(
  createdBy: string,
  call: { appointmentId: number; clientId: number; existingId: string | null },
  values: { outcome: DiscoveryOutcomeValue; followUpOn: string | null; notes: string | null },
): Promise<void> {
  if (call.existingId) {
    const { error } = await supabase
      .from("discovery_outcomes")
      .update({ outcome: values.outcome, follow_up_on: values.followUpOn, notes: values.notes })
      .eq("id", call.existingId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("discovery_outcomes").insert({
      appointment_id: call.appointmentId,
      client_id: call.clientId,
      outcome: values.outcome,
      follow_up_on: values.followUpOn,
      notes: values.notes,
      created_by: createdBy,
    });
    if (error) throw new Error(error.message);
  }
}

// Remove a manual override so the call reverts to its automatic outcome.
export async function clearDiscoveryOutcome(id: string): Promise<void> {
  const { error } = await supabase.from("discovery_outcomes").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// --- Appointments in a date range (powers the Metrics dashboard) ---

export type ApptCategory = "mentoring" | "discoveryPhone" | "discoveryZoom";

export interface RangeAppt {
  id: number;
  category: ApptCategory;
  // True for multi-mentee GROUP sessions (In Depth / Tracking Together). These
  // carry category "mentoring" so they count in meeting/mentee metrics, but the
  // capacity calc excludes them so group attendees don't inflate a mentor's
  // 1-on-1 utilization. See GROUP_SESSION_CONTAINS in lib/config.ts.
  isGroup: boolean;
  name: string;
  date: string | null; // YYYY-MM-DD (account-local)
  // Exact CA start datetime (mentoring rows only; null for discovery). Lets the
  // capacity calc spot multi-client time slots that `date` (day-only) can't.
  startRaw: string | null;
  clientId: number | null;
  clientName: string;
  coachId: number | null;
  coachName: string;
}

// Shape returned by the appointment pagers below. `start_raw` is the exact CA
// start datetime (mentoring rows only; null for discovery) — used by the capacity
// calc to detect multi-client time slots.
interface PagedAppt {
  id: number;
  category: ApptCategory;
  is_group: boolean;
  name: string;
  date: string | null;
  start_raw: string | null;
  client_id: number | null;
  coach_id: number | null;
}

// Page ca_appointments for the given categories, filtering/normalizing on the
// supplied date column. `date` in the result is the column we counted by.
// `categories` are raw DB category values. The "group" category (multi-mentee
// In-Depth / Tracking-Together sessions) is surfaced as `category: "mentoring"`
// with `is_group: true`, so every mentoring metric keeps counting it while the
// capacity calc can drop group attendees (see GROUP_SESSION_CONTAINS in config).
async function pageAppts(
  categories: string[],
  dateCol: "start_date" | "date_added",
  from: string,
  to: string,
): Promise<PagedAppt[]> {
  const pageSize = 1000;
  const out: PagedAppt[] = [];
  for (let f = 0; ; f += pageSize) {
    const { data, error } = await supabase
      .from("ca_appointments")
      .select(`id,category,name,client_id,coach_id,start_raw,${dateCol}`)
      .in("category", categories)
      .eq("status", "A")
      .gte(dateCol, from)
      .lte(dateCol, to)
      .order(dateCol, { ascending: true })
      .range(f, f + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as Record<string, unknown>[];
    for (const r of batch) {
      const isGroup = r.category === "group";
      out.push({
        id: r.id as number,
        category: isGroup ? "mentoring" : (r.category as ApptCategory),
        is_group: isGroup,
        name: r.name as string,
        date: (r[dateCol] as string | null) ?? null,
        start_raw: (r.start_raw as string | null) ?? null,
        client_id: (r.client_id as number | null) ?? null,
        coach_id: (r.coach_id as number | null) ?? null,
      });
    }
    if (batch.length < pageSize) break;
  }
  return out;
}

// Discovery appointments counted by SIGNUP date (date_added), falling back to
// the scheduled date when date_added isn't populated yet (e.g. before a re-sync
// backfills it), so the metric is never blank during the transition.
async function pageDiscovery(from: string, to: string): Promise<PagedAppt[]> {
  const pageSize = 1000;
  const out: PagedAppt[] = [];
  for (let f = 0; ; f += pageSize) {
    const { data, error } = await supabase
      .from("ca_appointments")
      .select("id,category,name,client_id,coach_id,start_date,date_added")
      .in("category", ["discoveryPhone", "discoveryZoom"])
      .eq("status", "A")
      .or(
        `and(date_added.gte.${from},date_added.lte.${to}),and(date_added.is.null,start_date.gte.${from},start_date.lte.${to})`,
      )
      .order("id", { ascending: true })
      .range(f, f + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as Record<string, unknown>[];
    for (const r of batch) {
      out.push({
        id: r.id as number,
        category: r.category as ApptCategory,
        is_group: false,
        name: r.name as string,
        date: (r.date_added as string | null) ?? (r.start_date as string | null) ?? null,
        start_raw: null,
        client_id: (r.client_id as number | null) ?? null,
        coach_id: (r.coach_id as number | null) ?? null,
      });
    }
    if (batch.length < pageSize) break;
  }
  return out;
}

// Appointments that count within [from, to] (inclusive, YYYY-MM-DD), status
// active, placeholder/group clients excluded, enriched with prospect/mentor
// names. Mentee meetings are counted by the SCHEDULED date; discovery calls are
// counted by the SIGNUP/booking date (dateAdded). `date` carries whichever date
// the row is counted by.
export async function fetchRangeAppointments(from: string, to: string): Promise<RangeAppt[]> {
  const [mentoring, discovery, excludedSet] = await Promise.all([
    pageAppts(["mentoring", "group"], "start_date", from, to),
    pageDiscovery(from, to),
    fetchTestClientIds(),
  ]);
  const rows = [...mentoring, ...discovery];

  const clientIds = [
    ...new Set(rows.map((r) => r.client_id).filter((x): x is number => x != null)),
  ];
  const coachIds = [...new Set(rows.map((r) => r.coach_id).filter((x): x is number => x != null))];

  const clientMap = new Map<number, { name: string | null; is_excluded: boolean }>();
  if (clientIds.length) {
    const { data, error } = await supabase
      .from("ca_clients")
      .select("id,name,is_excluded")
      .in("id", clientIds);
    if (error) throw new Error(error.message);
    for (const c of (data ?? []) as { id: number; name: string | null; is_excluded: boolean }[]) {
      clientMap.set(c.id, { name: c.name, is_excluded: c.is_excluded });
    }
  }

  const coachMap = new Map<number, string | null>();
  if (coachIds.length) {
    const { data, error } = await supabase.from("ca_coaches").select("id,name").in("id", coachIds);
    if (error) throw new Error(error.message);
    for (const c of (data ?? []) as { id: number; name: string | null }[])
      coachMap.set(c.id, c.name);
  }

  return rows
    .filter(
      (r) =>
        r.client_id == null ||
        (!clientMap.get(r.client_id)?.is_excluded && !excludedSet.has(r.client_id)),
    )
    .map((r) => ({
      id: r.id,
      category: r.category,
      isGroup: r.is_group,
      name: r.name,
      date: r.date,
      startRaw: r.start_raw,
      clientId: r.client_id,
      clientName:
        (r.client_id != null ? clientMap.get(r.client_id)?.name : null) ??
        (r.client_id != null ? `#${r.client_id}` : "Unknown"),
      coachId: r.coach_id,
      coachName:
        (r.coach_id != null ? coachMap.get(r.coach_id) : null) ??
        (r.coach_id != null ? `#${r.coach_id}` : "Unknown"),
    }));
}

// Recorded outcomes for the given appointment ids, keyed by appointment id.
export async function fetchOutcomesByAppointment(
  apptIds: number[],
): Promise<Map<number, DiscoveryOutcomeValue>> {
  const out = new Map<number, DiscoveryOutcomeValue>();
  const chunk = 200;
  for (let i = 0; i < apptIds.length; i += chunk) {
    const slice = apptIds.slice(i, i + chunk);
    if (!slice.length) break;
    const { data, error } = await supabase
      .from("discovery_outcomes")
      .select("appointment_id,outcome")
      .in("appointment_id", slice);
    if (error) throw new Error(error.message);
    for (const o of (data ?? []) as {
      appointment_id: number | null;
      outcome: DiscoveryOutcomeValue;
    }[]) {
      if (o.appointment_id != null) out.set(o.appointment_id, o.outcome);
    }
  }
  return out;
}

// Resolve each discovery appointment to its outcome (manual override or the
// automatic rule), keyed by appointment id. Powers the Metrics conversion panel.
export async function fetchResolvedOutcomes(
  appts: { id: number; clientId: number | null; date: string | null }[],
): Promise<Map<number, ResolvedOutcome>> {
  const result = new Map<number, ResolvedOutcome>();
  if (!appts.length) return result;
  const clientIds = [
    ...new Set(appts.map((a) => a.clientId).filter((x): x is number => x != null)),
  ];
  const [manualMap, purchasesByClient] = await Promise.all([
    fetchOutcomesByAppointment(appts.map((a) => a.id)),
    fetchConversionPurchasesByClient(clientIds),
  ]);
  const today = todayYmd();
  for (const a of appts) {
    const purchases = a.clientId != null ? (purchasesByClient.get(a.clientId) ?? []) : [];
    result.set(
      a.id,
      resolveDiscoveryOutcome({
        callDate: a.date,
        manual: manualMap.get(a.id) ?? null,
        conversionPurchaseDates: purchases,
        today,
      }),
    );
  }
  return result;
}

// Timestamp of the most recent successful sync (data freshness).
export async function fetchLastSyncedAt(): Promise<string | null> {
  const { data, error } = await supabase
    .from("sync_runs")
    .select("finished_at")
    .eq("status", "success")
    .order("finished_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.finished_at as string | undefined) ?? null;
}

// --- Manual metrics (board numbers with no CoachAccountable source) ---
// Staff enter one count per metric per month on the Admin tab; the Metrics
// dashboard sums them over its date range. Add a metric here (key must match
// what's stored in manual_metrics.metric) and it shows up in both places — no
// migration needed.

export interface ManualMetricDef {
  key: string;
  label: string; // full label (charts, tables, Admin field)
  short: string; // compact KPI-card label
}

export const MANUAL_METRICS: ManualMetricDef[] = [
  {
    key: "triggers_pdf_downloads",
    label: "“Identify Your Triggers” downloads",
    short: "Triggers PDF downloads",
  },
  { key: "sast_worksheets", label: "SAST worksheets completed", short: "SAST worksheets" },
];

export interface ManualMetricRow {
  id: string;
  metric: string;
  periodMonth: string; // YYYY-MM-01
  value: number;
  notes: string | null;
}

// First day of the month containing the given YYYY-MM-DD (or YYYY-MM) date.
function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

// Every manual-metric entry whose month falls within [from, to] (inclusive).
// period_month is always a day-1 date, so comparing it directly against the
// range bounds buckets each entry into the right month.
export async function fetchManualMetrics(from: string, to: string): Promise<ManualMetricRow[]> {
  const { data, error } = await supabase
    .from("manual_metrics")
    .select("id,metric,period_month,value,notes")
    .gte("period_month", monthStart(from))
    .lte("period_month", to)
    .order("period_month", { ascending: true });
  if (error) throw new Error(error.message);
  return (
    (data ?? []) as {
      id: string;
      metric: string;
      period_month: string;
      value: number;
      notes: string | null;
    }[]
  ).map((r) => ({
    id: r.id,
    metric: r.metric,
    periodMonth: r.period_month,
    value: r.value,
    notes: r.notes,
  }));
}

// Values for a single month (YYYY-MM), keyed by metric — prefills the editor.
export async function fetchManualMetricsForMonth(monthYm: string): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from("manual_metrics")
    .select("metric,value")
    .eq("period_month", monthStart(monthYm));
  if (error) throw new Error(error.message);
  const out = new Map<string, number>();
  for (const r of (data ?? []) as { metric: string; value: number }[]) out.set(r.metric, r.value);
  return out;
}

// Insert or update the count for one metric in one month (YYYY-MM).
export async function upsertManualMetric(
  createdBy: string,
  metric: string,
  monthYm: string,
  value: number,
): Promise<void> {
  const { error } = await supabase
    .from("manual_metrics")
    .upsert(
      { metric, period_month: monthStart(monthYm), value, created_by: createdBy || null },
      { onConflict: "metric,period_month" },
    );
  if (error) throw new Error(error.message);
}

// --- Mentor capacity (coach_settings, HJG-owned) ---

export interface CoachWithSettings {
  coachId: number;
  name: string;
  isMentor: boolean;
  capacity: number | null;
  notes: string | null;
  payStartMonth: string | null; // 'YYYY-MM' override for the pay-ramp start; null = derived
  payRamp: string | null; // per-mentor ramp, e.g. '50/60/60'; null = default 35/50/60
  caEmail: string | null; // their CoachAccountable email (ca_coaches.email, synced)
  payEmail: string | null; // pay-stub email override (coach_settings.pay_email, 9962)
}

// Every coach from ca_coaches with their HJG-owned mentor flag + capacity
// (left-join). Coaches with no coach_settings row come back as
// is_mentor=false, capacity=null, notes=null, payStartMonth=null.
export async function fetchCoachesWithSettings(): Promise<CoachWithSettings[]> {
  const settingsCols = "coach_id,is_mentor,capacity,notes,pay_start_month,pay_ramp";
  const [coachesRes, settingsFirst] = await Promise.all([
    supabase.from("ca_coaches").select("id,name,email").order("name", { ascending: true }),
    supabase.from("coach_settings").select(`${settingsCols},pay_email`),
  ]);
  // pay_email needs 9962 — retry without it so the roster still loads.
  const settingsRes = settingsFirst.error
    ? await supabase.from("coach_settings").select(settingsCols)
    : settingsFirst;
  if (coachesRes.error) throw new Error(coachesRes.error.message);
  if (settingsRes.error) throw new Error(settingsRes.error.message);
  const settings = new Map<
    number,
    {
      is_mentor: boolean;
      capacity: number | null;
      notes: string | null;
      pay_start_month: string | null;
      pay_ramp: string | null;
      pay_email: string | null;
    }
  >();
  for (const s of (settingsRes.data ?? []) as {
    coach_id: number;
    is_mentor: boolean;
    capacity: number | null;
    notes: string | null;
    pay_start_month: string | null;
    pay_ramp: string | null;
    pay_email?: string | null;
  }[]) {
    settings.set(s.coach_id, {
      is_mentor: s.is_mentor,
      capacity: s.capacity,
      notes: s.notes,
      pay_start_month: s.pay_start_month,
      pay_ramp: s.pay_ramp,
      pay_email: s.pay_email ?? null,
    });
  }
  return (
    (coachesRes.data ?? []) as { id: number; name: string | null; email: string | null }[]
  ).map((c) => {
    const s = settings.get(c.id);
    return {
      coachId: c.id,
      name: c.name ?? `#${c.id}`,
      isMentor: s?.is_mentor ?? false,
      capacity: s?.capacity ?? null,
      notes: s?.notes ?? null,
      payStartMonth: s?.pay_start_month ?? null,
      payRamp: s?.pay_ramp ?? null,
      caEmail: c.email ?? null,
      payEmail: s?.pay_email ?? null,
    };
  });
}

// Set of coach IDs flagged as mentors. The Metrics dashboard uses this to
// filter the Mentors metric to the real mentor roster. Returns an empty set
// (meaning "no filter — count everyone") until staff start flagging coaches.
export async function fetchMentorCoachIds(): Promise<Set<number>> {
  const { data, error } = await supabase
    .from("coach_settings")
    .select("coach_id")
    .eq("is_mentor", true);
  if (error) throw new Error(error.message);
  return new Set(((data ?? []) as { coach_id: number }[]).map((r) => r.coach_id));
}

export async function upsertCoachSettings(
  coachId: number,
  patch: {
    isMentor: boolean;
    capacity: number | null;
    notes: string | null;
    payStartMonth: string | null;
    payRamp: string | null;
    payEmail?: string | null; // pay-stub email override (9962); omitted = leave as is
  },
): Promise<void> {
  const createdBy = (await supabase.auth.getUser()).data.user?.id ?? null;
  const row: Record<string, unknown> = {
    coach_id: coachId,
    is_mentor: patch.isMentor,
    capacity: patch.capacity,
    notes: patch.notes,
    pay_start_month: patch.payStartMonth,
    pay_ramp: patch.payRamp,
    created_by: createdBy,
    updated_by: createdBy,
  };
  if ("payEmail" in patch) row.pay_email = patch.payEmail?.trim() || null;
  let { error } = await supabase.from("coach_settings").upsert(row, { onConflict: "coach_id" });
  if (error && /pay_email/.test(error.message) && row.pay_email == null) {
    // Pre-9962 database and no email typed: save everything else.
    delete row.pay_email;
    ({ error } = await supabase.from("coach_settings").upsert(row, { onConflict: "coach_id" }));
  }
  if (error)
    throw new Error(
      /pay_email/.test(error.message)
        ? `${error.message} — apply migration 9962_paystub_email.sql to save pay-stub emails`
        : error.message,
    );
}

// Page every active mentoring appointment across all history (the pipeline spans
// years, so this is not date-bounded). Used only by the Journeys tab.
async function fetchAllMentoring(): Promise<
  {
    id: number;
    client_id: number | null;
    coach_id: number | null;
    engagement_id: number | null;
    name: string;
    category: string;
    start_date: string | null;
  }[]
> {
  const pageSize = 1000;
  const out: {
    id: number;
    client_id: number | null;
    coach_id: number | null;
    engagement_id: number | null;
    name: string;
    category: string;
    start_date: string | null;
  }[] = [];
  for (let f = 0; ; f += pageSize) {
    const { data, error } = await supabase
      .from("ca_appointments")
      .select("id,client_id,coach_id,engagement_id,name,category,start_date")
      .in("category", ["mentoring", "group"])
      .eq("status", "A")
      .order("start_date", { ascending: true })
      .range(f, f + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as typeof out;
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return out;
}

// The mentee's OWNER per client = CoachAccountable's primary-coach pairing,
// mirrored onto ca_clients.coach_id (migration 9984). Defensive: if the column
// isn't applied yet, PostgREST errors on the select — we swallow it and return an
// empty map so every consumer falls back to its prior engagement/appointment coach
// (the dashboard never breaks waiting on the migration + re-sync).
export async function fetchPrimaryCoachByClient(): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const { data, error } = await supabase.from("ca_clients").select("id,coach_id");
  if (error) return out; // column missing (pre-migration) -> graceful empty
  for (const r of (data ?? []) as { id: number; coach_id: number | null }[]) {
    if (r.coach_id != null) out.set(r.id, r.coach_id);
  }
  return out;
}

interface EngagementRow {
  id: number | null;
  client_id: number | null;
  name: string | null;
  start_date: string | null;
  end_date: string | null;
  is_complete: boolean | null;
  is_canceled: boolean | null;
  date_added: string | null; // created in CA — the as-of compare's existence date
  date_closed: string | null; // completed/canceled on — null while open
}

// Page every engagement across all history (for the pipeline-stage timeline).
async function fetchAllEngagements(): Promise<EngagementRow[]> {
  const pageSize = 1000;
  const out: EngagementRow[] = [];
  for (let f = 0; ; f += pageSize) {
    const { data, error } = await supabase
      .from("ca_engagements")
      .select(
        "id,client_id,name,start_date,end_date,is_complete,is_canceled,date_added,date_closed",
      )
      .range(f, f + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as EngagementRow[];
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return out;
}

// Metrics 011 "Pipeline timing": the dates the first two legs are measured
// between that the `mentees` table does not hold. One fetch per card load.
//  - JYF Course start per client (ca_course_participants, migration 9959). A
//    missing table or an empty mirror is not an error: `hasCourseData` is false
//    and the card falls back to the JumpStart stage date, with a notice.
//  - every 1-on-1 mentoring meeting date per client (status A, group excluded);
//  - the creation date of each client's 4x engagements.
export async function fetchPipelineLegInputs(): Promise<PipelineLegInputs> {
  const pageSize = 1000;
  const fetchMeetings = async () => {
    const out: { client_id: number | null; start_date: string | null }[] = [];
    for (let f = 0; ; f += pageSize) {
      const { data, error } = await supabase
        .from("ca_appointments")
        .select("client_id,start_date")
        .eq("category", "mentoring")
        .eq("status", "A")
        .order("id", { ascending: true })
        .range(f, f + pageSize - 1);
      if (error) throw new Error(error.message);
      const batch = (data ?? []) as typeof out;
      out.push(...batch);
      if (batch.length < pageSize) break;
    }
    return out;
  };
  const fetchCourseStarts = async () => {
    const out: { client_id: number | null; start_date: string | null }[] = [];
    for (let f = 0; ; f += pageSize) {
      const { data, error } = await supabase
        .from("ca_course_participants")
        .select("client_id,start_date")
        .order("id", { ascending: true })
        .range(f, f + pageSize - 1);
      if (error) return null; // pre-9959 database
      const batch = (data ?? []) as typeof out;
      out.push(...batch);
      if (batch.length < pageSize) break;
    }
    return out;
  };
  const [meetings, engagements, courseStarts] = await Promise.all([
    fetchMeetings(),
    fetchAllEngagements(),
    fetchCourseStarts(),
  ]);

  const inputs: PipelineLegInputs = {
    ...EMPTY_LEG_INPUTS,
    jyfStartByClient: new Map(),
    meetingsByClient: new Map(),
    tier4xCreatedByClient: new Map(),
  };
  const push = (map: Map<number, string[]>, id: number, d: string) => {
    const arr = map.get(id);
    if (arr) arr.push(d);
    else map.set(id, [d]);
  };
  for (const a of meetings) {
    if (a.client_id != null && a.start_date)
      push(inputs.meetingsByClient, a.client_id, a.start_date);
  }
  for (const e of engagements) {
    if (e.client_id == null || !e.date_added) continue;
    if (engagementTier(e.name) === "4x")
      push(inputs.tier4xCreatedByClient, e.client_id, e.date_added);
  }
  for (const c of courseStarts ?? []) {
    if (c.client_id == null || !c.start_date) continue;
    const cur = inputs.jyfStartByClient.get(c.client_id);
    if (!cur || c.start_date < cur) inputs.jyfStartByClient.set(c.client_id, c.start_date);
  }
  inputs.hasCourseData = inputs.jyfStartByClient.size > 0;
  return inputs;
}

// "JYF vs Active Mentoring" — the engagement rows behind the card. Reads every
// engagement, drops placeholder/group clients (ca_clients.is_excluded) and
// staff-flagged test mentees (mentees.is_test). The view feeds these rows to
// computeJyfVsMentoring (today's snapshot) and, in the card's compare mode, to
// computeJyfVsMentoringAsOf (the same card rebuilt as of an earlier day from
// each row's created/closed dates) — one fetch, any number of as-of points.
export async function fetchJyfCohortInputs(): Promise<CohortEngagementAsOfInput[]> {
  const [engagements, excludedSet, clientsRes] = await Promise.all([
    fetchAllEngagements(),
    fetchTestClientIds(),
    supabase.from("ca_clients").select("id,name,first_name,last_name,is_excluded"),
  ]);
  if (clientsRes.error) throw new Error(clientsRes.error.message);
  const isExcluded = new Map<number, boolean>();
  // Display name for the roster export (the counts never read it).
  const clientName = new Map<number, string | null>();
  for (const c of (clientsRes.data ?? []) as {
    id: number;
    name: string | null;
    first_name: string | null;
    last_name: string | null;
    is_excluded: boolean;
  }[]) {
    isExcluded.set(c.id, c.is_excluded);
    const full = [c.first_name, c.last_name].filter(Boolean).join(" ").trim();
    clientName.set(c.id, c.name?.trim() || full || null);
  }

  const inputs: CohortEngagementAsOfInput[] = [];
  for (const e of engagements) {
    if (e.client_id == null) continue;
    if (isExcluded.get(e.client_id) || excludedSet.has(e.client_id)) continue;
    inputs.push({
      clientId: e.client_id,
      name: e.name,
      clientName: clientName.get(e.client_id) ?? null,
      isComplete: e.is_complete,
      isCanceled: e.is_canceled,
      dateAdded: e.date_added,
      startDate: e.start_date,
      dateClosed: e.date_closed,
      endDate: e.end_date,
    });
  }
  return inputs;
}

// §005 cohort settings (the ⚙ on the card): which engagement names count as
// JYF / 4x / 2x / 1x / not counted. Org-wide, in app_settings under
// `jyf_cohort_overrides` as a JSON string (migration 9960). A missing row
// (migration not applied yet) reads as "no overrides" so the card still loads;
// saving then fails with the standard "apply its migration" message.
export async function fetchJyfCohortOverrides(): Promise<JyfCohortOverrides> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", JYF_OVERRIDES_KEY)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const value = (data as { value?: unknown } | null)?.value;
  return parseJyfCohortOverrides(typeof value === "string" ? value : null);
}

export async function saveJyfCohortOverrides(overrides: JyfCohortOverrides): Promise<void> {
  await setCompanyOption(JYF_OVERRIDES_KEY, serializeJyfCohortOverrides(overrides));
}

// The card's live (current-state) snapshot: distinct people with an OPEN
// JumpStart engagement vs an open 4x/2x/1x engagement. Pure math in
// lib/cohort.ts; not date-range scoped. Honors the saved cohort settings.
export async function fetchJyfVsMentoring(): Promise<JyfVsMentoring> {
  const [inputs, overrides] = await Promise.all([
    fetchJyfCohortInputs(),
    fetchJyfCohortOverrides(),
  ]);
  return computeJyfVsMentoring(inputs, overrides);
}

// ============================================================================
// Mentee management (SOURCE OF TRUTH) — rebuilt 2026-06-24 (migration 9975).
// One `mentees` row per person, in two layers:
//   * ca_*  — derived from CoachAccountable, refreshed every sync (sync owns).
//   * hand  — status / *_override / Notion info / notes / is_test (staff own;
//             never touched by a sync). This is the source of truth.
// The app reads the EFFECTIVE value (hand override ?? ca value). CA derivation is
// pure in lib/menteeJourney.ts. (Phase 1: data layer; the new Mentees page lands
// in Phase 2.)
// ============================================================================

// The raw `mentees` row (all three zones). Effective values are derived in the view.
export interface MenteeRow {
  id: string;
  client_id: number | null;
  // CA zone (sync-owned, refreshed each sync)
  ca_name: string | null;
  ca_owner_coach_id: number | null;
  ca_owner_coach_name: string | null;
  ca_discovery_date: string | null;
  ca_jumpstart_date: string | null;
  ca_tier_4x_date: string | null;
  ca_tier_2x_date: string | null;
  ca_tier_1x_date: string | null;
  ca_graduation_date: string | null;
  ca_first_meeting: string | null;
  ca_last_meeting: string | null;
  ca_meeting_count: number;
  ca_current_tier: string | null;
  ca_jumpstart_end: string | null;
  ca_jyf_purchase_date: string | null;
  ca_start_date: string | null;
  ca_has_open: boolean;
  ca_status: string | null;
  ca_synced_at: string | null;
  // Notion zone (importer-owned, refreshed each re-import)
  notion_name: string | null;
  notion_status: string | null;
  notion_coach: string | null;
  notion_coach_conflict: boolean;
  notion_email: string | null;
  notion_phone: string | null;
  notion_dc_date: string | null;
  notion_offering_signup: string | null;
  notion_imported_at: string | null;
  // hand zone (staff-owned, source of truth)
  name_override: string | null;
  status: MenteeMgmtStatus | null;
  status_stage: string | null;
  status_date: string | null;
  pre_waiting_date_override: string | null;
  discovery_date_override: string | null;
  jumpstart_date_override: string | null;
  tier_4x_date_override: string | null;
  tier_2x_date_override: string | null;
  tier_1x_date_override: string | null;
  graduation_date_override: string | null;
  owner_coach_id_override: number | null;
  email_override: string | null;
  phone_override: string | null;
  coach_override: string | null;
  notes: string | null;
  is_test: boolean;
  created_at: string;
  updated_at: string;
}

// The hand-zone fields a staff member can edit (never ca_* or notion_* or meta).
export type MenteeHandEdit = Partial<
  Pick<
    MenteeRow,
    | "name_override"
    | "status"
    | "status_stage"
    | "status_date"
    | "pre_waiting_date_override"
    | "discovery_date_override"
    | "jumpstart_date_override"
    | "tier_4x_date_override"
    | "tier_2x_date_override"
    | "tier_1x_date_override"
    | "graduation_date_override"
    | "owner_coach_id_override"
    | "email_override"
    | "phone_override"
    | "coach_override"
    | "notes"
    | "is_test"
  >
>;

const MENTEE_MGMT_SELECT =
  "id,client_id,ca_name,ca_owner_coach_id,ca_owner_coach_name,ca_discovery_date,ca_jumpstart_date,ca_tier_4x_date,ca_tier_2x_date,ca_tier_1x_date,ca_graduation_date,ca_first_meeting,ca_last_meeting,ca_meeting_count,ca_current_tier,ca_jumpstart_end,ca_jyf_purchase_date,ca_start_date,ca_has_open,ca_status,ca_synced_at,notion_name,notion_status,notion_coach,notion_coach_conflict,notion_email,notion_phone,notion_dc_date,notion_offering_signup,notion_imported_at,name_override,status,status_stage,status_date,pre_waiting_date_override,discovery_date_override,jumpstart_date_override,tier_4x_date_override,tier_2x_date_override,tier_1x_date_override,graduation_date_override,owner_coach_id_override,email_override,phone_override,coach_override,notes,is_test,created_at,updated_at";

// All mentees (both layers), ordered by effective name.
export async function fetchMentees(): Promise<MenteeRow[]> {
  const { data, error } = await supabase.from("mentees").select(MENTEE_MGMT_SELECT);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as MenteeRow[];
  const eff = (r: MenteeRow) => r.name_override ?? r.notion_name ?? r.ca_name ?? "";
  rows.sort((a, b) => eff(a).localeCompare(eff(b)));
  return rows;
}

// Import a parsed Notion export into the NOTION zone. Matches each row to an
// existing mentee by normalized name (planNotionUpsert), then writes ONLY the
// notion_* columns + notion_imported_at — never ca_* or hand fields — so a
// re-import refreshes the Notion zone without clobbering anything. Unmatched
// rows insert a new Notion-only mentee (client_id null); rows that match >1
// existing mentee are skipped and returned as `ambiguous` for manual handling.
export interface NotionImportResult {
  updated: number;
  inserted: number;
  ambiguous: { name: string; candidateIds: string[] }[];
}
export async function upsertMenteeNotion(
  rows: NotionImportRow[],
  userId?: string,
): Promise<NotionImportResult> {
  const { data, error } = await supabase
    .from("mentees")
    .select("id,client_id,ca_name,notion_name,name_override");
  if (error) throw new Error(error.message);
  const existing: ExistingMentee[] = (
    (data ?? []) as {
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
  const plan = planNotionUpsert(existing, rows);
  const importedAt = new Date().toISOString();
  const toNotionCols = (row: NotionImportRow) => ({
    notion_name: row.name || null,
    notion_status: row.notion_status,
    notion_coach: row.notion_coach,
    notion_coach_conflict: row.notion_coach_conflict,
    notion_email: row.notion_email,
    notion_phone: row.notion_phone,
    notion_dc_date: row.notion_dc_date,
    notion_offering_signup: row.notion_offering_signup,
    notion_imported_at: importedAt,
  });

  // Updates: write only notion_* on the matched id.
  for (const u of plan.updates) {
    const { error: uErr } = await supabase
      .from("mentees")
      .update(toNotionCols(u.row))
      .eq("id", u.id);
    if (uErr) throw new Error(uErr.message);
  }
  // Inserts: new Notion-only rows (client_id stays null).
  if (plan.inserts.length) {
    const payload = plan.inserts.map((row) => ({
      ...toNotionCols(row),
      created_by: userId || null,
    }));
    for (let i = 0; i < payload.length; i += 500) {
      const { error: iErr } = await supabase.from("mentees").insert(payload.slice(i, i + 500));
      if (iErr) throw new Error(iErr.message);
    }
  }
  return { updated: plan.updates.length, inserted: plan.inserts.length, ambiguous: plan.ambiguous };
}

// Persist hand-layer edits for one mentee (by uuid PK). Never writes ca_* columns.
export async function saveMenteeHand(id: string, edits: MenteeHandEdit): Promise<void> {
  const { error } = await supabase.from("mentees").update(edits).eq("id", id);
  if (error) throw new Error(error.message);
}

// Add a hand-only mentee (a prospect not yet in CA). client_id stays null.
export async function createMentee(
  userId: string,
  name: string,
  edits: MenteeHandEdit = {},
): Promise<MenteeRow> {
  const { data, error } = await supabase
    .from("mentees")
    .insert({ name_override: name, created_by: userId || null, ...edits })
    .select(MENTEE_MGMT_SELECT)
    .single();
  if (error) throw new Error(error.message);
  return data as MenteeRow;
}

// Client ids flagged is_test (replaces mentee_exclusions). Used by Metrics to drop
// test/placeholder mentees from its ranges (wired in Phase 2).
export async function fetchTestClientIds(): Promise<Set<number>> {
  const set = new Set<number>();
  // Fail-open: before migration 9975 the column doesn't exist — return empty so the
  // rest of the dashboard (Metrics ranges, JYF cohort) keeps working until cutover.
  const { data, error } = await supabase.from("mentees").select("client_id").eq("is_test", true);
  if (error) return set;
  for (const r of (data ?? []) as { client_id: number | null }[])
    if (r.client_id != null) set.add(r.client_id);
  return set;
}

// Before a CA upsert, claim any Notion-only row (client_id NULL) whose name now
// matches a CA record by setting its client_id, so the upsert MERGES the CA zone
// onto the existing Notion row instead of inserting a duplicate. Best-effort.
async function claimNotionOnlyRows(
  caRecords: { clientId: number; name: string | null }[],
): Promise<void> {
  const { data, error } = await supabase
    .from("mentees")
    .select("id,client_id,ca_name,notion_name,name_override");
  if (error) return;
  const existing: ExistingMentee[] = (
    (data ?? []) as {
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
  for (const c of planClientIdClaims(existing, caRecords)) {
    await supabase.from("mentees").update({ client_id: c.clientId }).eq("id", c.id);
  }
}

// Manual "Rebuild from CA": recompute the CA layer for every mentee from the synced
// mirror (no CoachAccountable calls) and upsert ONLY the ca_* columns — the hand
// layer is untouched. Mirrors the sync's materialize step (lib/sync.ts). Returns
// the number of mentees refreshed.
export async function rebuildMenteesFromCa(): Promise<number> {
  const [cl, en, ap, co] = await Promise.all([
    supabase.from("ca_clients").select("id,name,coach_id,is_excluded"),
    supabase
      .from("ca_engagements")
      .select("id,client_id,name,start_date,end_date,is_complete,is_canceled"),
    supabase
      .from("ca_appointments")
      .select("client_id,coach_id,engagement_id,category,start_date")
      .eq("status", "A"),
    supabase.from("ca_coaches").select("id,name"),
  ]);
  const firstErr = cl.error || en.error || ap.error || co.error;
  if (firstErr) throw new Error(firstErr.message);
  const clients = (cl.data ?? []) as {
    id: number;
    name: string | null;
    coach_id: number | null;
    is_excluded: boolean | null;
  }[];
  const engagements = (en.data ?? []) as {
    id: number | null;
    client_id: number | null;
    name: string | null;
    start_date: string | null;
    end_date: string | null;
    is_complete: boolean | null;
    is_canceled: boolean | null;
  }[];
  const appts = (ap.data ?? []) as {
    client_id: number | null;
    coach_id: number | null;
    engagement_id: number | null;
    category: string | null;
    start_date: string | null;
  }[];
  const coaches = (co.data ?? []) as { id: number; name: string | null }[];

  const purchaseMap = await fetchConversionPurchasesByClient(clients.map((c) => c.id));
  const purchases: { clientId: number; date: string }[] = [];
  for (const [clientId, dates] of purchaseMap)
    if (dates[0]) purchases.push({ clientId, date: dates[0] });

  const caRecords = deriveMenteeCaRecords({
    clients: clients.map((c) => ({
      id: c.id,
      name: c.name,
      coachId: c.coach_id ?? null,
      isExcluded: !!c.is_excluded,
    })),
    engagements: engagements.map((e) => ({
      id: e.id,
      clientId: e.client_id ?? null,
      name: e.name,
      startDate: e.start_date,
      endDate: e.end_date,
      isComplete: !!e.is_complete,
      isCanceled: !!e.is_canceled,
    })),
    appointments: appts.map((a) => ({
      clientId: a.client_id ?? null,
      coachId: a.coach_id ?? null,
      engagementId: a.engagement_id ?? null,
      category: a.category ?? "other",
      date: a.start_date,
    })),
    coaches: coaches.map((c) => ({ id: c.id, name: c.name })),
    purchases,
    today: todayYmd(),
    basis: "first_meeting",
  });
  // Merge any name-matching Notion-only rows onto their CA identity first.
  await claimNotionOnlyRows(caRecords.map((r) => ({ clientId: r.clientId, name: r.name })));
  const syncedAt = new Date().toISOString();
  const rows = caRecords.map((r) => toMenteeCaUpsertRow(r, syncedAt));
  for (let i = 0; i < rows.length; i += 500) {
    const batch = rows.slice(i, i + 500);
    const { error } = await supabase.from("mentees").upsert(batch, { onConflict: "client_id" });
    if (error) throw new Error(error.message);
  }
  return rows.length;
}

// One mentoring/group meeting for the per-mentee detail pane (Mentees tab).
export interface MenteeMeetingLite {
  date: string;
  name: string;
  tier: PipelineTier | null;
  isGroup: boolean;
  coachName: string | null;
  engagementId: number | null;
}

// All mentoring/group meetings for ONE mentee, ascending by date, tagged with the
// engagement's pipeline tier + the coach who ran it.
export async function fetchMenteeMeetings(clientId: number): Promise<MenteeMeetingLite[]> {
  const [apptRes, engRes, coachRes] = await Promise.all([
    supabase
      .from("ca_appointments")
      .select("name,category,engagement_id,coach_id,start_date")
      .eq("client_id", clientId)
      .in("category", ["mentoring", "group"])
      .eq("status", "A")
      .order("start_date", { ascending: true }),
    supabase.from("ca_engagements").select("id,name").eq("client_id", clientId),
    supabase.from("ca_coaches").select("id,name"),
  ]);
  if (apptRes.error) throw new Error(apptRes.error.message);
  if (engRes.error) throw new Error(engRes.error.message);
  const tierByEng = new Map<number, PipelineTier>();
  for (const e of (engRes.data ?? []) as { id: number | null; name: string | null }[]) {
    if (e.id == null) continue;
    const t = engagementTier(e.name);
    if ((PIPELINE_TIERS as readonly string[]).includes(t)) tierByEng.set(e.id, t as PipelineTier);
  }
  const coachName = new Map<number, string | null>();
  for (const c of (coachRes.data ?? []) as { id: number; name: string | null }[])
    coachName.set(c.id, c.name);
  return (
    (apptRes.data ?? []) as {
      name: string;
      category: string;
      engagement_id: number | null;
      coach_id: number | null;
      start_date: string | null;
    }[]
  )
    .filter((a) => a.start_date)
    .map((a) => ({
      date: a.start_date as string,
      name: a.name,
      tier: a.engagement_id != null ? (tierByEng.get(a.engagement_id) ?? null) : null,
      isGroup: a.category === "group",
      coachName: a.coach_id != null ? (coachName.get(a.coach_id) ?? `#${a.coach_id}`) : null,
      engagementId: a.engagement_id,
    }));
}

// One engagement for the per-mentee detail pane.
export interface MenteeEngagementLite {
  id: number | null;
  name: string | null;
  tier: string;
  startDate: string | null;
  endDate: string | null;
  isComplete: boolean;
  isCanceled: boolean;
}

export async function fetchMenteeEngagements(clientId: number): Promise<MenteeEngagementLite[]> {
  const { data, error } = await supabase
    .from("ca_engagements")
    .select("id,name,start_date,end_date,is_complete,is_canceled")
    .eq("client_id", clientId)
    .order("start_date", { ascending: true });
  if (error) throw new Error(error.message);
  return ((data ?? []) as EngagementRow[]).map((e) => ({
    id: e.id,
    name: e.name,
    tier: engagementTier(e.name),
    startDate: e.start_date,
    endDate: e.end_date,
    isComplete: !!e.is_complete,
    isCanceled: !!e.is_canceled,
  }));
}

// "Meetings to Freedom!" report (Metrics card §004): every non-test mentee with
// their status (hand / Notion / CA guess) and ALL their 1-on-1 mentoring meetings.
// No date window. lib/freedom.ts groups them by outcome.
export async function fetchFreedomReport() {
  // Fail-open before migration 9975: an empty report instead of erroring the Metrics tab.
  let mentees: MenteeRow[];
  try {
    mentees = await fetchMentees();
  } catch {
    return computeMeetingsToFreedom([]);
  }
  const today = todayYmd();
  const live = mentees
    .map((m) => toEffectiveMentee(m, today))
    .filter((m) => !m.isTest && m.clientId != null);
  const ids = new Set(live.map((m) => m.clientId as number));
  const meetingsByClient = new Map<number, { date: string; isGroup: boolean }[]>();
  if (ids.size) {
    const all = await fetchAllMentoring();
    for (const a of all) {
      if (a.client_id == null || !ids.has(a.client_id) || !a.start_date) continue;
      if (a.start_date > today) continue; // booked but not held yet
      const arr = meetingsByClient.get(a.client_id) ?? [];
      arr.push({ date: a.start_date, isGroup: a.category === "group" });
      meetingsByClient.set(a.client_id, arr);
    }
  }
  return computeMeetingsToFreedom(
    live.map((m) => ({
      id: m.id,
      clientId: m.clientId,
      name: m.name,
      mentor: m.ownerCoachName,
      handStatus: m.status,
      effectiveStatus: m.effectiveStatus,
      caStatus: m.caStatus,
      meetings: meetingsByClient.get(m.clientId as number) ?? [],
    })),
  );
}

// --- Staff payment (Pay staff tab) ---
// Pulls the raw inputs the pure payroll engine (lib/pay) needs: billed + collected
// invoice revenue by service month, the mentee↔mentor↔tier engagements, and the
// coach/client name lookups. The view computes a per-month report from these.

export interface PayData {
  invoices: PayInvoiceInput[];
  engagements: PayEngagementInput[];
  coachName: (id: number) => string;
  clientName: (id: number) => string;
  months: string[]; // payout months (each service month + its rollover tail), newest first
  // coachId -> 'YYYY-MM' staff override for the pay-ramp start (coach_settings).
  // The engine falls back to the mentor's earliest engagement when absent.
  startMonthOverride: Map<number, string>;
  // clientId -> the mentee's OWNER (CA primary coach); the engine credits this coach
  // for the invoice. Null when not synced yet => engine falls back to engagement coverage.
  primaryCoachOf: (clientId: number) => number | null;
  // coachId -> a per-mentor revenue-share ramp override (parsed from coach_settings.pay_ramp);
  // absent => the default 35/50/60 (PAY_RAMP).
  rampOverride: Map<number, readonly number[]>;
  // Pay-eligibility predicate from the "Mentors" Payment-group (which engagement
  // templates are checked). Undefined when that group has no templates configured,
  // so the engine falls back to its legacy 4x/2x/1x detection.
  payEligible?: (engagementName: string | null) => boolean;
  // LINE-ITEM eligibility predicate from the same group (invoice-truth mode): an
  // invoice line item counts iff it starts with a checked template's name. Undefined
  // when unconfigured — the engine then uses the legacy engagement gate.
  payEligibleLineItem?: (lineItemText: string | null) => boolean;
  // Coach ids assigned to the "Mentors" Payment-group in Company options (§451).
  // Empty = no coaches assigned yet => callers fall back to every coach with pay
  // lines (legacy). Non-empty = authoritative: the Build-payout mentor list shows
  // exactly these coaches (how a departed mentor is retired from "whom to pay").
  mentorCoachIds: number[];
}

async function fetchAllPayEngagements(): Promise<PayEngagementInput[]> {
  const pageSize = 1000;
  const out: PayEngagementInput[] = [];
  for (let f = 0; ; f += pageSize) {
    const { data, error } = await supabase
      .from("ca_engagements")
      .select("client_id,coach_id,start_date,end_date,is_canceled,name")
      .range(f, f + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as {
      client_id: number | null;
      coach_id: number | null;
      start_date: string | null;
      end_date: string | null;
      is_canceled: boolean | null;
      name: string | null;
    }[];
    for (const e of batch) {
      if (e.client_id == null) continue;
      out.push({
        clientId: e.client_id,
        coachId: e.coach_id,
        startDate: e.start_date,
        endDate: e.end_date,
        isCanceled: e.is_canceled ?? false,
        name: e.name,
      });
    }
    if (batch.length < pageSize) break;
  }
  return out;
}

// CA stores the payment + line-item sets as jsonb. PostgREST hands them back as
// already-parsed arrays, but be defensive: tolerate a JSON string, a null, or a
// single object, and coerce each field to the engine's shape. Unknown/garbage
// entries collapse to safe defaults rather than throwing mid-fetch.
function asArray(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (typeof v === "string" && v.trim()) {
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? parsed : parsed != null ? [parsed] : [];
    } catch {
      return [];
    }
  }
  if (v && typeof v === "object") return [v];
  return [];
}

function normInvoicePayments(v: unknown): PayInvoicePayment[] {
  return asArray(v).map((p) => {
    const o = (p ?? {}) as Record<string, unknown>;
    return {
      datePaid: o.datePaid != null ? String(o.datePaid) : null,
      amount: Number(o.amount) || 0,
      method: o.method != null ? String(o.method) : null,
      checkNumber: o.checkNumber != null ? String(o.checkNumber) : null,
    };
  });
}

function normInvoiceLineItems(v: unknown): PayInvoiceLineItem[] {
  return asArray(v).map((li) => {
    const o = (li ?? {}) as Record<string, unknown>;
    return {
      item: o.item != null ? String(o.item) : null,
      amount: Number(o.amount) || 0,
    };
  });
}

async function fetchAllPayInvoices(): Promise<PayInvoiceInput[]> {
  const pageSize = 1000;
  const out: PayInvoiceInput[] = [];
  for (let f = 0; ; f += pageSize) {
    // date_of is the full service date — its DAY drives Clayton's proration split.
    // invoice_number / line_items / payments ride along so the Build-payout CSV +
    // mentee drill-down can show exactly which invoices (and when they were paid)
    // built each payout line. The engine's math ignores them.
    const { data, error } = await supabase
      .from("ca_invoices")
      .select(
        "id,invoice_number,client_id,date_of,date_of_year,date_of_month,amount,amount_paid,line_items,payments",
      )
      .range(f, f + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as {
      id: number | null;
      invoice_number: string | null;
      client_id: number | null;
      date_of: string | null;
      date_of_year: number | null;
      date_of_month: number | null;
      amount: number | null;
      amount_paid: number | null;
      line_items: unknown;
      payments: unknown;
    }[];
    for (const inv of batch) {
      if (inv.client_id == null) continue;
      // Prefer the full date_of (day precision); fall back to the 1st when only the
      // denormalized year/month is present.
      const serviceDate =
        inv.date_of ??
        (inv.date_of_year != null && inv.date_of_month != null
          ? `${inv.date_of_year}-${String(inv.date_of_month).padStart(2, "0")}-01`
          : null);
      if (!serviceDate) continue;
      out.push({
        clientId: inv.client_id,
        serviceDate,
        billed: Number(inv.amount) || 0,
        collected: Number(inv.amount_paid) || 0,
        invoiceId: inv.id,
        invoiceNumber: inv.invoice_number,
        lineItems: normInvoiceLineItems(inv.line_items),
        payments: normInvoicePayments(inv.payments),
      });
    }
    if (batch.length < pageSize) break;
  }
  return out;
}

export async function fetchPayData(): Promise<PayData> {
  const [invoices, engagements, coachesRes, clientsRes, settingsRes, primaryCoach, payGroups] =
    await Promise.all([
      fetchAllPayInvoices(),
      fetchAllPayEngagements(),
      supabase.from("ca_coaches").select("id,name"),
      supabase.from("ca_clients").select("id,name"),
      supabase.from("coach_settings").select("coach_id,pay_start_month,pay_ramp"),
      fetchPrimaryCoachByClient(),
      fetchPayGroupsConfig(),
    ]);
  if (coachesRes.error) throw new Error(coachesRes.error.message);
  if (clientsRes.error) throw new Error(clientsRes.error.message);
  if (settingsRes.error) throw new Error(settingsRes.error.message);

  const coaches = new Map<number, string>();
  for (const c of (coachesRes.data ?? []) as { id: number; name: string | null }[])
    coaches.set(c.id, c.name ?? `#${c.id}`);
  const clients = new Map<number, string>();
  for (const c of (clientsRes.data ?? []) as { id: number; name: string | null }[])
    clients.set(c.id, c.name ?? `#${c.id}`);

  // Staff overrides for the mentor pay-ramp start + per-mentor ramp. Only
  // well-formed 'YYYY-MM' starts are honored; a blank/invalid pay_ramp falls back
  // to the default 35/50/60 (parseRampSpec returns null).
  const startMonthOverride = new Map<number, string>();
  const rampOverride = new Map<number, readonly number[]>();
  for (const s of (settingsRes.data ?? []) as {
    coach_id: number;
    pay_start_month: string | null;
    pay_ramp: string | null;
  }[]) {
    if (s.pay_start_month && /^\d{4}-\d{2}$/.test(s.pay_start_month))
      startMonthOverride.set(s.coach_id, s.pay_start_month);
    const ramp = parseRampSpec(s.pay_ramp);
    if (ramp) rampOverride.set(s.coach_id, ramp);
  }

  // Payout months = each service month + the following month (the rollover tail).
  const months = payoutMonths(invoices);

  // Pay-eligibility from the "Mentors" Payment-group. Null (no templates configured
  // yet) => leave both predicates undefined so the engine uses its legacy 4x/2x/1x
  // engagement rule. Once templates are checked, the LINE-ITEM predicate switches
  // the engine to invoice-truth mode (eligibility/basis/tier from the invoice's own
  // line items; engagement records no longer gate).
  const payEligible = payEligibleForGroup(payGroups, MENTORS_GROUP_ID) ?? undefined;
  const payEligibleLineItem = lineItemEligibleForGroup(payGroups, MENTORS_GROUP_ID) ?? undefined;
  const mentorCoachIds = findGroup(payGroups, MENTORS_GROUP_ID)?.coachIds ?? [];

  return {
    invoices,
    engagements,
    coachName: (id) => coaches.get(id) ?? `#${id}`,
    clientName: (id) => clients.get(id) ?? `#${id}`,
    months,
    startMonthOverride,
    primaryCoachOf: (clientId) => primaryCoach.get(clientId) ?? null,
    rampOverride,
    payEligible,
    payEligibleLineItem,
    mentorCoachIds,
  };
}

// --- Build payout (review records) ---
// A saved human review of one coach's payout for one service month: which lines
// were included, any per-line overrides + notes, the signed-off total, and a
// draft/approved status. One row per (coachId, serviceMonth). The engine numbers
// are recomputed live from fetchPayData; this only persists the human decisions.

export interface PayoutBuildRecord {
  coachId: number;
  serviceMonth: string; // 'YYYY-MM'
  status: BuildStatus;
  builtTotal: number; // signed-off total at save time
  computedTotal: number; // engine total at save time (drift reference)
  lineStates: Record<number, BuildLineState>; // clientId -> review decision (non-default only)
  // Reviewer-set Split % for this build (fraction; null = engine ramp split).
  // Column added by 9971_payout_build_split.sql — reads/writes degrade
  // gracefully when the migration isn't applied yet.
  splitOverride: number | null;
  // Flat per-unit pay added on top of the engine lines (migration 9964; reads
  // degrade gracefully when unapplied).
  pieces: PieceEntry[];
  // Hourly work — hand-entered hours × rate, paid 100% to the mentor (migration
  // 9961; reads degrade gracefully when unapplied). hourlyRate = the default $/h
  // saved with the build (null = never set).
  hours: HourlyEntry[];
  hourlyRate: number | null;
  notes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null; // updated_at
  // "Payment sent" mark (columns from 9969_payout_payment_sent.sql — reads
  // degrade gracefully when unapplied): when the approved payout was actually
  // paid, and the Melio payment number entered as the reference.
  paymentSentAt: string | null;
  paymentRef: string | null;
}

function buildKey(coachId: number, serviceMonth: string): string {
  return `${coachId}|${serviceMonth}`;
}
export { buildKey as payoutBuildKey };

// All saved builds, indexed by `${coachId}|${serviceMonth}`. The table is small
// (one row per reviewed coach-month), so a single fetch backs the whole view.
export async function fetchPayoutBuilds(): Promise<Map<string, PayoutBuildRecord>> {
  // select("*"), not a column list: the newer columns (split_override 9971,
  // payment_sent_at/payment_ref 9969, piece_items 9964, hour_items/hourly_rate
  // 9961) are read when present and default when absent, so ANY subset of those
  // migrations loads. The old
  // fixed-order retry ladder fell back to the base columns whenever 9971 alone was
  // missing — silently hiding saved piece work and "Payment sent" marks.
  const res = await supabase.from("payout_builds").select("*");
  if (res.error) throw new Error(res.error.message);
  const out = new Map<string, PayoutBuildRecord>();
  for (const r of (res.data ?? []) as {
    coach_id: number;
    service_month: string;
    status: BuildStatus;
    built_total: number | null;
    computed_total: number | null;
    line_states: Record<string, BuildLineState> | null;
    split_override?: number | string | null;
    payment_sent_at?: string | null;
    payment_ref?: string | null;
    piece_items?: unknown;
    hour_items?: unknown;
    hourly_rate?: number | string | null;
    notes: string | null;
    reviewed_by: string | null;
    updated_at: string | null;
  }[]) {
    const lineStates: Record<number, BuildLineState> = {};
    for (const [k, v] of Object.entries(r.line_states ?? {})) lineStates[Number(k)] = v;
    const so = r.split_override != null ? Number(r.split_override) : null;
    const hr = r.hourly_rate != null ? Number(r.hourly_rate) : null;
    out.set(buildKey(r.coach_id, r.service_month), {
      coachId: r.coach_id,
      serviceMonth: r.service_month,
      status: r.status,
      builtTotal: Number(r.built_total) || 0,
      computedTotal: Number(r.computed_total) || 0,
      lineStates,
      splitOverride: Number.isFinite(so as number) ? (so as number) : null,
      pieces: parsePieces(r.piece_items),
      hours: parseEntries(r.hour_items),
      hourlyRate: Number.isFinite(hr as number) && (hr as number) >= 0 ? (hr as number) : null,
      notes: r.notes,
      reviewedBy: r.reviewed_by,
      reviewedAt: r.updated_at,
      paymentSentAt: r.payment_sent_at ?? null,
      paymentRef: r.payment_ref ?? null,
    });
  }
  return out;
}

// Mark (or clear) an approved build's payout as actually PAID, with the Melio
// payment number as the reference. Only touches the two payment columns — the
// review itself (line states, totals, status) is untouched. Requires a saved
// build row for the coach+month (the §204 button only lights up once one
// exists) and migration 9969_payout_payment_sent.sql.
export async function setPayoutPaymentSent(
  coachId: number,
  serviceMonth: string,
  sent: { sentAt: string; ref: string | null } | null,
): Promise<void> {
  const { data, error } = await supabase
    .from("payout_builds")
    .update({ payment_sent_at: sent?.sentAt ?? null, payment_ref: sent?.ref ?? null })
    .eq("coach_id", coachId)
    .eq("service_month", serviceMonth)
    .select("coach_id");
  if (error)
    throw new Error(
      `${error.message} — if this mentions payment_sent_at, apply migration 9969_payout_payment_sent.sql`,
    );
  if (!data || data.length === 0)
    throw new Error("No saved build for this coach and month — save/approve the build first.");
}

// Upsert one coach-month's review (draft or approved). line_states keeps only
// non-default decisions so the JSON stays compact and a clean review is empty.
export async function savePayoutBuild(
  reviewedBy: string,
  rec: {
    coachId: number;
    serviceMonth: string;
    status: BuildStatus;
    builtTotal: number;
    computedTotal: number;
    lineStates: Record<number, BuildLineState>;
    splitOverride?: number | null;
    pieces?: PieceEntry[];
    hours?: HourlyEntry[];
    hourlyRate?: number | null;
    notes: string | null;
  },
): Promise<void> {
  const compact: Record<string, BuildLineState> = {};
  for (const [k, v] of Object.entries(rec.lineStates)) {
    if (!isDefaultLineState(v)) compact[k] = v;
  }
  const pieces = normalizePieces(rec.pieces ?? []);
  const hours = normalizeEntries(rec.hours ?? []);
  const row: Record<string, unknown> = {
    coach_id: rec.coachId,
    service_month: rec.serviceMonth,
    status: rec.status,
    built_total: rec.builtTotal,
    computed_total: rec.computedTotal,
    line_states: compact,
    notes: rec.notes,
    reviewed_by: reviewedBy || null,
    split_override: rec.splitOverride ?? null,
    piece_items: pieces,
    pieces_total: piecesTotal(pieces),
    hour_items: hours,
    hourly_rate: rec.hourlyRate ?? null,
    hours_pay_total: laborTotal(hours, rec.hourlyRate ?? 0),
  };
  // An unmigrated database rejects the save naming ONE missing column at a time.
  // Drop it and retry while it only holds its default (no split override / no
  // piece work / no hourly work), else stop and name the migration that adds THAT
  // column (lib/schemaFallback) — so ordinary saves work on any subset of
  // 9961/9964/9971.
  const droppable = new Set<string>();
  if (rec.splitOverride == null) droppable.add("split_override");
  if (!pieces.length) droppable.add("piece_items").add("pieces_total");
  if (!hours.length) droppable.add("hour_items").add("hourly_rate").add("hours_pay_total");
  await saveWithFallback(
    row,
    (r) => supabase.from("payout_builds").upsert(r, { onConflict: "coach_id,service_month" }),
    PAYOUT_BUILD_COLUMN_MIGRATIONS,
    droppable,
  );
}

// Discard a saved review (RLS lets a reviewer delete only their own records).
export async function deletePayoutBuild(coachId: number, serviceMonth: string): Promise<void> {
  const { error } = await supabase
    .from("payout_builds")
    .delete()
    .eq("coach_id", coachId)
    .eq("service_month", serviceMonth);
  if (error) throw new Error(error.message);
}

// --- Raw data viewer ---

// --- Margins on Mentoring (§602) + Margins by tier (§606) ---
// Rows for the pure margin math in lib/margins.ts. Reads: ca_invoices,
// ca_appointments (mentoring/group, status A, with start_raw +
// counts_in_engagement), ca_engagements (with next_invoice_date when migration
// 9963 is applied — every read falls back to a select without it so the tab
// still loads on an older database), ca_coaches (names).

interface RawMarginInvoice {
  id: number | null;
  invoice_number: string | null;
  client_id?: number | null;
  date_of: string | null;
  date_added: string | null;
  date_due: string | null;
  amount: number | string | null;
  amount_paid: number | string | null;
  line_items: unknown;
  payments: unknown;
}
interface RawMarginMeeting {
  id: number | null;
  client_id?: number | null;
  name: string | null;
  category: string;
  engagement_id: number | null;
  coach_id: number | null;
  start_date: string | null;
  start_raw: string | null;
  counts_in_engagement: number | null;
}
interface RawMarginEngagement {
  id: number | null;
  client_id?: number | null;
  name: string | null;
  start_date: string | null;
  end_date: string | null;
  is_complete: boolean | null;
  is_canceled: boolean | null;
  next_invoice_date?: string | null;
}
const MARGIN_INVOICE_SELECT =
  "id,invoice_number,client_id,date_of,date_added,date_due,amount,amount_paid,line_items,payments";
const MARGIN_MEETING_SELECT =
  "id,client_id,name,category,engagement_id,coach_id,start_date,start_raw,counts_in_engagement";
const MARGIN_ENGAGEMENT_SELECT = "id,client_id,name,start_date,end_date,is_complete,is_canceled";

function toMarginInvoice(inv: RawMarginInvoice): MarginInvoiceInput {
  return {
    id: inv.id,
    invoiceNumber: inv.invoice_number,
    serviceDate: inv.date_of,
    issuedDate: inv.date_added,
    dueDate: inv.date_due,
    amount: Number(inv.amount) || 0,
    collected: Number(inv.amount_paid) || 0,
    lineItems: normInvoiceLineItems(inv.line_items),
    payments: normInvoicePayments(inv.payments),
  };
}
function toMarginMeeting(a: RawMarginMeeting, coachName: Map<number, string>): MarginMeetingInput {
  return {
    id: a.id,
    name: a.name ?? "",
    isGroup: a.category === "group",
    coachName: a.coach_id != null ? (coachName.get(a.coach_id) ?? `#${a.coach_id}`) : null,
    engagementId: a.engagement_id,
    startDate: a.start_date,
    startRaw: a.start_raw,
    countsInEngagement: a.counts_in_engagement,
  };
}
function toMarginEngagement(e: RawMarginEngagement): MarginEngagementInput {
  return {
    id: e.id,
    name: e.name,
    startDate: e.start_date,
    endDate: e.end_date,
    isComplete: !!e.is_complete,
    isCanceled: !!e.is_canceled,
    nextInvoiceDate: e.next_invoice_date ?? null,
  };
}

async function fetchCoachNameMap(): Promise<Map<number, string>> {
  const { data, error } = await supabase.from("ca_coaches").select("id,name");
  if (error) throw new Error(error.message);
  const m = new Map<number, string>();
  for (const c of (data ?? []) as { id: number; name: string | null }[])
    m.set(c.id, c.name ?? `#${c.id}`);
  return m;
}

// Engagements for one client (clientId given) or every client (null), paged,
// with the 9963 column when the database has it.
async function fetchMarginEngagements(
  clientId: number | null,
): Promise<{ rows: RawMarginEngagement[]; nextInvoiceColumn: boolean }> {
  let nextInvoiceColumn = true;
  const out: RawMarginEngagement[] = [];
  const pageSize = 1000;
  for (let f = 0; ; f += pageSize) {
    const build = (cols: string) => {
      let q = supabase.from("ca_engagements").select(cols);
      if (clientId != null) q = q.eq("client_id", clientId);
      return q.range(f, f + pageSize - 1);
    };
    let res = await build(`${MARGIN_ENGAGEMENT_SELECT},next_invoice_date`);
    if (res.error && /next_invoice/i.test(res.error.message)) {
      // Pre-9963 database: retry without the new column.
      nextInvoiceColumn = false;
      res = await build(MARGIN_ENGAGEMENT_SELECT);
    }
    if (res.error) throw new Error(res.error.message);
    const batch = (res.data ?? []) as unknown as RawMarginEngagement[];
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return { rows: out, nextInvoiceColumn };
}

// Invoices / mentoring meetings for a set of clients, chunked so the `in` list
// stays a sane URL length, each chunk paged.
async function fetchMarginInvoicesFor(clientIds: number[]): Promise<RawMarginInvoice[]> {
  const out: RawMarginInvoice[] = [];
  const pageSize = 1000;
  for (let c = 0; c < clientIds.length; c += 150) {
    const chunk = clientIds.slice(c, c + 150);
    for (let f = 0; ; f += pageSize) {
      const { data, error } = await supabase
        .from("ca_invoices")
        .select(MARGIN_INVOICE_SELECT)
        .in("client_id", chunk)
        .range(f, f + pageSize - 1);
      if (error) throw new Error(error.message);
      const batch = (data ?? []) as RawMarginInvoice[];
      out.push(...batch);
      if (batch.length < pageSize) break;
    }
  }
  return out;
}
async function fetchMarginMeetingsFor(clientIds: number[]): Promise<RawMarginMeeting[]> {
  const out: RawMarginMeeting[] = [];
  const pageSize = 1000;
  for (let c = 0; c < clientIds.length; c += 150) {
    const chunk = clientIds.slice(c, c + 150);
    for (let f = 0; ; f += pageSize) {
      const { data, error } = await supabase
        .from("ca_appointments")
        .select(MARGIN_MEETING_SELECT)
        .in("client_id", chunk)
        .in("category", ["mentoring", "group"])
        .eq("status", "A")
        .range(f, f + pageSize - 1);
      if (error) throw new Error(error.message);
      const batch = (data ?? []) as RawMarginMeeting[];
      out.push(...batch);
      if (batch.length < pageSize) break;
    }
  }
  return out;
}

export interface MenteeMarginData {
  invoices: MarginInvoiceInput[];
  meetings: MarginMeetingInput[];
  engagements: MarginEngagementInput[];
  nextInvoiceColumn: boolean; // false = pre-9963 database (scheduled invoices unknown)
}

// One mentee's rows (the per-mentee card, §602).
export async function fetchMenteeMarginInputs(clientId: number): Promise<MenteeMarginData> {
  const [invoices, meetings, coachName, engs] = await Promise.all([
    fetchMarginInvoicesFor([clientId]),
    fetchMarginMeetingsFor([clientId]),
    fetchCoachNameMap(),
    fetchMarginEngagements(clientId),
  ]);
  return {
    invoices: invoices.map(toMarginInvoice),
    meetings: meetings.map((a) => toMarginMeeting(a, coachName)),
    engagements: engs.rows.map(toMarginEngagement),
    nextInvoiceColumn: engs.nextInvoiceColumn,
  };
}

// Client ids with an OPEN 4x / 2x / 1x engagement right now, minus placeholder /
// group clients (ca_clients.is_excluded). The "active mentee" population behind
// the §602 picker (the user: "only active mentees in the dropdown") and §606.
export async function fetchActiveMentoringClientIds(): Promise<Set<number>> {
  const [engs, clientsRes] = await Promise.all([
    fetchMarginEngagements(null),
    supabase.from("ca_clients").select("id").eq("is_excluded", true),
  ]);
  if (clientsRes.error) throw new Error(clientsRes.error.message);
  const placeholder = new Set<number>();
  for (const c of (clientsRes.data ?? []) as { id: number }[]) placeholder.add(c.id);
  const active = new Set<number>();
  for (const e of engs.rows) {
    if (e.client_id == null || e.is_complete || e.is_canceled) continue;
    if (placeholder.has(e.client_id)) continue;
    if (isMentoringTier(engagementTier(e.name))) active.add(e.client_id);
  }
  return active;
}

export interface TierMarginData {
  members: TierMemberInput[]; // every active mentee (open 4x/2x/1x), test/placeholder clients dropped
  excludedClients: number; // active clients dropped as test mentees / placeholder clients
  nextInvoiceColumn: boolean;
}

// Every ACTIVE mentee's rows (the by-tier card, §606). Population = clients with
// an open 4x / 2x / 1x engagement in the mirror (same rule as the JYF-vs-
// mentoring card), minus staff-flagged test mentees (mentees.is_test) and
// placeholder/group clients (ca_clients.is_excluded). Names and owner come from
// the mentees source of truth when the client is on it, else ca_clients.
export async function fetchTierMarginInputs(): Promise<TierMarginData> {
  return fetchMarginMembers("active");
}

// "active" = an OPEN 4x / 2x / 1x engagement right now (§606). "all" = ANY 4x /
// 2x / 1x engagement, open or not (§608 — past months need the revenue of mentees
// who have since graduated or left). Same exclusions either way.
async function fetchMarginMembers(scope: "active" | "all"): Promise<TierMarginData> {
  const today = todayYmd();
  const [menteeRows, clientsRes, coachName, engs] = await Promise.all([
    fetchMentees(),
    supabase.from("ca_clients").select("id,name,is_excluded"),
    fetchCoachNameMap(),
    fetchMarginEngagements(null),
  ]);
  if (clientsRes.error) throw new Error(clientsRes.error.message);

  const excluded = new Set<number>();
  const clientName = new Map<number, string | null>();
  for (const c of (clientsRes.data ?? []) as {
    id: number;
    name: string | null;
    is_excluded: boolean;
  }[]) {
    clientName.set(c.id, c.name);
    if (c.is_excluded) excluded.add(c.id);
  }
  const effective = new Map<number, EffectiveMentee>();
  for (const r of menteeRows) {
    if (r.client_id == null) continue;
    const m = toEffectiveMentee(r, today);
    effective.set(r.client_id, m);
    if (m.isTest) excluded.add(r.client_id);
  }

  // Active = an open mentoring engagement right now ("all": any mentoring engagement).
  const active = new Set<number>();
  for (const e of engs.rows) {
    if (e.client_id == null) continue;
    if (scope === "active" && (e.is_complete || e.is_canceled)) continue;
    if (isMentoringTier(engagementTier(e.name))) active.add(e.client_id);
  }
  let excludedClients = 0;
  const ids: number[] = [];
  for (const id of active) {
    if (excluded.has(id)) excludedClients++;
    else ids.push(id);
  }
  ids.sort((a, b) => a - b);

  const [invoices, meetings] = await Promise.all([
    fetchMarginInvoicesFor(ids),
    fetchMarginMeetingsFor(ids),
  ]);
  const invBy = new Map<number, MarginInvoiceInput[]>();
  for (const inv of invoices) {
    if (inv.client_id == null) continue;
    let arr = invBy.get(inv.client_id);
    if (!arr) invBy.set(inv.client_id, (arr = []));
    arr.push(toMarginInvoice(inv));
  }
  const mtgBy = new Map<number, MarginMeetingInput[]>();
  for (const a of meetings) {
    if (a.client_id == null) continue;
    let arr = mtgBy.get(a.client_id);
    if (!arr) mtgBy.set(a.client_id, (arr = []));
    arr.push(toMarginMeeting(a, coachName));
  }
  const engBy = new Map<number, MarginEngagementInput[]>();
  for (const e of engs.rows) {
    if (e.client_id == null) continue;
    let arr = engBy.get(e.client_id);
    if (!arr) engBy.set(e.client_id, (arr = []));
    arr.push(toMarginEngagement(e));
  }

  const members: TierMemberInput[] = ids.map((id) => {
    const m = effective.get(id);
    return {
      clientId: id,
      name: m?.name || clientName.get(id) || `#${id}`,
      ownerCoachName: m?.ownerCoachName ?? null,
      invoices: invBy.get(id) ?? [],
      meetings: mtgBy.get(id) ?? [],
      engagements: engBy.get(id) ?? [],
    };
  });
  return { members, excludedClients, nextInvoiceColumn: engs.nextInvoiceColumn };
}

export interface MentorCostData {
  members: TierMemberInput[]; // every mentoring client (any 4x/2x/1x engagement), exclusions applied
  excludedClients: number;
  builds: MentorPayBuildInput[]; // every saved payout build, with its piece-work + hourly totals
  hourlyColumn: boolean; // false = migration 9961 not applied (hourly work can't be saved yet)
}

// Mentor pay cost by month (§608): every mentoring client's rows (so past months
// keep the revenue of mentees who have since left) + every saved payout build's
// extras. The builds' coach names come from the CA coach mirror.
export async function fetchMentorCostInputs(): Promise<MentorCostData> {
  const [members, builds, coachName, probe] = await Promise.all([
    fetchMarginMembers("all"),
    fetchPayoutBuilds(),
    fetchCoachNameMap(),
    supabase.from("payout_builds").select("hour_items").limit(1),
  ]);
  return {
    members: members.members,
    excludedClients: members.excludedClients,
    builds: [...builds.values()].map((b) => ({
      coachId: b.coachId,
      coachName: coachName.get(b.coachId) ?? `#${b.coachId}`,
      serviceMonth: b.serviceMonth,
      approved: b.status === "approved",
      piecesTotal: piecesTotal(b.pieces),
      hourlyPay: laborTotal(b.hours, b.hourlyRate ?? 0),
      hours: hoursTotal(normalizeEntries(b.hours)),
    })),
    hourlyColumn: !probe.error,
  };
}

// --- User permissions (Admin §405, bones) ---
// One row per person, matched to the signed-in auth user by email. Resolution
// rules live in lib/permissions.ts (no row => all tabs; admins always all).

export interface AppUserRecord {
  id: string;
  email: string;
  displayName: string | null;
  role: AppRole;
  allowedTabs: string[] | null; // null = role default
  coachId: number | null;
  isActive: boolean;
  notes: string | null;
}

function normAppUserRow(r: Record<string, unknown>): AppUserRecord {
  return {
    id: String(r.id),
    email: String(r.email ?? ""),
    displayName: (r.display_name as string | null) ?? null,
    role: normalizeRole(r.role as string | null),
    allowedTabs: Array.isArray(r.allowed_tabs) ? (r.allowed_tabs as string[]) : null,
    coachId: r.coach_id != null ? Number(r.coach_id) : null,
    isActive: r.is_active !== false,
    notes: (r.notes as string | null) ?? null,
  };
}

export async function fetchAppUsers(): Promise<AppUserRecord[]> {
  const { data, error } = await supabase
    .from("app_users")
    .select("id,email,display_name,role,allowed_tabs,coach_id,is_active,notes")
    .order("email");
  if (error) throw new Error(`${error.message} — is migration 9968_app_users.sql applied?`);
  return ((data ?? []) as Record<string, unknown>[]).map(normAppUserRow);
}

// The signed-in user's permission record, or null when none exists (=> all
// tabs). DEFENSIVE: any error (table missing, RLS) also returns null so an
// unapplied migration can never lock the app. Matching is exact
// case-insensitive EQUALITY done client-side — NOT ilike, whose pattern
// characters (_ %) would let j_smith@x.com match jasmith@x.com's row. The
// table is tiny (one row per person), so fetching it is cheap.
export async function fetchMyAppUser(
  email: string | null | undefined,
): Promise<AppUserRecord | null> {
  if (!email) return null;
  const want = email.trim().toLowerCase();
  const { data, error } = await supabase
    .from("app_users")
    .select("id,email,display_name,role,allowed_tabs,coach_id,is_active,notes")
    .limit(500);
  if (error || !data) return null;
  const hit = (data as Record<string, unknown>[]).find(
    (r) =>
      String(r.email ?? "")
        .trim()
        .toLowerCase() === want,
  );
  return hit ? normAppUserRow(hit) : null;
}

export async function saveAppUser(
  createdBy: string,
  rec: {
    id?: string; // absent = insert
    email: string;
    displayName: string | null;
    role: AppRole;
    allowedTabs: string[] | null;
    coachId: number | null;
    isActive: boolean;
    notes?: string | null;
  },
): Promise<void> {
  const row: Record<string, unknown> = {
    email: rec.email.trim(),
    display_name: rec.displayName,
    role: rec.role,
    allowed_tabs: rec.allowedTabs,
    coach_id: rec.coachId,
    is_active: rec.isActive,
    notes: rec.notes ?? null,
  };
  let error;
  if (rec.id) {
    ({ error } = await supabase.from("app_users").update(row).eq("id", rec.id));
  } else {
    row.created_by = createdBy || null;
    ({ error } = await supabase.from("app_users").insert(row));
  }
  if (error) throw new Error(`${error.message} — is migration 9968_app_users.sql applied?`);
}

export async function deleteAppUser(id: string): Promise<void> {
  const { error } = await supabase.from("app_users").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// --- Time clock (§208) ---
// Clock-in/out entries per person (matched by auth email). clock_out null =
// still on the clock; submitted_at set = sent to payroll (locked).

export interface TimeEntry {
  id: string;
  userEmail: string;
  clockIn: string; // ISO timestamptz
  clockOut: string | null;
  note: string | null;
  submittedAt: string | null;
}

function normTimeEntry(r: Record<string, unknown>): TimeEntry {
  return {
    id: String(r.id),
    userEmail: String(r.user_email ?? ""),
    clockIn: String(r.clock_in),
    clockOut: (r.clock_out as string | null) ?? null,
    note: (r.note as string | null) ?? null,
    submittedAt: (r.submitted_at as string | null) ?? null,
  };
}

// Recent entries for everyone (the table is small; totals + the all-staff
// summary come from one fetch). Newest first.
export async function fetchTimeEntries(limit = 1000): Promise<TimeEntry[]> {
  const { data, error } = await supabase
    .from("time_entries")
    .select("id,user_email,clock_in,clock_out,note,submitted_at")
    .order("clock_in", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`${error.message} — is migration 9966_time_entries.sql applied?`);
  return ((data ?? []) as Record<string, unknown>[]).map(normTimeEntry);
}

// Emails are normalized to lowercase at every write so reads/updates can use
// exact equality without casing drift between devices or account changes.
const normEmail = (e: string) => e.trim().toLowerCase();

export async function clockIn(createdBy: string, userEmail: string): Promise<void> {
  const email = normEmail(userEmail);
  // Refuse a second open entry (a stale tab still showing "Clock in"). The
  // partial unique index in 9966 backstops the remaining race window.
  const { data: openRows, error: openErr } = await supabase
    .from("time_entries")
    .select("id")
    .eq("user_email", email)
    .is("clock_out", null)
    .limit(1);
  if (openErr) throw new Error(`${openErr.message} — is migration 9966_time_entries.sql applied?`);
  if (openRows && openRows.length > 0)
    throw new Error(
      "You're already clocked in (maybe from another device) — refresh to see the running entry.",
    );
  const { error } = await supabase.from("time_entries").insert({
    user_email: email,
    clock_in: new Date().toISOString(),
    created_by: createdBy || null,
  });
  if (error) {
    // The partial unique index (uq_time_entries_open) caught a racing double
    // clock-in — report it as the state it is, not as a database problem.
    if (/uq_time_entries_open|duplicate key/i.test(error.message))
      throw new Error(
        "You're already clocked in (maybe from another device) — refresh to see the running entry.",
      );
    throw new Error(`${error.message} — is migration 9966_time_entries.sql applied?`);
  }
}

// Close an open entry. Guards: only a still-open row is touched (a stale tab
// can't rewrite an entry that was already closed/submitted elsewhere), and the
// timestamp is clamped to >= clock_in so cross-device clock skew can't trip the
// table's clock_out >= clock_in check and wedge the entry open.
export async function clockOut(entryId: string, clockInIso?: string): Promise<void> {
  let out = new Date().toISOString();
  if (clockInIso && out < clockInIso) out = clockInIso;
  const { data, error } = await supabase
    .from("time_entries")
    .update({ clock_out: out })
    .eq("id", entryId)
    .is("clock_out", null)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0)
    throw new Error(
      "This entry was already clocked out (maybe on another device) — refreshing the list.",
    );
}

export async function updateTimeEntryNote(entryId: string, note: string | null): Promise<void> {
  const { error } = await supabase.from("time_entries").update({ note }).eq("id", entryId);
  if (error) throw new Error(error.message);
}

export async function deleteTimeEntry(entryId: string): Promise<void> {
  // RLS only lets a person delete their OWN unsubmitted entries — verify a row
  // actually went away so a filtered-to-nothing delete isn't shown as success.
  const { data, error } = await supabase
    .from("time_entries")
    .delete()
    .eq("id", entryId)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0)
    throw new Error(
      "Couldn't delete this entry (not yours, or already submitted) — refreshing the list.",
    );
}

// Submit every completed, unsubmitted entry for this person for payroll.
// Matches by the same normalized (lowercase) email clockIn writes.
export async function submitTimeEntries(userEmail: string): Promise<number> {
  const { data, error } = await supabase
    .from("time_entries")
    .update({ submitted_at: new Date().toISOString() })
    .eq("user_email", normEmail(userEmail))
    .is("submitted_at", null)
    .not("clock_out", "is", null)
    .select("id");
  if (error) throw new Error(error.message);
  return data?.length ?? 0;
}

// --- Report financial event (§651) + notifications (§907) ---

export interface FinancialEvent {
  id: string;
  happenedOn: string; // YYYY-MM-DD
  vendor: string;
  description: string | null;
  paymentMethod: string | null;
  receiptPath: string | null;
  createdByEmail: string | null;
  createdAt: string;
}

export async function fetchFinancialEvents(limit = 200): Promise<FinancialEvent[]> {
  const { data, error } = await supabase
    .from("financial_events")
    .select(
      "id,happened_on,vendor,description,payment_method,receipt_path,created_by_email,created_at",
    )
    .order("happened_on", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`${error.message} — is migration 9965_financial_events.sql applied?`);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    happenedOn: String(r.happened_on),
    vendor: String(r.vendor ?? ""),
    description: (r.description as string | null) ?? null,
    paymentMethod: (r.payment_method as string | null) ?? null,
    receiptPath: (r.receipt_path as string | null) ?? null,
    createdByEmail: (r.created_by_email as string | null) ?? null,
    createdAt: String(r.created_at ?? ""),
  }));
}

// Upload a receipt into the private `receipts` bucket; returns the storage path
// to keep on the financial_events row.
export async function uploadReceipt(file: File): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80) || "receipt";
  const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${safeName}`;
  const { error } = await supabase.storage.from("receipts").upload(path, file, { upsert: false });
  if (error)
    throw new Error(
      `Receipt upload failed: ${error.message} — is the 'receipts' storage bucket created (migration 9965)?`,
    );
  return path;
}

// A short-lived signed URL to view a stored receipt (the bucket is private).
export async function receiptUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("receipts").createSignedUrl(path, 300);
  if (error || !data?.signedUrl)
    throw new Error(error?.message ?? "Could not sign the receipt URL");
  return data.signedUrl;
}

export async function createFinancialEvent(
  createdBy: string,
  createdByEmail: string | null,
  rec: {
    happenedOn: string;
    vendor: string;
    description: string | null;
    paymentMethod: string | null;
    receiptPath: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from("financial_events").insert({
    happened_on: rec.happenedOn,
    vendor: rec.vendor,
    description: rec.description,
    payment_method: rec.paymentMethod,
    receipt_path: rec.receiptPath,
    created_by: createdBy || null,
    created_by_email: createdByEmail,
  });
  if (error) throw new Error(`${error.message} — is migration 9965_financial_events.sql applied?`);
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  linkTab: string | null;
  createdAt: string;
  readBy: string[];
}

// Newest-first feed for the topbar bell. DEFENSIVE: an unapplied 9965 returns
// an empty feed (the bell just shows nothing) instead of erroring the whole app.
export async function fetchNotifications(limit = 50): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from("app_notifications")
    .select("id,kind,title,body,link_tab,created_at,read_by")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    kind: String(r.kind ?? "info"),
    title: String(r.title ?? ""),
    body: (r.body as string | null) ?? null,
    linkTab: (r.link_tab as string | null) ?? null,
    createdAt: String(r.created_at ?? ""),
    readBy: Array.isArray(r.read_by) ? (r.read_by as string[]) : [],
  }));
}

export async function createNotification(
  createdBy: string,
  rec: { kind: string; title: string; body: string | null; linkTab?: string | null },
): Promise<void> {
  const { error } = await supabase.from("app_notifications").insert({
    kind: rec.kind,
    title: rec.title,
    body: rec.body,
    link_tab: rec.linkTab ?? null,
    created_by: createdBy || null,
  });
  if (error) throw new Error(`${error.message} — is migration 9965_financial_events.sql applied?`);
}

// Append this user to read_by on the given notifications (dismiss). Prefers
// the atomic server-side append (mark_notification_read in migration 9965 —
// array_append in one UPDATE, so two users dismissing concurrently can't
// overwrite each other); falls back to a FRESH read-modify-write per row when
// the function isn't installed (still narrows the stale-snapshot window from
// the 60s poll to milliseconds).
export async function markNotificationsRead(
  userId: string,
  notifications: AppNotification[],
): Promise<void> {
  if (!userId) return;
  for (const n of notifications) {
    if (n.readBy.includes(userId)) continue;
    const rpc = await supabase.rpc("mark_notification_read", { nid: n.id });
    if (!rpc.error) continue;
    const fresh = await supabase
      .from("app_notifications")
      .select("read_by")
      .eq("id", n.id)
      .limit(1);
    if (fresh.error) throw new Error(fresh.error.message);
    const current = Array.isArray(fresh.data?.[0]?.read_by)
      ? (fresh.data![0].read_by as string[])
      : [];
    if (current.includes(userId)) continue;
    const { error } = await supabase
      .from("app_notifications")
      .update({ read_by: [...current, userId] })
      .eq("id", n.id);
    if (error) throw new Error(error.message);
  }
}

// --- Update Mentee (§551): a mentee's CA engagements for the Transition form ---

export interface ClientEngagement {
  clientId: number;
  coachId: number | null;
  name: string | null;
  startDate: string | null;
  endDate: string | null;
  isCanceled: boolean;
}

export async function fetchClientEngagements(clientId: number): Promise<ClientEngagement[]> {
  const { data, error } = await supabase
    .from("ca_engagements")
    .select("client_id,coach_id,start_date,end_date,is_canceled,name")
    .eq("client_id", clientId)
    .order("start_date", { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((e) => ({
    clientId: Number(e.client_id),
    coachId: e.coach_id != null ? Number(e.coach_id) : null,
    name: (e.name as string | null) ?? null,
    startDate: (e.start_date as string | null) ?? null,
    endDate: (e.end_date as string | null) ?? null,
    isCanceled: e.is_canceled === true,
  }));
}

// id -> display name for every coach (small table; used by the Transition form).
export async function fetchCoachNames(): Promise<Map<number, string>> {
  const { data, error } = await supabase.from("ca_coaches").select("id,name");
  if (error) throw new Error(error.message);
  const m = new Map<number, string>();
  for (const c of (data ?? []) as { id: number; name: string | null }[])
    m.set(c.id, c.name ?? `#${c.id}`);
  return m;
}

export const RAW_TABLES = [
  "app_notifications",
  "app_users",
  "ca_appointments",
  "ca_clients",
  "ca_coaches",
  "ca_course_participants",
  "ca_engagements",
  "ca_engagement_templates",
  "ca_invoices",
  "ca_offerings",
  "ca_offering_submissions",
  "coach_settings",
  "discovery_outcomes",
  "financial_events",
  "manual_metrics",
  "mentees",
  "payout_builds",
  "paystubs",
  "program_hours",
  "staff_pay_builds",
  "staff_pay_profiles",
  "sync_runs",
  "time_entries",
] as const;

export type RawTable = (typeof RAW_TABLES)[number];

export async function fetchTable(
  table: RawTable,
  limit = 100,
): Promise<{ rows: Record<string, unknown>[]; total: number }> {
  const { data, error, count } = await supabase
    .from(table)
    .select("*", { count: "exact" })
    .limit(limit);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Record<string, unknown>[];
  return { rows, total: count ?? rows.length };
}

// Page through an entire raw table for CSV export. Supabase caps each request
// at ~1000 rows, so we walk by `range` until the page comes back short.
export async function fetchAllRows(table: RawTable): Promise<Record<string, unknown>[]> {
  const pageSize = 1000;
  const out: Record<string, unknown>[] = [];
  for (let f = 0; ; f += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .range(f, f + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as Record<string, unknown>[];
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return out;
}

// --- Sync runs + settings (Admin) ---

export async function listSyncRuns(limit = 10): Promise<SyncRun[]> {
  return err<SyncRun[]>(
    await supabase
      .from("sync_runs")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(limit),
  );
}

export async function fetchSettings(): Promise<Record<string, number | null>> {
  const rows = err<{ key: string; value: number | null }[]>(
    await supabase.from("app_settings").select("key,value"),
  );
  const out: Record<string, number | null> = {};
  for (const r of rows) out[r.key] = (r.value as number | null) ?? null;
  return out;
}

export async function updateSetting(key: string, value: number | null): Promise<void> {
  const { error } = await supabase.from("app_settings").update({ value }).eq("key", key);
  if (error) throw new Error(error.message);
}

// --- Company options (org-wide dashboard settings; string-valued app_settings) ---

// All string-valued settings (the Company options live alongside the numeric
// budget/sync settings in app_settings; we surface only the string ones here).
export async function fetchCompanyOptions(): Promise<Record<string, string>> {
  const rows = err<{ key: string; value: unknown }[]>(
    await supabase.from("app_settings").select("key,value"),
  );
  const out: Record<string, string> = {};
  for (const r of rows) if (typeof r.value === "string") out[r.key] = r.value;
  return out;
}

export async function setCompanyOption(key: string, value: string): Promise<void> {
  // Staff can UPDATE app_settings but not INSERT, so an unseeded key makes the
  // update match 0 rows without erroring — verify a row was actually written so
  // "Saved ✓" is never shown for a value that silently didn't persist.
  const { data, error } = await supabase
    .from("app_settings")
    .update({ value })
    .eq("key", key)
    .select("key");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0)
    throw new Error(
      `Option "${key}" isn't seeded in app_settings — apply its migration in the Supabase SQL Editor first.`,
    );
}

// --- Payment groups (Company options §451) ---
// The engagement-template mirror (row source for the checkbox grid) + the org-wide
// config mapping templates + coaches to staff groups used for payouts.

export interface EngagementTemplate {
  id: number;
  name: string;
  managingCoachId: number | null;
  allocationUnit: string | null;
  allocation: number | null;
}

export async function fetchEngagementTemplates(): Promise<EngagementTemplate[]> {
  const { data, error } = await supabase
    .from("ca_engagement_templates")
    .select("id,name,managing_coach_id,allocation_unit,allocation")
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  const templates = (
    (data ?? []) as {
      id: number;
      name: string | null;
      managing_coach_id: number | null;
      allocation_unit: string | null;
      allocation: number | null;
    }[]
  ).map((t) => ({
    id: t.id,
    name: t.name ?? `#${t.id}`,
    managingCoachId: t.managing_coach_id,
    allocationUnit: t.allocation_unit,
    allocation: t.allocation,
  }));
  if (templates.length > 0) return templates;
  // The CA mirror hasn't been refreshed yet (Refresh templates / Sync). Fall back
  // to the distinct engagement names already synced so the §451 grid is usable
  // immediately — an opened engagement carries its template's exact name. Synthetic
  // negative ids keep these apart from real template ids; the grid keys by NAME.
  // Paged: Supabase caps a request at ~1000 rows and ca_engagements can exceed it.
  const seen = new Map<string, string>();
  const pageSize = 1000;
  for (let f = 0; ; f += pageSize) {
    const { data: engs, error: engErr } = await supabase
      .from("ca_engagements")
      .select("name")
      .range(f, f + pageSize - 1);
    if (engErr) return templates;
    const batch = (engs ?? []) as { name: string | null }[];
    for (const e of batch) {
      const name = (e.name ?? "").replace(/\s+/g, " ").trim();
      if (!name) continue;
      const k = name.toLowerCase();
      if (!seen.has(k)) seen.set(k, name);
    }
    if (batch.length < pageSize) break;
  }
  return [...seen.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((name, i) => ({
      id: -(i + 1),
      name,
      managingCoachId: null,
      allocationUnit: null,
      allocation: null,
    }));
}

const PAY_GROUPS_KEY = "pay_engagement_groups";

export async function fetchPayGroupsConfig(): Promise<PayGroupsConfig> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", PAY_GROUPS_KEY)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const value = (data as { value?: unknown } | null)?.value;
  return parsePayGroupsConfig(typeof value === "string" ? value : null);
}

export async function savePayGroupsConfig(cfg: PayGroupsConfig): Promise<void> {
  await setCompanyOption(PAY_GROUPS_KEY, serializePayGroupsConfig(cfg));
}

// --- Hourly staff pay (timesheets) + paystub history (migration 9970) -------
// staff_pay_profiles: who gets paid hourly and at what rate. staff_pay_builds:
// one timesheet build per profile+month. paystubs: the archive of every printed
// stub (mentor + hourly) as the exact HTML document that was generated.

// A select result with the row shape left open — for the "retry without the
// newer columns" fallbacks, where the two selects infer different row types.
type LooseSelect = { data: unknown[] | null; error: { message: string } | null };

export interface StaffPayProfile {
  id: string;
  name: string;
  coachId: number | null;
  hourlyRate: number;
  active: boolean;
  notes: string | null;
  email: string | null; // where their pay stubs are emailed (9962)
}

export async function fetchStaffPayProfiles(): Promise<StaffPayProfile[]> {
  const cols = "id,name,coach_id,hourly_rate,active,notes";
  // email needs 9962 — retry without it so the screen still loads.
  let res: LooseSelect = await supabase
    .from("staff_pay_profiles")
    .select(`${cols},email`)
    .order("name", { ascending: true });
  if (res.error)
    res = await supabase.from("staff_pay_profiles").select(cols).order("name", { ascending: true });
  const { data, error } = res;
  if (error) throw new Error(error.message);
  return (
    (data ?? []) as {
      id: string;
      name: string | null;
      coach_id: number | null;
      hourly_rate: number | string | null;
      active: boolean | null;
      notes: string | null;
      email?: string | null;
    }[]
  ).map((r) => ({
    id: r.id,
    name: r.name ?? "",
    coachId: r.coach_id,
    hourlyRate: Number(r.hourly_rate) || 0,
    active: r.active ?? true,
    notes: r.notes,
    email: r.email ?? null,
  }));
}

export async function createStaffPayProfile(
  createdBy: string,
  p: { name: string; hourlyRate: number; coachId?: number | null; email?: string | null },
): Promise<void> {
  const row: Record<string, unknown> = {
    name: p.name,
    hourly_rate: p.hourlyRate,
    coach_id: p.coachId ?? null,
    created_by: createdBy || null,
  };
  const email = p.email?.trim() || null;
  if (email) row.email = email;
  const { error } = await supabase.from("staff_pay_profiles").insert(row);
  if (error)
    throw new Error(
      /email/.test(error.message)
        ? `${error.message} — apply migration 9962_paystub_email.sql to save staff emails`
        : error.message,
    );
}

export async function updateStaffPayProfile(
  id: string,
  patch: {
    name?: string;
    hourlyRate?: number;
    active?: boolean;
    notes?: string | null;
    email?: string | null;
  },
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.name != null) row.name = patch.name;
  if (patch.hourlyRate != null) row.hourly_rate = patch.hourlyRate;
  if (patch.active != null) row.active = patch.active;
  if ("notes" in patch) row.notes = patch.notes;
  if ("email" in patch) row.email = patch.email?.trim() || null;
  const { error } = await supabase.from("staff_pay_profiles").update(row).eq("id", id);
  if (error)
    throw new Error(
      /email/.test(error.message)
        ? `${error.message} — apply migration 9962_paystub_email.sql to save staff emails`
        : error.message,
    );
}

export interface StaffPayBuildRecord {
  profileId: string;
  periodMonth: string; // 'YYYY-MM'
  rate: number;
  entries: HourlyEntry[];
  hoursTotal: number;
  pieces: PieceEntry[];
  adjustment: number;
  adjustmentNote: string | null;
  notes: string | null;
  total: number;
  status: BuildStatus;
  updatedAt: string | null;
  // "Payment sent" mark (9962 — reads degrade gracefully when unapplied): when
  // the approved timesheet was actually paid + the Melio payment number.
  paymentSentAt: string | null;
  paymentRef: string | null;
}

export function staffPayBuildKey(profileId: string, periodMonth: string): string {
  return `${profileId}|${periodMonth}`;
}

export async function fetchStaffPayBuilds(): Promise<Map<string, StaffPayBuildRecord>> {
  // piece_items needs 9964 — retry without it so the screen still loads (piece
  // work just won't persist) on an un-migrated database.
  const cols =
    "profile_id,period_month,rate,entries,hours_total,adjustment,adjustment_note,notes,total,status,updated_at";
  // payment_sent_at/payment_ref need 9962 — retry without them first.
  let res = await supabase
    .from("staff_pay_builds")
    .select(`${cols},piece_items,payment_sent_at,payment_ref`);
  if (res.error) res = await supabase.from("staff_pay_builds").select(`${cols},piece_items`);
  if (res.error) res = await supabase.from("staff_pay_builds").select(cols);
  const { data, error } = res;
  if (error) throw new Error(error.message);
  const out = new Map<string, StaffPayBuildRecord>();
  for (const r of (data ?? []) as {
    profile_id: string;
    period_month: string;
    rate: number | string | null;
    entries: unknown;
    piece_items?: unknown;
    hours_total: number | string | null;
    adjustment: number | string | null;
    adjustment_note: string | null;
    notes: string | null;
    total: number | string | null;
    status: BuildStatus;
    updated_at: string | null;
    payment_sent_at?: string | null;
    payment_ref?: string | null;
  }[]) {
    out.set(staffPayBuildKey(r.profile_id, r.period_month), {
      profileId: r.profile_id,
      periodMonth: r.period_month,
      rate: Number(r.rate) || 0,
      entries: parseEntries(r.entries),
      hoursTotal: Number(r.hours_total) || 0,
      pieces: parsePieces(r.piece_items),
      adjustment: Number(r.adjustment) || 0,
      adjustmentNote: r.adjustment_note,
      notes: r.notes,
      total: Number(r.total) || 0,
      status: r.status,
      updatedAt: r.updated_at,
      paymentSentAt: r.payment_sent_at ?? null,
      paymentRef: r.payment_ref ?? null,
    });
  }
  return out;
}

// Mark (or clear) an approved timesheet as actually PAID, with the Melio payment
// number as the reference — the hourly twin of setPayoutPaymentSent. Only the
// two payment columns change; saveStaffPayBuild's upsert never touches them, so
// a mark survives re-saves. Needs migration 9962_paystub_email.sql.
export async function setStaffPayPaymentSent(
  profileId: string,
  periodMonth: string,
  sent: { sentAt: string; ref: string | null } | null,
): Promise<void> {
  const { data, error } = await supabase
    .from("staff_pay_builds")
    .update({ payment_sent_at: sent?.sentAt ?? null, payment_ref: sent?.ref ?? null })
    .eq("profile_id", profileId)
    .eq("period_month", periodMonth)
    .select("profile_id");
  if (error)
    throw new Error(
      `${error.message} — if this mentions payment_sent_at, apply migration 9962_paystub_email.sql`,
    );
  if (!data || data.length === 0)
    throw new Error("No saved timesheet for this person and month — save/approve it first.");
}

export async function saveStaffPayBuild(
  createdBy: string,
  rec: {
    profileId: string;
    periodMonth: string;
    rate: number;
    entries: HourlyEntry[];
    pieces?: PieceEntry[];
    adjustment: number;
    adjustmentNote: string | null;
    notes: string | null;
    status: BuildStatus;
  },
): Promise<void> {
  const entries = normalizeEntries(rec.entries);
  const pieces = normalizePieces(rec.pieces ?? []);
  const row: Record<string, unknown> = {
    profile_id: rec.profileId,
    period_month: rec.periodMonth,
    rate: rec.rate,
    entries,
    hours_total: hoursTotal(entries),
    piece_items: pieces,
    pieces_total: piecesTotal(pieces),
    adjustment: rec.adjustment,
    adjustment_note: rec.adjustmentNote,
    notes: rec.notes,
    total: hourlyTotal(entries, rec.rate, rec.adjustment, pieces),
    status: rec.status,
    created_by: createdBy || null,
  };
  let { error } = await supabase
    .from("staff_pay_builds")
    .upsert(row, { onConflict: "profile_id,period_month" });
  if (error && pieces.length === 0) {
    // Pre-9964 database: retry without the columns so ordinary timesheets save.
    delete row.piece_items;
    delete row.pieces_total;
    ({ error } = await supabase
      .from("staff_pay_builds")
      .upsert(row, { onConflict: "profile_id,period_month" }));
  } else if (error && pieces.length > 0) {
    throw new Error(
      `${error.message} — if this mentions piece_items, apply migration 9964_pay_piece_work.sql`,
    );
  }
  if (error) throw new Error(error.message);
}

export async function deleteStaffPayBuild(profileId: string, periodMonth: string): Promise<void> {
  const { error } = await supabase
    .from("staff_pay_builds")
    .delete()
    .eq("profile_id", profileId)
    .eq("period_month", periodMonth);
  if (error) throw new Error(error.message);
}

// --- Paystub history archive ---
export interface PaystubListItem {
  id: string;
  kind: "mentor" | "hourly";
  staffName: string;
  coachId: number | null;
  profileId: string | null; // hourly stubs (9962)
  periodMonth: string;
  status: BuildStatus;
  total: number;
  createdAt: string | null;
  hasPdf: boolean; // a PDF was archived with it (emailed stubs, 9962)
}

// Archive a printed (or emailed) stub — the exact document, so History reviews
// what was actually sent, not a re-derivation from data that may have changed
// since. Emailed stubs also store the exact PDF that was attached. Returns the
// new row's id (the send endpoint takes it).
export async function savePaystub(
  createdBy: string,
  rec: {
    kind: "mentor" | "hourly";
    staffName: string;
    coachId?: number | null;
    profileId?: string | null;
    periodMonth: string;
    status: BuildStatus;
    total: number;
    html: string;
    pdfBase64?: string | null;
  },
): Promise<string> {
  const row: Record<string, unknown> = {
    kind: rec.kind,
    staff_name: rec.staffName,
    coach_id: rec.coachId ?? null,
    period_month: rec.periodMonth,
    status: rec.status,
    total: rec.total,
    html: rec.html,
    created_by: createdBy || null,
    profile_id: rec.profileId ?? null,
    pdf_base64: rec.pdfBase64 ?? null,
  };
  let { data, error } = await supabase.from("paystubs").insert(row).select("id").single();
  if (error && !rec.pdfBase64 && /profile_id|pdf_base64/.test(error.message)) {
    // Pre-9962 database and nothing new to store: archive as before.
    delete row.profile_id;
    delete row.pdf_base64;
    ({ data, error } = await supabase.from("paystubs").insert(row).select("id").single());
  }
  if (error)
    throw new Error(
      /profile_id|pdf_base64/.test(error.message)
        ? `${error.message} — apply migration 9962_paystub_email.sql`
        : error.message,
    );
  return String((data as { id?: unknown } | null)?.id ?? "");
}

// The listing intentionally omits the (large) html + pdf columns.
export async function fetchPaystubs(): Promise<PaystubListItem[]> {
  const cols = "id,kind,staff_name,coach_id,period_month,status,total,created_at";
  let res: LooseSelect = await supabase
    .from("paystubs")
    .select(`${cols},profile_id,has_pdf`)
    .order("created_at", { ascending: false })
    .limit(500);
  if (res.error)
    res = await supabase
      .from("paystubs")
      .select(cols)
      .order("created_at", { ascending: false })
      .limit(500);
  const { data, error } = res;
  if (error) throw new Error(error.message);
  return (
    (data ?? []) as {
      id: string;
      kind: "mentor" | "hourly";
      staff_name: string;
      coach_id: number | null;
      profile_id?: string | null;
      period_month: string;
      status: BuildStatus;
      total: number | string | null;
      created_at: string | null;
      has_pdf?: boolean | null;
    }[]
  ).map((r) => ({
    id: r.id,
    kind: r.kind,
    staffName: r.staff_name,
    coachId: r.coach_id,
    profileId: r.profile_id ?? null,
    periodMonth: r.period_month,
    status: r.status,
    total: Number(r.total) || 0,
    createdAt: r.created_at,
    hasPdf: !!r.has_pdf,
  }));
}

export async function fetchPaystubHtml(id: string): Promise<string> {
  const { data, error } = await supabase.from("paystubs").select("html").eq("id", id).single();
  if (error) throw new Error(error.message);
  return String((data as { html?: unknown } | null)?.html ?? "");
}

// The archived PDF (base64) of an emailed stub, or "" when none was stored.
export async function fetchPaystubPdf(id: string): Promise<string> {
  const { data, error } = await supabase
    .from("paystubs")
    .select("pdf_base64")
    .eq("id", id)
    .single();
  if (error) throw new Error(error.message);
  return String((data as { pdf_base64?: unknown } | null)?.pdf_base64 ?? "");
}

// --- Pay stub email log (paystub_emails, 9962) ---
// Written only by the server (/api/send-paystub); staff read it to see what was
// emailed, when, and to which address.
export interface PaystubEmailRecord {
  id: string;
  paystubId: string | null;
  kind: "mentor" | "hourly";
  coachId: number | null;
  profileId: string | null;
  staffName: string;
  periodMonth: string;
  toEmail: string;
  status: "sent" | "failed";
  error: string | null;
  sentByEmail: string | null;
  createdAt: string;
}

// Newest first. Empty (never throws) when the table doesn't exist yet, so the
// pay screens keep working before 9962 is applied.
export async function fetchPaystubEmailLog(): Promise<PaystubEmailRecord[]> {
  const { data, error } = await supabase
    .from("paystub_emails")
    .select(
      "id,paystub_id,kind,coach_id,profile_id,staff_name,period_month,to_email,status,error,sent_by_email,created_at",
    )
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    paystubId: (r.paystub_id as string | null) ?? null,
    kind: r.kind === "hourly" ? "hourly" : "mentor",
    coachId: r.coach_id != null ? Number(r.coach_id) : null,
    profileId: (r.profile_id as string | null) ?? null,
    staffName: String(r.staff_name ?? ""),
    periodMonth: String(r.period_month ?? ""),
    toEmail: String(r.to_email ?? ""),
    status: r.status === "failed" ? "failed" : "sent",
    error: (r.error as string | null) ?? null,
    sentByEmail: (r.sent_by_email as string | null) ?? null,
    createdAt: String(r.created_at ?? ""),
  }));
}

// The latest SENT email for one person + period (log is newest-first).
export function lastSentPaystubEmail(
  log: PaystubEmailRecord[],
  who: { kind: "mentor"; coachId: number } | { kind: "hourly"; profileId: string },
  periodMonth: string,
): PaystubEmailRecord | null {
  return (
    log.find(
      (r) =>
        r.status === "sent" &&
        r.kind === who.kind &&
        r.periodMonth === periodMonth &&
        (who.kind === "mentor" ? r.coachId === who.coachId : r.profileId === who.profileId),
    ) ?? null
  );
}

export async function deletePaystub(id: string): Promise<void> {
  const { error } = await supabase.from("paystubs").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
