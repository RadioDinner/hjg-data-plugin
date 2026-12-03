// Standalone verification. Builds synthetic CA-shaped data and asserts the
// metrics/funnel logic reproduces SPEC.md s4, handles edge cases (exclusions,
// uncategorized types, status filtering, month-boundary/timezone), computes the
// funnel correctly, and that the budget circuit breaker blocks at the cap.
//
// Run: npx tsx scripts/verify-metrics.ts

import { computeMonthlyMetrics } from "../lib/metrics.js";
import { computeFunnelReport } from "../lib/funnel.js";
import { BudgetTracker, BudgetExhaustedError } from "../lib/budget.js";
import { resolveDiscoveryOutcome } from "../lib/conversion.js";
import { engagementTier, categorizeAppointmentName } from "../lib/config.js";
import { toAppointmentRow, MIRROR_STATUS_GONE } from "../lib/sync.js";
import { shiftMonths, derivePeriodB, delta, ASOF_PRESETS, asOfDate } from "../lib/compare.js";
import { groupSlotKeys, oneOnOneMenteesByCoach, type CapacityAppt } from "../lib/capacity.js";
import {
  computeStageDates,
  highestTier,
  type EngagementStageInput,
  type MeetingStageInput,
} from "../lib/journey.js";
import {
  computeMeetingsToFreedom,
  applyFreedomStatus,
  freedomDistribution,
  type FreedomMenteeInput,
} from "../lib/freedom.js";
import {
  computePipelineLegs,
  isJyfCourseName,
  type PipelineLegInputs,
} from "../lib/pipelineLegs.js";
import type { EffectiveMentee } from "../lib/menteeView.js";
import {
  computeJyfVsMentoring,
  computeJyfVsMentoringAsOf,
  engagementStateAsOf,
  jyfVsMentoringRoster,
  jyfGroupMembers,
  diffMembers,
  JYF_COHORT_LABELS,
  type CohortEngagementInput,
  type CohortEngagementAsOfInput,
  parseJyfCohortOverrides,
  serializeJyfCohortOverrides,
  resolveJyfCohort,
  autoJyfCohort,
  setJyfOverride,
  countJyfOverrides,
  jyfEngagementNames,
  JYF_ASSIGNMENT_LABELS,
  type JyfCohortOverrides,
} from "../lib/cohort.js";
import {
  monthsAgoYmd,
  inStartWindow,
  summarizeCohort,
  startWindowLabel,
  type CohortJourneyInput,
} from "../lib/cohortCompare.js";
import { deriveMenteeCaRecords, toMenteeCaUpsertRow } from "../lib/menteeJourney.js";
import {
  toEffectiveMentee,
  aggregateLegDurations,
  reachedStage,
  type MenteeRowLike,
} from "../lib/menteeView.js";
import { computeFunnel } from "../lib/menteeFunnel.js";
import {
  parseCsv,
  parseNotionCsv,
  stripNotionLink,
  normalizeName,
  reconcileCoach,
  parseNotionDate,
  planNotionUpsert,
  planClientIdClaims,
  type NotionImportRow,
} from "../lib/notionCsv.js";
import {
  gradientColors,
  resolveStageColors,
  parseStageColorConfig,
  stageColorsFromRaw,
  hexToRgb,
  STAGE_COUNT,
  DEFAULT_STAGE_COLORS,
} from "../lib/stageColors.js";
import {
  computePayReport,
  computePayTimeline,
  distinctServiceMonths,
  payoutMonths,
  elapsedFraction,
  splitForTenureMonth,
  tenureMonthsBetween,
  parseRampSpec,
  formatRampSpec,
  type PayInvoiceInput,
  type PayEngagementInput,
} from "../lib/pay.js";
import {
  summarizeBuild,
  effectiveLinePayout,
  effectiveLineTotal,
  payoutAfterExclusions,
  payLineSourceKey,
  payLineItemKey,
  lineItemsSplittable,
  sourceIncludedBilled,
  excludedInvoiceSet,
  includedLineItemSet,
  sourceIsClassified,
  sourceAutoBasis,
  lineItemCounts,
  isDefaultLineState,
  DEFAULT_LINE_STATE,
  payoutDetailCsvRows,
  PAYOUT_DETAIL_CSV_COLUMNS,
  extraPayCsvRows,
  standingHourlyRate,
  type BuildLineInput,
  type BuildLineState,
} from "../lib/payBuild.js";
import * as hourlyLines from "../lib/hourlyLines.js";
import {
  computeMenteeMargin,
  computeTierMargins,
  computeMentorPayCost,
  projectScheduledInvoices,
  invoiceTier,
  invoiceStatus,
  addMonths,
  clampShare,
  DEFAULT_MENTOR_SHARE,
  type MarginInvoiceInput,
  type MarginMeetingInput,
  type MarginEngagementInput,
  type TierMemberInput,
} from "../lib/margins.js";
import { buildPayStubModel, payStubHtml } from "../lib/payStub.js";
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
} from "../lib/hourlyPay.js";
import {
  normalizePieces,
  pieceAmount,
  piecesTotal,
  piecesQty,
  parsePieces,
} from "../lib/pieceWork.js";
import {
  parsePayGroupsConfig,
  serializePayGroupsConfig,
  payEligibleForGroup,
  lineItemEligibleForGroup,
  groupHasTemplates,
  normalizeTemplateName,
  DEFAULT_PAY_GROUPS_CONFIG,
  MENTORS_GROUP_ID,
} from "../lib/payGroups.js";
import {
  parseTrendWindow,
  serializeTrendWindow,
  trendWindowLabel,
  rollingConversionTrend,
  DEFAULT_TREND_WINDOW,
  type TrendCall,
} from "../lib/conversionTrend.js";
import { prevYm, defaultServiceMonth, monthPayProgress } from "../lib/paySchedule.js";
import {
  APP_TAB_KEYS,
  resolveAllowedTabs,
  normalizeRole,
  DEFAULT_ROLE_TABS,
} from "../lib/permissions.js";
import {
  parseTransitionOptions,
  serializeTransitionOptions,
  DEFAULT_TRANSITION_OPTIONS,
} from "../lib/transitionOptions.js";
import {
  isValidEmail,
  normalizeEmail,
  resolveMentorPayEmail,
  resolveHourlyPayEmail,
  totalsMatch,
  sentRecently,
  RESEND_GUARD_MS,
  paystubPdfFilename,
  paystubEmailContent,
  periodLabel,
  firstNameOf,
} from "../lib/paystubEmail.js";
import { mentorStubPdfDoc, hourlyStubPdfDoc, pdfUsd } from "../lib/payStubPdf.js";
import pdfmake from "pdfmake";
import { fileURLToPath } from "node:url";
import {
  PAYOUT_BUILD_COLUMN_MIGRATIONS,
  missingColumnFromError,
  saveFallback,
  saveWithFallback,
} from "../lib/schemaFallback.js";
import type { CAAppointment, CAClient, CAOfferingSubmission } from "../lib/types.js";

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (cond) {
    console.log(`  ok  ${msg}`);
  } else {
    failures++;
    console.error(`FAIL  ${msg}`);
  }
}
function eq(actual: unknown, expected: unknown, msg: string) {
  assert(actual === expected, `${msg} (got ${actual}, want ${expected})`);
}
const round2 = (n: number) => Math.round(n * 100) / 100;

// --- synthetic data builders ---
let apptId = 1;
const clients = new Map<number, CAClient>();
function ensureClient(id: number, name: string) {
  if (!clients.has(id)) clients.set(id, { ID: id, name });
}
function mentoring(month1: number, clientId: number, coachId: number, day = 15): CAAppointment {
  ensureClient(clientId, `Mentee ${clientId}`);
  return {
    ID: apptId++,
    CoachID: coachId,
    ClientID: clientId,
    name: "* SINGLE MEN ZOOM 60 Minute Weekly Mentoring Call",
    startDate: `2026-${String(month1).padStart(2, "0")}-${String(day).padStart(2, "0")} 10:00:00`,
    status: "A",
  };
}
function discovery(month1: number, clientId: number, kind: "phone" | "zoom"): CAAppointment {
  ensureClient(clientId, `Prospect ${clientId}`);
  return {
    ID: apptId++,
    CoachID: 1,
    ClientID: clientId,
    name:
      kind === "phone"
        ? "Discovery Call Appointment (Phone Call)"
        : "Discovery Call Appointment (Zoom)",
    startDate: `2026-${String(month1).padStart(2, "0")}-10 09:00:00`,
    status: "A",
  };
}

// SPEC.md s4 targets
const TARGETS = [
  { month1: 1, mentees: 24, meetings: 77, dPhone: 1, dZoom: 2 },
  { month1: 2, mentees: 27, meetings: 74, dPhone: 5, dZoom: 2 },
  { month1: 3, mentees: 29, meetings: 79, dPhone: 1, dZoom: 3 },
  { month1: 4, mentees: 32, meetings: 99, dPhone: 1, dZoom: 3 },
];

const appts: CAAppointment[] = [];
for (const t of TARGETS) {
  const base = t.month1 * 1000;
  // one mentoring appt per unique mentee
  for (let i = 0; i < t.mentees; i++) appts.push(mentoring(t.month1, base + i, (i % 4) + 1));
  // remaining meetings pile onto the first mentee (keeps unique count == mentees)
  for (let i = 0; i < t.meetings - t.mentees; i++) appts.push(mentoring(t.month1, base, 1));
  // discovery calls on distinct prospect clients
  for (let i = 0; i < t.dPhone; i++) appts.push(discovery(t.month1, base + 500 + i, "phone"));
  for (let i = 0; i < t.dZoom; i++) appts.push(discovery(t.month1, base + 600 + i, "zoom"));
}

console.log("[1] SPEC s4 known-good values");
const metrics = computeMonthlyMetrics(appts, clients, { year: 2026, endMonth: 4 });
for (const t of TARGETS) {
  const m = t.month1 - 1;
  eq(metrics.activeMentees[m], t.mentees, `${metrics.shortMonths[m]} activeMentees`);
  eq(metrics.menteeMeetings[m], t.meetings, `${metrics.shortMonths[m]} menteeMeetings`);
  eq(metrics.discoveryPhone[m], t.dPhone, `${metrics.shortMonths[m]} discoveryPhone`);
  eq(metrics.discoveryZoom[m], t.dZoom, `${metrics.shortMonths[m]} discoveryZoom`);
}
eq(metrics.discoveryPhone.length, 12, "arrays are length 12");
eq(metrics.menteeMeetings[4], 0, "May (beyond endMonth) is zero-filled");

console.log("[2] edge cases (exclusions, uncategorized, status, month boundary)");
const edgeClients = new Map<number, CAClient>();
edgeClients.set(1, { ID: 1, name: "Real Mentee" });
edgeClients.set(2, { ID: 2, name: "Gain Momentum Group 1" }); // excluded client
const edge: CAAppointment[] = [
  {
    ID: 1,
    CoachID: 1,
    ClientID: 1,
    name: "Weekly Mentoring Call",
    startDate: "2026-01-15 10:00:00",
    status: "A",
  },
  {
    ID: 2,
    CoachID: 1,
    ClientID: 1,
    name: "Mentor Training Extra Teaching, Q & A, and Checkup",
    startDate: "2026-01-15 11:00:00",
    status: "A",
  }, // excluded type
  {
    ID: 3,
    CoachID: 1,
    ClientID: 1,
    name: "Totally Unknown Session",
    startDate: "2026-01-15 12:00:00",
    status: "A",
  }, // other
  {
    ID: 4,
    CoachID: 1,
    ClientID: 2,
    name: "Weekly Mentoring Call",
    startDate: "2026-01-16 10:00:00",
    status: "A",
  }, // excluded client
  {
    ID: 5,
    CoachID: 1,
    ClientID: 1,
    name: "Weekly Mentoring Call",
    startDate: "2026-01-15 10:00:00",
    status: "C",
  }, // canceled
  {
    ID: 6,
    CoachID: 1,
    ClientID: 1,
    name: "Weekly Mentoring Call",
    startDate: "2026-01-31 23:30:00",
    status: "A",
  }, // near-midnight, stays in Jan
];
const em = computeMonthlyMetrics(edge, edgeClients, { year: 2026, endMonth: 12 });
eq(em.menteeMeetings[0], 2, "Jan counts only the 2 valid mentoring appts (IDs 1 & 6)");
eq(em.activeMentees[0], 1, "excluded client not counted as a mentee");
assert(
  em.meta.uncategorizedAppointmentNames.includes("Totally Unknown Session"),
  "uncategorized type recorded",
);
assert(em.meta.excludedClients.includes("Gain Momentum Group 1"), "excluded client recorded");
eq(em.menteeMeetings[1], 0, "near-midnight Jan 31 appt did NOT leak into February");

console.log("[3] funnel + sales");
const fClients = new Map<number, CAClient>();
[10, 11, 12, 20].forEach((id) => fClients.set(id, { ID: id, name: `Client ${id}` }));
const fAppts: CAAppointment[] = [
  discovery(2, 10, "phone"), // lead 10
  discovery(2, 11, "zoom"), // lead 11
  discovery(2, 12, "phone"), // lead 12 (never converts)
  mentoring(3, 10, 1), // 10 converts
  mentoring(3, 11, 2), // 11 converts
  mentoring(3, 20, 3), // 20 is a mentee but was not a lead this period
];
fAppts.forEach((a) => fClients.set(a.ClientID, fClients.get(a.ClientID)!));
const submissions: CAOfferingSubmission[] = [
  {
    ID: 1,
    OfferingID: 100,
    ClientID: 10,
    offeringName: "12-Week Mentoring",
    amountPaid: 1200,
    dateAdded: "2026-03-02 09:00:00",
  },
  {
    ID: 2,
    OfferingID: 100,
    ClientID: 11,
    offeringName: "12-Week Mentoring",
    amountPaid: 1200,
    dateAdded: "2026-03-05 09:00:00",
  },
  {
    ID: 3,
    OfferingID: 200,
    ClientID: 20,
    offeringName: "Intro Package",
    amountPaid: 300,
    dateAdded: "2026-04-01 09:00:00",
  },
];
const report = computeFunnelReport(fAppts, fClients, submissions, { year: 2026, endMonth: 12 });
const stage = (k: string) => report.funnel.find((s) => s.key === k)!;
eq(stage("leads").count, 3, "funnel leads = 3 discovery clients");
eq(stage("converted").count, 2, "funnel converted = 2 leads who became mentees");
eq(stage("active").count, 3, "funnel active = 3 unique mentees");
eq(stage("graduated").count, null, "graduated is null until a rule is defined");
eq(report.conversionRates.leadsToConverted, 0.67, "conversion rate leads->converted");
eq(report.sales.totalUnits, 3, "sales total units");
eq(report.sales.totalRevenue, 2700, "sales total revenue");
eq(report.sales.byOffering[0].offeringName, "12-Week Mentoring", "top offering by revenue");
eq(report.sales.revenueByMonth[2], 2400, "March revenue");

console.log("[4] budget circuit breaker (BudgetTracker)");
{
  const tracker = new BudgetTracker(2, 0); // cap 2, nothing used yet today
  tracker.spend();
  tracker.spend();
  eq(tracker.callsMade, 2, "two calls counted");
  let blocked = false;
  try {
    tracker.spend();
  } catch (e) {
    blocked = e instanceof BudgetExhaustedError;
  }
  assert(blocked, "third call blocked at cap (BudgetExhaustedError)");

  // A new run must account for calls already made today by earlier runs.
  const carried = new BudgetTracker(5, 4); // cap 5, 4 already used today
  carried.spend();
  let blockedCarried = false;
  try {
    carried.spend();
  } catch (e) {
    blockedCarried = e instanceof BudgetExhaustedError;
  }
  assert(blockedCarried, "tracker blocks once today's prior usage + this run hit the cap");
}

console.log("[5] discovery conversion resolver");
{
  const call = "2026-03-01";
  const r = (over: Partial<Parameters<typeof resolveDiscoveryOutcome>[0]>) =>
    resolveDiscoveryOutcome({
      callDate: call,
      manual: null,
      conversionPurchaseDates: [],
      today: "2026-03-15",
      windowDays: 30,
      ...over,
    });

  eq(
    r({ conversionPurchaseDates: ["2026-03-10"] }).outcome,
    "converted",
    "purchase on/after the call -> converted",
  );
  eq(
    r({ conversionPurchaseDates: ["2026-03-01"], today: "2026-03-02" }).outcome,
    "converted",
    "same-day purchase counts (inclusive)",
  );
  eq(
    r({ conversionPurchaseDates: ["2026-02-20"] }).outcome,
    "pending",
    "purchase BEFORE the call is ignored",
  );
  eq(r({ today: "2026-03-31" }).outcome, "pending", "day 30, no purchase -> pending (boundary)");
  eq(
    r({ today: "2026-04-01" }).outcome,
    "not_converted",
    "day 31, no purchase -> not_converted (boundary)",
  );
  eq(r({ callDate: null }).outcome, "pending", "missing call date -> pending");
  eq(
    r({ conversionPurchaseDates: ["2026-03-10"] }).source,
    "auto",
    "purchase-derived outcome flagged auto",
  );

  const overridden = r({ manual: "no_show", conversionPurchaseDates: ["2026-03-10"] });
  eq(overridden.outcome, "no_show", "manual override wins over a purchase");
  eq(overridden.source, "manual", "override flagged as manual");
}

console.log("[6] engagement → pipeline tier");
{
  const t = (name: string) => engagementTier(name);
  eq(
    t("MN Subscription | (0x Month) JumpStart Your Freedom Supervised Progress"),
    "jumpstart",
    "modern JumpStart (0x)",
  );
  eq(t("MN Subscription | (4x Month) Zoom Meetings"), "4x", "modern 4x");
  eq(t("MN Subscription | (2x Month) Zoom Meetings"), "2x", "modern 2x");
  eq(t("MN Subscription | (1x Month) Zoom Meetings"), "1x", "modern 1x");
  eq(t("MN Subscription | After Graduation Care"), "graduated", "after-graduation care");
  eq(
    t("MT Engagement | Mentor Training Program"),
    "mentor_training",
    "mentor training excluded from pipeline",
  );
  // Legacy names carry a "60 minute weekly Zoom call" description regardless of
  // cadence — the explicit frequency must win over the word "weekly".
  eq(
    t("ONE appointment per Month Mentoring Subscription -- 60 minute weekly Zoom call"),
    "1x",
    "legacy ONE/month is 1x, not 4x",
  );
  eq(
    t("TWO appointments per Month Mentoring Subscription -- 60 minute weekly Zoom call"),
    "2x",
    "legacy TWO/month is 2x",
  );
  eq(
    t("WEEKLY appointments Monthly Mentoring Subscription -- 60 minute weekly Zoom call"),
    "4x",
    "legacy WEEKLY appointments is 4x",
  );
  eq(
    t("60 Minute WEEKLY Mentoring Sessions - Pay in Advance Every 4 Appointments"),
    "4x",
    "legacy every-4-appointments is 4x",
  );
  eq(
    t("60 Minute BIWEEKLY Coaching Sessions - Pay in Advance Every 2 Appointments"),
    "2x",
    "legacy biweekly/every-2 is 2x",
  );
  eq(t("Gain Momentum Group"), "group", "gain momentum group");
  eq(t(""), "other", "empty name");
}

console.log("[7] appointment categorization (group sessions vs 1-on-1)");
{
  const c = (name: string) => categorizeAppointmentName(name);
  // Group formats get their own category so capacity can drop them.
  eq(c("In Depth Mentoring Session"), "group", "In Depth is a group session");
  eq(c("Tracking Together"), "group", "Tracking Together is a group session");
  // True 1-on-1 mentoring stays "mentoring".
  eq(c("Weekly Mentoring Call"), "mentoring", "1-on-1 mentoring call stays mentoring");
  eq(c("Single Men Mentoring"), "mentoring", "single men stays mentoring");
  // Discovery + exclusions are unaffected by the new group precedence.
  eq(c("Discovery Call Appointment (Phone Call)"), "discoveryPhone", "discovery phone unaffected");
  eq(c("Mentor Training Extra Teaching"), "excluded", "excluded type unaffected");
  // Session 018: Mentor-Training practice discovery calls must NOT count as
  // prospect discovery calls, and the newer "(Phone)" type name is phone, not zoom.
  eq(c("MT Discovery Call Appointment (Zoom)"), "excluded", "MT practice discovery call excluded");
  eq(c("mt discovery call appointment (zoom)"), "excluded", "MT exclusion is case-insensitive");
  eq(c("Discovery Call Appointment (Phone)"), "discoveryPhone", "new (Phone) type name is phone");
  eq(c("Discovery Call Appointment (Zoom)"), "discoveryZoom", "(Zoom) type name is zoom");
  eq(c("Discovery Call Appointment"), "discoveryZoom", "legacy generic discovery defaults to zoom");
}

console.log(
  "[8] staff payment engine — Clayton split (invoice-date proration, two-month roll, per-mentor ramp)",
);
{
  // Default ramp: month 1 = 35%, month 2 = 50%, month 3+ = 60% (by MENTOR tenure).
  eq(splitForTenureMonth(1), 0.35, "tenure month 1 -> 35%");
  eq(splitForTenureMonth(2), 0.5, "tenure month 2 -> 50%");
  eq(splitForTenureMonth(3), 0.6, "tenure month 3 -> 60%");
  eq(splitForTenureMonth(12), 0.6, "established mentor -> 60%");
  eq(tenureMonthsBetween("2026-01", "2026-03"), 3, "Jan start -> March is tenure month 3");
  // Per-mentor ramp override (a fast-tracked mentor at 50/60/60).
  eq(splitForTenureMonth(1, [0.5, 0.6, 0.6]), 0.5, "custom ramp month 1 -> 50%");
  eq(splitForTenureMonth(2, [0.5, 0.6, 0.6]), 0.6, "custom ramp month 2 -> 60%");
  eq(splitForTenureMonth(9, [0.5, 0.6, 0.6]), 0.6, "custom ramp holds at final -> 60%");
  eq(splitForTenureMonth(0, [0.5, 0.6, 0.6]), 0.5, "pre-tenure uses the first ramp value");
  // Ramp spec parse/format: "50/60/60" and "0.5,0.6,0.6" both mean 50/60/60.
  eq(
    JSON.stringify(parseRampSpec("50/60/60")),
    JSON.stringify([0.5, 0.6, 0.6]),
    "parse '50/60/60'",
  );
  eq(
    JSON.stringify(parseRampSpec("0.5,0.6,0.6")),
    JSON.stringify([0.5, 0.6, 0.6]),
    "parse '0.5,0.6,0.6'",
  );
  eq(parseRampSpec(""), null, "blank ramp -> null (falls back to default)");
  eq(parseRampSpec("  "), null, "whitespace ramp -> null");
  eq(formatRampSpec([0.5, 0.6, 0.6]), "50/60/60", "format [0.5,0.6,0.6] -> '50/60/60'");
  // Proration denominator = the REAL length of the invoice's month (2026-07-25;
  // matches the legacy sheet's 1 - DAY(start)/DAY(EOMONTH(start,0))).
  eq(elapsedFraction(12, "2026-04"), 0.4, "day 12 of a 30-day month -> 12/30 elapsed");
  eq(elapsedFraction(12, "2026-03"), 12 / 31, "day 12 of a 31-day month -> 12/31 elapsed");
  eq(elapsedFraction(19, "2026-05"), 19 / 31, "day 19 of May -> 19/31 elapsed");
  eq(elapsedFraction(28, "2026-02"), 1, "day 28 of a 28-day February -> fully elapsed");
  eq(elapsedFraction(29, "2024-02"), 29 / 29, "leap February has 29 days -> day 29 fully elapsed");
  eq(elapsedFraction(30, "2026-06"), 1, "last day of a 30-day month -> fully elapsed");
  eq(elapsedFraction(31, "2026-05"), 1, "last day of a 31-day month -> fully elapsed");
  eq(elapsedFraction(31, "2026-06"), 1, "a day past the month end clamps to fully elapsed");
  eq(elapsedFraction(0, "2026-06"), 0, "day 0 -> nothing elapsed");

  const coachName = (id: number) => (id === 29074 ? "Harry Shenk" : `#${id}`);
  const clientName = (id: number) => `Mentee ${id}`;

  // ---- The canonical Alex Arnold example (Clayton's own walkthrough) ----
  // Harry started Jan 2026 (so by March he's at the established 60%). Alex pays
  // $425 on the 12th (Mar, Apr) then the 19th (May, pushed a week). Each invoice's
  // 60% is split across two calendar months by where its day falls, over the REAL
  // length of that invoice's month (Mar 31, Apr 30, May 31).
  const harry: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 29074,
      startDate: "2026-01-01",
      endDate: null,
      isCanceled: false,
      name: "MN Subscription | (4x Month)",
    },
  ];
  const alex: PayInvoiceInput[] = [
    { clientId: 1, serviceDate: "2026-03-12", billed: 425, collected: 425 },
    { clientId: 1, serviceDate: "2026-04-12", billed: 425, collected: 425 },
    { clientId: 1, serviceDate: "2026-05-19", billed: 425, collected: 425 },
  ];

  const mar = computePayReport({
    ym: "2026-03",
    invoices: alex,
    engagements: harry,
    coachName,
    clientName,
  });
  eq(mar.mentors[0].splitPct, 0.6, "Harry established -> 60%");
  eq(
    mar.mentors[0].lines[0].recognizedThis,
    260.48,
    "March: recognized this month = 425*(1-12/31) = $260.48",
  );
  eq(mar.mentors[0].lines[0].rolloverPrev, 0, "no rollover into the first month");
  eq(mar.mentors[0].payout, 156.29, "March payout = 425*(19/31)*0.6 = $156.29");

  const apr = computePayReport({
    ym: "2026-04",
    invoices: alex,
    engagements: harry,
    coachName,
    clientName,
  });
  eq(
    apr.mentors[0].lines[0].rolloverPrev,
    164.52,
    "March's elapsed slice rolls into April = 425*12/31 = $164.52",
  );
  eq(apr.mentors[0].payout, 251.71, "April payout = (425*(1-12/30) + 425*(12/31)) * 0.6 = $251.71");

  const may = computePayReport({
    ym: "2026-05",
    invoices: alex,
    engagements: harry,
    coachName,
    clientName,
  });
  eq(may.mentors[0].payout, 200.71, "May payout = (425*(1-19/31) + 425*(12/30)) * 0.6 = $200.71");

  // June has NO invoice, but May's elapsed slice still rolls forward — the mentor
  // gets the tail.
  const jun = computePayReport({
    ym: "2026-06",
    invoices: alex,
    engagements: harry,
    coachName,
    clientName,
  });
  eq(jun.mentors[0].lines[0].billed, 0, "no invoice billed in June (rollover-only line)");
  eq(jun.mentors[0].payout, 156.29, "June payout = 425*(19/31)*0.6 = $156.29 (May's tail)");

  // Conservation: each invoice's two slices add back to its full 60%; the whole
  // run pays exactly 60% of all billed.
  const tlAlex = computePayTimeline({ invoices: alex, engagements: harry, coachName, clientName });
  eq(tlAlex.totals.payout, 765, "total = 0.6 * (3 * 425) = $765 across the four payout months");
  eq(
    tlAlex.months.map((m) => m.ym).join(","),
    "2026-06,2026-05,2026-04,2026-03",
    "payout months include the June rollover tail",
  );

  // ---- Pay on BILLED: partial collection doesn't change the payout ----
  const partial = computePayReport({
    ym: "2026-04",
    invoices: [{ clientId: 1, serviceDate: "2026-04-01", billed: 425, collected: 200 }],
    engagements: harry,
    coachName,
    clientName,
  });
  // Day 1 -> elapsed 1/30 -> recognized this month = 425*(29/30); rollover next month.
  eq(partial.mentors[0].collected, 200, "collected ($200) carried for reference");
  eq(
    partial.mentors[0].lines[0].recognizedThis,
    round2(425 * (29 / 30)),
    "billed basis: recognized off $425 not $200",
  );

  // ---- Per-MENTOR ramp: a mentor's 1st month pays 35% across ALL their mentees ----
  const newMentor = computePayReport({
    ym: "2026-03",
    invoices: [
      { clientId: 10, serviceDate: "2026-03-01", billed: 425, collected: 425 },
      { clientId: 11, serviceDate: "2026-03-01", billed: 425, collected: 425 },
    ],
    engagements: [
      {
        clientId: 10,
        coachId: 60000,
        startDate: "2026-03-01",
        endDate: null,
        isCanceled: false,
        name: "(4x Month)",
      },
      {
        clientId: 11,
        coachId: 60000,
        startDate: "2026-03-01",
        endDate: null,
        isCanceled: false,
        name: "(2x Month)",
      },
    ],
    coachName: (id) => `#${id}`,
    clientName,
  });
  eq(newMentor.mentors[0].menteeCount, 2, "mentor has two mentees this month");
  eq(newMentor.mentors[0].splitPct, 0.35, "mentor's 1st month -> 35% across ALL mentees");
  // March has 31 days, so day 1 -> recognized this month = 425*(30/31) each. Each
  // line rounds before the split, then the mentor total rounds again: 143.95 x 2.
  eq(
    newMentor.mentors[0].payout,
    287.9,
    "35% across both mentees, day-1 proration in a 31-day month",
  );

  // ---- No mentoring coverage: revenue is EXCLUDED from pay (surfaced, not dropped).
  //      An invoice with no engagement covering any day of its month has tier
  //      "other" -> not a 4x/2x/1x mentoring tier -> excluded per the user's rule. ----
  const noEng = computePayReport({
    ym: "2026-04",
    invoices: [{ clientId: 1, serviceDate: "2026-04-12", billed: 425, collected: 425 }],
    engagements: [
      {
        clientId: 1,
        coachId: 29074,
        startDate: "2026-09-01",
        endDate: null,
        isCanceled: false,
        name: "(4x)",
      },
    ],
    coachName,
    clientName,
  });
  eq(noEng.mentors.length, 0, "no mentor paid when no engagement overlaps the invoice month");
  eq(noEng.unassigned.length, 0, "no-coverage revenue is not a paid line");
  eq(
    noEng.excludedBilled,
    425,
    "no-coverage (non-mentoring) revenue surfaced as excludedBilled, not dropped",
  );

  // ---- JYF / JumpStart is excluded; only 4x/2x/1x mentoring is mentor pay ----
  // Decided with the user 2026-07-09. A JumpStart-covered invoice pays nothing and
  // is surfaced in excludedBilled; a 4x-covered invoice the same month pays normally.
  const jyfExcl = computePayReport({
    ym: "2026-05",
    invoices: [
      { clientId: 1, serviceDate: "2026-05-01", billed: 175, collected: 175 }, // JumpStart -> excluded
      { clientId: 2, serviceDate: "2026-05-02", billed: 425, collected: 425 }, // 4x -> paid
    ],
    engagements: [
      {
        clientId: 1,
        coachId: 500,
        startDate: "2026-04-01",
        endDate: "2026-05-29",
        isCanceled: false,
        name: "MN Subscription | (0x Month) JumpStart Your Freedom Supervised Progress",
      },
      {
        clientId: 2,
        coachId: 500,
        startDate: "2026-03-01",
        endDate: null,
        isCanceled: false,
        name: "MN Subscription | (4x Month) Zoom Meetings",
      },
    ],
    coachName: (id) => `#${id}`,
    clientName,
    startMonthOverride: new Map([[500, "2026-01"]]),
  });
  eq(jyfExcl.excludedBilled, 175, "JumpStart/JYF invoice ($175) excluded from pay and surfaced");
  eq(jyfExcl.mentors[0]?.menteeCount, 1, "only the 4x mentee is paid (JYF mentee dropped)");
  eq(
    jyfExcl.mentors[0]?.lines.every((l) => l.tier === "4x"),
    true,
    "the only paid line is the 4x mentee",
  );

  // ---- Overlap guard (post-review 2026-07-09): a still-open 4x engagement PLUS a
  //      later-starting NON-mentoring engagement (After Graduation Care) must not
  //      hijack the tier and drop the legit 4x invoice. The gate keys off the
  //      mentoring engagement (mentoringCoverFor), so the 4x is still paid. ----
  const overlap = computePayReport({
    ym: "2026-06",
    invoices: [{ clientId: 1, serviceDate: "2026-06-15", billed: 425, collected: 425 }],
    engagements: [
      {
        clientId: 1,
        coachId: 600,
        startDate: "2026-01-01",
        endDate: null,
        isCanceled: false,
        name: "MN Subscription | (4x Month) Zoom Meetings",
      },
      {
        clientId: 1,
        coachId: 600,
        startDate: "2026-06-01",
        endDate: null,
        isCanceled: false,
        name: "After Graduation Care Tune-Up",
      }, // starts LATER, tier "graduated"
    ],
    coachName: (id) => `#${id}`,
    clientName,
    startMonthOverride: new Map([[600, "2026-01"]]),
  });
  eq(
    overlap.mentors[0]?.lines[0]?.tier,
    "4x",
    "later-starting graduation engagement does not hijack the 4x tier",
  );
  eq(
    overlap.mentors[0]?.payout,
    round2(425 * (1 - 15 / 30) * 0.6),
    "the legit 4x invoice is still paid, not excluded",
  );
  eq(overlap.excludedBilled, 0, "nothing excluded — a mentoring engagement is active");

  // Empty ramp override must not NaN-poison the payout (guarded fallback to PAY_RAMP).
  const emptyRamp = computePayReport({
    ym: "2026-06",
    invoices: [{ clientId: 1, serviceDate: "2026-06-15", billed: 425, collected: 425 }],
    engagements: [
      {
        clientId: 1,
        coachId: 601,
        startDate: null,
        endDate: null,
        isCanceled: false,
        name: "MN Subscription | (4x Month)",
      },
    ],
    coachName: (id) => `#${id}`,
    clientName,
    rampOverride: new Map([[601, []]]),
  });
  eq(
    Number.isFinite(emptyRamp.totals.payout),
    true,
    "empty ramp override falls back to PAY_RAMP (no NaN)",
  );

  // ---- Mentor-start override pins tenure (a late-synced veteran isn't "new") ----
  const lateSync: PayInvoiceInput[] = [
    { clientId: 1, serviceDate: "2026-04-01", billed: 425, collected: 425 },
  ];
  const lateEng: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 70000,
      startDate: "2026-04-01",
      endDate: null,
      isCanceled: false,
      name: "(4x)",
    },
  ];
  const noOv = computePayReport({
    ym: "2026-04",
    invoices: lateSync,
    engagements: lateEng,
    coachName: (id) => `#${id}`,
    clientName,
  });
  eq(noOv.mentors[0].splitPct, 0.35, "without override an April-start mentor looks new -> 35%");
  const ov = computePayReport({
    ym: "2026-04",
    invoices: lateSync,
    engagements: lateEng,
    coachName: (id) => `#${id}`,
    clientName,
    startMonthOverride: new Map([[70000, "2026-01"]]),
  });
  eq(ov.mentors[0].splitPct, 0.6, "override start (Jan) -> April is tenure month 4 -> 60%");

  // ---- Late-month tier change: the new tier's end-of-month invoice credits the
  //      NEW coach, not the outgoing majority-day coach (the Ty Miller bug). The
  //      JumpStart coach held most of May, but the 4x subscription dated 5/30 (the
  //      new engagement) must pay the 4x coach. ----
  const handoffEng: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 111,
      startDate: "2026-05-01",
      endDate: "2026-05-29",
      isCanceled: false,
      name: "MN Subscription | (0x Month) JumpStart",
    },
    {
      clientId: 1,
      coachId: 222,
      startDate: "2026-05-29",
      endDate: null,
      isCanceled: false,
      name: "MN Subscription | (4x Month)",
    },
  ];
  const handoffInv: PayInvoiceInput[] = [
    { clientId: 1, serviceDate: "2026-05-30", billed: 425, collected: 425 },
  ];
  const hMay = computePayReport({
    ym: "2026-05",
    invoices: handoffInv,
    engagements: handoffEng,
    coachName: (id) => `#${id}`,
    clientName,
  });
  eq(
    hMay.mentors.find((m) => m.coachId === 222)?.lines[0]?.billed ?? 0,
    425,
    "day-30 4x invoice is billed to the NEW 4x coach (222), not the outgoing JumpStart coach",
  );
  const hJun = computePayReport({
    ym: "2026-06",
    invoices: handoffInv,
    engagements: handoffEng,
    coachName: (id) => `#${id}`,
    clientName,
  });
  // May has 31 days, so a 5/30 invoice is 30/31 elapsed — that slice rolls to June
  // under the NEW 4x coach (the point of the test is the attribution, not the size).
  eq(
    round2(hJun.mentors.find((m) => m.coachId === 222)?.earned ?? 0),
    411.29,
    "day-30 rollover (30/31 of May) lands under the new 4x coach in June",
  );
  eq(
    hJun.mentors.find((m) => m.coachId === 111)?.earned ?? 0,
    0,
    "the outgoing JumpStart coach gets none of the 4x invoice",
  );

  // ---- Owner override (session 009: owner = CA primary coach, everywhere incl.
  //      pay). When primaryCoachOf returns a coach, that owner is credited instead
  //      of the engagement-coverage coach; the TIER still comes from coverage. ----
  const owned = computePayReport({
    ym: "2026-05",
    invoices: handoffInv,
    engagements: handoffEng,
    coachName: (id) => `#${id}`,
    clientName,
    primaryCoachOf: () => 999,
  });
  eq(
    owned.mentors.find((m) => m.coachId === 999)?.lines[0]?.billed ?? 0,
    425,
    "owner (primary coach 999) is credited the invoice, not the engagement coach",
  );
  eq(
    owned.mentors.find((m) => m.coachId === 222)?.billed ?? 0,
    0,
    "the engagement-coverage coach gets nothing once an owner is set",
  );
  eq(
    owned.mentors.find((m) => m.coachId === 999)?.lines[0]?.tier ?? "",
    hMay.mentors.find((m) => m.coachId === 222)?.lines[0]?.tier ?? "x",
    "tier still comes from engagement coverage, not the owner",
  );
  const ownedNull = computePayReport({
    ym: "2026-05",
    invoices: handoffInv,
    engagements: handoffEng,
    coachName: (id) => `#${id}`,
    clientName,
    primaryCoachOf: () => null,
  });
  eq(
    ownedNull.mentors.find((m) => m.coachId === 222)?.lines[0]?.billed ?? 0,
    425,
    "null owner falls back to the engagement-coverage coach (222)",
  );

  // ---- Per-mentor ramp override credits the mentor's custom rate ----
  // A fast-tracked mentor (ramp 50/60/60) starting March: April is tenure month 2,
  // which pays 60% under 50/60/60 (vs 50% under the default 35/50/60).
  const rampInv: PayInvoiceInput[] = [
    { clientId: 1, serviceDate: "2026-04-01", billed: 425, collected: 425 },
  ];
  const rampEng: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 800,
      startDate: "2026-03-01",
      endDate: null,
      isCanceled: false,
      name: "MN Subscription | (4x Month)",
    },
  ];
  const rampBase = {
    ym: "2026-04",
    invoices: rampInv,
    engagements: rampEng,
    coachName: (id: number) => `#${id}`,
    clientName,
    startMonthOverride: new Map([[800, "2026-03"]]),
  };
  eq(
    computePayReport(rampBase).mentors[0].splitPct,
    0.5,
    "default ramp: April (tenure month 2) -> 50%",
  );
  eq(
    computePayReport({ ...rampBase, rampOverride: new Map([[800, [0.5, 0.6, 0.6]]]) }).mentors[0]
      .splitPct,
    0.6,
    "fast-track ramp 50/60/60: April (tenure month 2) -> 60%",
  );

  // ---- Caleb Otto, June 2026 (real-data replica, decided with the user 2026-07-09).
  //      Three 4x mentees each billed $425 on the 15th of May & June. Under REAL
  //      month lengths (2026-07-25) the June slice is 15/30 but the rolled-in May
  //      slice is 15/31, so June nets $418.15 per mentee rather than a flat $425;
  //      Caleb's fast-track ramp (50/60/60 from March) resolves to 60% -> $250.89
  //      each -> $752.67. Conservation still holds per INVOICE (each invoice's two
  //      slices add back to $425), which the reconciliation invariant below checks. ----
  const CALEB = 40711;
  const calebEng: PayEngagementInput[] = [1, 2, 3].map((c) => ({
    clientId: c,
    coachId: CALEB,
    startDate: "2026-03-31",
    endDate: null,
    isCanceled: false,
    name: "MN Subscription | (4x Month) Zoom Meetings",
  }));
  const calebInv: PayInvoiceInput[] = [1, 2, 3].flatMap((c) => [
    { clientId: c, serviceDate: "2026-05-15", billed: 425, collected: 425 },
    { clientId: c, serviceDate: "2026-06-15", billed: 425, collected: 425 },
  ]);
  const calebArgs = {
    invoices: calebInv,
    engagements: calebEng,
    coachName: (id: number) => (id === CALEB ? "Caleb Otto" : `#${id}`),
    clientName,
    startMonthOverride: new Map([[CALEB, "2026-03"]]),
    rampOverride: new Map([[CALEB, [0.5, 0.6, 0.6]]]),
    primaryCoachOf: () => CALEB, // owner = Caleb for all three mentees
  };
  const calebJun = computePayReport({ ym: "2026-06", ...calebArgs });
  eq(calebJun.mentors[0].coachId, CALEB, "Caleb is the credited mentor");
  eq(
    calebJun.mentors[0].splitPct,
    0.6,
    "Caleb's ramp resolves to 60% in June (tenure month 4 of 50/60/60)",
  );
  eq(calebJun.mentors[0].menteeCount, 3, "three paying 4x mentees in June");
  eq(
    calebJun.mentors[0].payout,
    752.67,
    "Caleb June payout = 3 x $250.89 = $752.67 (15/30 this month + 15/31 rolled in)",
  );

  // Reconciliation invariant: running total (through June) + remaining tail = the
  // full 4x value billed through June. All 6 4x invoices are billed by June; the
  // ramp is 60% across May+ so the total 4x value = 6 * 425 * 0.6 = $1530.
  const calebTl = computePayTimeline({ ...calebArgs, months: ["2026-05", "2026-06", "2026-07"] });
  const junYm = "2026-06";
  const rows = calebTl.ledger.filter((r) => r.assigned && r.coachId === CALEB);
  const running = round2(rows.filter((r) => r.ym <= junYm).reduce((s, r) => s + r.payout, 0));
  const remaining = round2(
    rows.filter((r) => r.ym === "2026-07").reduce((s, r) => s + r.rolloverPrev * r.splitPct, 0),
  );
  eq(running, 1147.5, "running total through June = May $394.83 + June $752.67");
  eq(remaining, 382.5, "remaining tail = the June invoices' July rollover at 60%");
  eq(
    round2(running + remaining),
    1530,
    "running + remaining = full 4x value billed through June (6 x $425 x 60%)",
  );

  // ---- Ty Miller replica. June's own $425 invoice is dated the 30th — the last day
  //      of a 30-day June — so it is fully elapsed and recognizes $0 in June; June's
  //      payout is ENTIRELY May's rolled-in slices. May had TWO 4x invoices ($425 on
  //      the 29th + $20 on the 30th), and BOTH roll in: 425*(29/31) + 20*(30/31) =
  //      $416.94. The `sources` expose exactly which invoices (and payment dates)
  //      built the number. (Under the old fixed-30 denominator this case reported
  //      $430.83 / $258.50; real month lengths recut it to $416.94 / $250.16.) ----
  const tyEng: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: CALEB,
      startDate: "2026-03-31",
      endDate: null,
      isCanceled: false,
      name: "MN Subscription | (4x Month) Zoom Meetings",
    },
  ];
  const tyInv: PayInvoiceInput[] = [
    {
      clientId: 1,
      serviceDate: "2026-05-29",
      billed: 425,
      collected: 425,
      invoiceId: 101,
      invoiceNumber: "A101",
      payments: [{ datePaid: "2026-05-29", amount: 425, method: "Credit Card", checkNumber: null }],
      lineItems: [{ item: "4x Month", amount: 425 }],
    },
    {
      clientId: 1,
      serviceDate: "2026-05-30",
      billed: 20,
      collected: 20,
      invoiceId: 102,
      invoiceNumber: "A102",
      payments: [{ datePaid: "2026-06-01", amount: 20, method: "Check", checkNumber: "555" }],
      lineItems: [],
    },
    {
      clientId: 1,
      serviceDate: "2026-06-30",
      billed: 425,
      collected: 0,
      invoiceId: 103,
      invoiceNumber: "A103",
      payments: [],
      lineItems: [{ item: "4x Month", amount: 425 }],
    },
  ];
  const tyArgs = {
    invoices: tyInv,
    engagements: tyEng,
    coachName: (id: number) => (id === CALEB ? "Caleb Otto" : `#${id}`),
    clientName: (id: number) => (id === 1 ? "Ty Miller" : `Mentee ${id}`),
    startMonthOverride: new Map([[CALEB, "2026-03"]]),
    rampOverride: new Map([[CALEB, [0.5, 0.6, 0.6]]]),
    primaryCoachOf: () => CALEB,
  };
  const tyJun = computePayReport({ ym: "2026-06", ...tyArgs });
  const tyLine = tyJun.mentors[0].lines[0];
  eq(
    tyLine.recognizedThis,
    0,
    "Ty's June invoice (day 30) recognizes $0 in June — all of it rolls to July",
  );
  eq(tyLine.rolloverPrev, 416.94, "May's two 4x invoices roll $416.94 into June (397.58 + 19.35)");
  eq(
    tyLine.earned,
    416.94,
    "Ty's June earned = $416.94, entirely rolled in from May's two invoices",
  );
  eq(tyJun.mentors[0].payout, 250.16, "Ty's June payout = $416.94 x 60% = $250.16");
  // The sources ARE the audit: 2 rolled-in (May) + 1 this-month (June), oldest first.
  eq(tyLine.sources.length, 3, "three contributing invoices behind the June line");
  eq(tyLine.sources.filter((s) => s.slice === "rollover").length, 2, "two May invoices rolled in");
  eq(
    tyLine.sources.filter((s) => s.slice === "this-month").length,
    1,
    "one June invoice this month",
  );
  eq(
    round2(
      tyLine.sources.filter((s) => s.slice === "rollover").reduce((t, s) => t + s.recognized, 0),
    ),
    416.94,
    "rolled-in slices sum to $416.94",
  );
  eq(
    tyLine.sources.find((s) => s.slice === "this-month")?.recognized ?? -1,
    0,
    "the June (day-30) source recognizes $0 this month",
  );
  eq(tyLine.sources[0].serviceDate, "2026-05-29", "sources ordered oldest service date first");
  // Payment dates thread through untouched (the answer to 'when did he pay?').
  eq(
    tyLine.sources[0].payments[0]?.datePaid ?? "",
    "2026-05-29",
    "invoice A101's payment date carried onto the source",
  );
  eq(
    tyLine.sources[1].payments[0]?.method ?? "",
    "Check",
    "invoice A102's payment method carried onto the source",
  );
  // Nothing double-counts: summing every source's recognized == the line's earned.
  eq(
    round2(tyLine.sources.reduce((t, s) => t + s.recognized, 0)),
    tyLine.earned,
    "Σ source.recognized == line earned (audit foots)",
  );
}

console.log("[9] staff payment timeline + flat ledger (Clayton roll, unassigned, scoping)");
{
  const coachName = (id: number) => (id === 29074 ? "Harry Shenk" : `#${id}`);
  const clientName = (id: number) => `Mentee ${id}`;

  // Mentee 1: one invoice (Apr 10), Harry established. Mentee 2: invoice (May 5)
  // with NO overlapping engagement -> non-mentoring tier -> EXCLUDED from pay.
  const invoices: PayInvoiceInput[] = [
    { clientId: 1, serviceDate: "2026-04-10", billed: 425, collected: 425 },
    { clientId: 2, serviceDate: "2026-05-05", billed: 100, collected: 100 },
  ];
  const engagements: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 29074,
      startDate: "2026-01-01",
      endDate: null,
      isCanceled: false,
      name: "(4x Month)",
    },
  ];

  eq(
    distinctServiceMonths(invoices).join(","),
    "2026-05,2026-04",
    "distinct service months newest-first",
  );
  eq(
    payoutMonths(invoices).join(","),
    "2026-06,2026-05,2026-04",
    "payout months = service months + rollover tails",
  );

  const tl = computePayTimeline({ invoices, engagements, coachName, clientName });
  // Harry: Apr slice (425*(1-10/30)*0.6=170) + May rollover (425*(10/30)*0.6=85) = 255.
  const harryRows = tl.ledger.filter((r) => r.coachName === "Harry Shenk");
  eq(
    round2(harryRows.reduce((s, r) => s + r.payout, 0)),
    255,
    "Harry's split payouts sum to 60% of $425 = $255",
  );
  eq(tl.totals.payout, 255, "only the assigned mentee is paid");

  // Mentee 2 has no covering (mentoring) engagement -> excluded from pay, surfaced
  // via excludedBilled rather than dropped. The unassigned bucket stays empty (a
  // mentoring tier always implies a covering engagement with a coach).
  eq(
    tl.totals.excludedBilled,
    100,
    "mentee 2 ($100, no engagement) is excluded from pay, not paid",
  );
  eq(
    tl.ledger.some((r) => !r.assigned),
    false,
    "no unassigned paid lines once non-mentoring revenue is excluded",
  );

  // An explicit months list scopes the timeline (e.g. a single-month explore).
  const one = computePayTimeline({
    invoices,
    engagements,
    coachName,
    clientName,
    months: ["2026-04"],
  });
  eq(one.months.length, 1, "explicit months list scopes the timeline");
}

console.log("[9b] payment groups — engagement-template gating (Company options §451)");
{
  const clientName = (id: number) => `Mentee ${id}`;

  // parse/serialize + defaults
  eq(
    groupHasTemplates(DEFAULT_PAY_GROUPS_CONFIG, MENTORS_GROUP_ID),
    false,
    "default Mentors group has no templates (falls back to legacy)",
  );
  eq(
    payEligibleForGroup(DEFAULT_PAY_GROUPS_CONFIG, MENTORS_GROUP_ID),
    null,
    "empty group -> null predicate (legacy fallback)",
  );
  eq(
    parsePayGroupsConfig("not json").groups[0].id,
    MENTORS_GROUP_ID,
    "garbage config -> default (Mentors)",
  );
  eq(parsePayGroupsConfig("").groups.length, 1, "blank config -> default one-group");
  const rt = parsePayGroupsConfig(
    serializePayGroupsConfig({
      groups: [
        {
          id: "mentors",
          name: "Mentors",
          templateNames: ["MN Subscription | (4x Month) Zoom Meetings"],
          coachIds: [40711],
        },
      ],
    }),
  );
  eq(
    rt.groups[0].templateNames[0],
    "MN Subscription | (4x Month) Zoom Meetings",
    "round-trips template names",
  );
  eq(rt.groups[0].coachIds[0], 40711, "round-trips coach ids");

  // Predicate matches by NORMALIZED name (tolerates whitespace/case drift).
  const cfg4x = parsePayGroupsConfig(
    serializePayGroupsConfig({
      groups: [
        {
          id: "mentors",
          name: "Mentors",
          templateNames: ["MN Subscription | (4x Month) Zoom Meetings"],
          coachIds: [],
        },
      ],
    }),
  );
  const pred = payEligibleForGroup(cfg4x, MENTORS_GROUP_ID)!;
  eq(pred("MN Subscription | (4x Month) Zoom Meetings"), true, "exact template name is eligible");
  eq(
    pred("MN Subscription  |  (4x Month) Zoom Meetings"),
    true,
    "whitespace-drifted name still matches (normalized)",
  );
  eq(
    pred("MN Subscription | (0x Month) JumpStart Your Freedom Supervised Progress"),
    false,
    "an unchecked JYF template is NOT eligible",
  );
  eq(
    normalizeTemplateName("  Foo   Bar "),
    "foo bar",
    "normalizeTemplateName collapses whitespace + lowercases",
  );

  // Engine gating: the grid OVERRIDES the legacy 4x/2x/1x detection.
  const eng4x: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 500,
      startDate: "2026-01-01",
      endDate: null,
      isCanceled: false,
      name: "MN Subscription | (4x Month) Zoom Meetings",
    },
  ];
  const inv: PayInvoiceInput[] = [
    { clientId: 1, serviceDate: "2026-05-15", billed: 425, collected: 425 },
  ];
  const base = {
    ym: "2026-05",
    invoices: inv,
    engagements: eng4x,
    coachName: (id: number) => `#${id}`,
    clientName,
    startMonthOverride: new Map([[500, "2026-01"]]),
  };

  // (a) No predicate -> legacy: the (4x) engagement is paid.
  const legacy = computePayReport(base);
  eq(legacy.mentors[0]?.billed ?? 0, 425, "legacy (no grid): a (4x Month) engagement is paid");

  // (b) Grid checks ONLY a different template -> the same 4x invoice is now EXCLUDED.
  const otherCfg = parsePayGroupsConfig(
    serializePayGroupsConfig({
      groups: [
        {
          id: "mentors",
          name: "Mentors",
          templateNames: ["MN Subscription | Fortify Group"],
          coachIds: [],
        },
      ],
    }),
  );
  const gatedOut = computePayReport({
    ...base,
    payEligible: payEligibleForGroup(otherCfg, MENTORS_GROUP_ID)!,
  });
  eq(
    gatedOut.mentors.length,
    0,
    "grid decides: a 4x engagement whose template is UNCHECKED is not paid",
  );
  eq(
    gatedOut.excludedBilled,
    425,
    "the unchecked 4x revenue is surfaced as excludedBilled, not silently dropped",
  );

  // (c) Grid checks the 4x template -> paid again (grid authoritative, positive case).
  const gatedIn = computePayReport({
    ...base,
    payEligible: payEligibleForGroup(cfg4x, MENTORS_GROUP_ID)!,
  });
  eq(gatedIn.mentors[0]?.billed ?? 0, 425, "grid decides: a checked (4x) template is paid");
  eq(gatedIn.mentors[0]?.lines[0]?.tier, "4x", "tier label still derived from the engagement name");
}

console.log("[10] compare-mode period math (shiftMonths, presets, delta)");
{
  // Span-aligned month shifting, with day clamped to the target month length.
  eq(shiftMonths("2026-06-22", 1), "2026-05-22", "MoM: shift back one month");
  eq(shiftMonths("2026-01-15", 1), "2025-12-15", "shift across the year boundary");
  eq(shiftMonths("2026-03-31", 1), "2026-02-28", "clamp day to a short month (Feb 2026)");
  eq(shiftMonths("2024-03-31", 1), "2024-02-29", "clamp to Feb 29 in a leap year");
  eq(shiftMonths("2026-06-22", 3), "2026-03-22", "QoQ: shift back one quarter");
  eq(shiftMonths("2026-06-22", 12), "2025-06-22", "YoY: shift back one year");

  // Period B derives from Period A for presets; null for custom.
  const b = derivePeriodB("yoy", { from: "2026-01-01", to: "2026-06-22" });
  eq(b?.from, "2025-01-01", "YoY Period B from = same day last year");
  eq(b?.to, "2025-06-22", "YoY Period B to = same day last year (year-to-date aligned)");
  eq(
    derivePeriodB("custom", { from: "2026-01-01", to: "2026-06-22" }),
    null,
    "custom derives no Period B",
  );

  // Δ against a baseline (Period B).
  const up = delta(120, 100);
  eq(up.abs, 20, "delta abs = a - b");
  eq(up.pct, 20, "delta pct = +20% vs baseline");
  const dn = delta(80, 100);
  eq(dn.abs, -20, "delta abs negative when down");
  eq(dn.pct, -20, "delta pct = -20%");
  eq(delta(5, 0).pct, null, "delta pct is null when the baseline is 0");
}

console.log("[11] mentor capacity — 1-on-1 vs group slots (weekly-slot fix)");
{
  const appts: CapacityAppt[] = [
    { coachId: 1, clientId: 10, isGroup: false, slot: "2026-02-15 10:00:00" }, // multi-client slot
    { coachId: 1, clientId: 11, isGroup: false, slot: "2026-02-15 10:00:00" }, // multi-client slot
    { coachId: 1, clientId: 12, isGroup: false, slot: "2026-02-16 09:00:00" }, // genuine 1-on-1
    { coachId: 2, clientId: 20, isGroup: true, slot: "2026-02-15 18:00:00" }, // named group format
    { coachId: 2, clientId: 21, isGroup: false, slot: "2026-02-17 09:00:00" }, // genuine 1-on-1
    { coachId: 3, clientId: 30, isGroup: false, slot: "2026-02-18 09:00:00" }, // same client...
    { coachId: 3, clientId: 30, isGroup: false, slot: "2026-02-18 09:00:00" }, // ...twice in a slot
  ];
  const groups = groupSlotKeys(appts);
  eq(
    groups.has("1|2026-02-15 10:00:00"),
    true,
    "coach1 10:00 slot is a group (2 distinct clients)",
  );
  eq(groups.has("3|2026-02-18 09:00:00"), false, "same client booked twice is NOT a group");
  eq(groups.size, 1, "exactly one group slot detected");

  const byCoach = oneOnOneMenteesByCoach(appts);
  eq(byCoach.get(1)?.size ?? 0, 1, "coach1 1-on-1 mentees = 1 (multi-client slot excluded)");
  eq(byCoach.get(1)?.has(12) ?? false, true, "coach1's counted mentee is the genuine 1-on-1");
  eq(byCoach.get(2)?.size ?? 0, 1, "coach2 1-on-1 mentees = 1 (named group excluded)");
  eq(byCoach.get(3)?.size ?? 0, 1, "coach3 1-on-1 mentees = 1 (duplicate booking counts once)");

  const groupOnly: CapacityAppt[] = [
    { coachId: 9, clientId: 90, isGroup: false, slot: "2026-03-01 12:00:00" },
    { coachId: 9, clientId: 91, isGroup: false, slot: "2026-03-01 12:00:00" },
  ];
  eq(
    oneOnOneMenteesByCoach(groupOnly).get(9)?.size ?? 0,
    0,
    "all-group coach has 0 capacity mentees",
  );

  const nullSlots: CapacityAppt[] = [
    { coachId: 5, clientId: 50, isGroup: false, slot: null },
    { coachId: 5, clientId: 51, isGroup: false, slot: null },
  ];
  eq(
    oneOnOneMenteesByCoach(nullSlots).get(5)?.size ?? 0,
    2,
    "null-slot appts counted individually (no merge)",
  );
}

console.log("[12] journey stage-date basis (engagement start vs first 1-on-1 meeting)");
{
  // Seth-Lehman-shaped: 4x engagement starts 7/2; first appt under it is a 7/2
  // GROUP session, first 1-on-1 mentoring is 7/3; JumpStart has no meeting.
  const engs: EngagementStageInput[] = [
    { tier: "jumpstart", startDate: "2026-05-15" },
    { tier: "4x", startDate: "2026-07-02" },
  ];
  const meets: MeetingStageInput[] = [
    { tier: "4x", date: "2026-07-02", isGroup: true }, // group — excluded
    { tier: "4x", date: "2026-07-03", isGroup: false }, // first 1-on-1
    { tier: "4x", date: "2026-07-10", isGroup: false },
  ];

  const es = computeStageDates("engagement_start", engs, meets);
  eq(es["4x"], "2026-07-02", "engagement_start: 4x = engagement start date");
  eq(es.jumpstart, "2026-05-15", "engagement_start: jumpstart = engagement start date");

  const fm = computeStageDates("first_meeting", engs, meets);
  eq(fm["4x"], "2026-07-03", "first_meeting: 4x = first 1-on-1 meeting (7/2 group ignored)");
  eq(
    fm.jumpstart,
    "2026-05-15",
    "first_meeting: jumpstart falls back to engagement start (no meeting)",
  );

  // A tier whose only meeting is a group session falls back to the engagement start.
  const fm2 = computeStageDates(
    "first_meeting",
    [{ tier: "2x", startDate: "2026-08-01" }],
    [{ tier: "2x", date: "2026-08-01", isGroup: true }],
  );
  eq(fm2["2x"], "2026-08-01", "first_meeting: group-only tier falls back to engagement start");

  eq(highestTier(es), "4x", "highest tier reached = 4x");
  eq(
    highestTier(computeStageDates("first_meeting", engs, meets)),
    "4x",
    "highest tier stable across bases",
  );
}

console.log("[13] build-payout reviewer math (include/exclude, override, totals)");
{
  const lines: BuildLineInput[] = [
    { clientId: 1, payout: 100 },
    { clientId: 2, payout: 50 },
    { clientId: 3, payout: 200 },
  ];
  const states = new Map<number, BuildLineState>([
    [2, { included: false, override: null, note: "no-show month — drop" }], // excluded
    [3, { included: true, override: 150, note: "prorate fix" }], // overridden down
  ]);
  // client 1 has no state -> default (included, engine number).

  // effectiveLinePayout: default uses engine; excluded -> 0; override wins; 0-override stays 0.
  eq(effectiveLinePayout(100), 100, "no state -> engine payout");
  eq(effectiveLinePayout(100, DEFAULT_LINE_STATE), 100, "default state -> engine payout");
  eq(effectiveLinePayout(50, states.get(2)), 0, "excluded line contributes 0");
  eq(effectiveLinePayout(200, states.get(3)), 150, "override wins over engine number");
  eq(
    effectiveLinePayout(200, { included: true, override: 0, note: null }),
    0,
    "override of 0 zeroes an included line",
  );

  const s = summarizeBuild(lines, states);
  eq(s.computedTotal, 350, "computed total = Σ engine payout over ALL lines");
  eq(s.builtTotal, 250, "built total = 100 (engine) + 0 (excluded) + 150 (override)");
  eq(s.delta, -100, "delta = built - computed");
  eq(s.lineCount, 3, "line count");
  eq(s.includedCount, 2, "included = client 1 + client 3");
  eq(s.excludedCount, 1, "excluded = client 2");
  eq(s.overriddenCount, 1, "overridden = client 3 only (override on an included line)");

  // An all-default build equals the engine total exactly (review is a no-op).
  const clean = summarizeBuild(lines, new Map());
  eq(clean.builtTotal, clean.computedTotal, "all-default build == engine total");
  eq(clean.delta, 0, "no-op review has zero drift");
  eq(clean.piecesTotal, 0, "no piece work by default");

  // ---- PIECE WORK on a CALCULATED (mentor) build (2026-07-25). Flat per-unit pay
  //      adds to the signed-off total but never to the engine total, so it reads
  //      as review drift — which is exactly what it is. ----
  const withPieces = summarizeBuild(lines, new Map(), null, [
    { date: null, label: "New mentee onboarded", qty: 8, unitRate: 25 },
  ]);
  eq(withPieces.piecesTotal, 200, "piece work totals $200 on the build");
  eq(withPieces.builtTotal, round2(clean.builtTotal + 200), "piece work adds to the built total");
  eq(withPieces.computedTotal, clean.computedTotal, "piece work never touches the engine total");
  eq(withPieces.delta, 200, "piece work shows up as review drift");
  eq(
    summarizeBuild(lines, new Map(), null, []).builtTotal,
    clean.builtTotal,
    "empty piece list is a no-op",
  );

  // isDefaultLineState: only the untouched line is default (compact persistence).
  eq(isDefaultLineState(DEFAULT_LINE_STATE), true, "default state is default");
  eq(
    isDefaultLineState({ included: false, override: null, note: null }),
    false,
    "excluded is not default",
  );
  eq(
    isDefaultLineState({ included: true, override: 0, note: null }),
    false,
    "override (even 0) is not default",
  );
  eq(
    isDefaultLineState({ included: true, override: null, note: "checked" }),
    false,
    "noted line is not default",
  );

  // ---- payoutDetailCsvRows: the "data used to build the payout" export. One row
  //      per contributing invoice; mentee-level payout columns only on the FIRST
  //      row of each mentee so a column sum never double-counts. ----
  const mkSource = (
    over: Partial<import("../lib/pay.js").PayLineSource>,
  ): import("../lib/pay.js").PayLineSource => {
    const base = {
      invoiceId: 1,
      invoiceNumber: "N1",
      serviceDate: "2026-05-29",
      serviceMonth: "2026-05",
      invoiceDay: 29,
      slice: "rollover" as const,
      billed: 425,
      collected: 425,
      elapsedFraction: 29 / 30,
      recognized: 410.8333,
      tier: "4x",
      payments: [{ datePaid: "2026-05-29", amount: 425, method: "Credit Card", checkNumber: null }],
      lineItems: [{ item: "4x Month", amount: 425 }],
      ...over,
    };
    return { ...base, eligibleBilled: over.eligibleBilled ?? base.billed };
  };
  const detailLines = [
    {
      clientId: 1,
      clientName: "Ty Miller",
      tier: "4x",
      splitPct: 0.6,
      payout: 258.5,
      sources: [
        mkSource({}),
        mkSource({
          invoiceNumber: "N2",
          serviceDate: "2026-06-30",
          serviceMonth: "2026-06",
          invoiceDay: 30,
          slice: "this-month",
          recognized: 0,
          payments: [],
        }),
      ],
    },
    {
      clientId: 2,
      clientName: "Joash",
      tier: "4x",
      splitPct: 0.6,
      payout: 255,
      sources: [mkSource({ invoiceNumber: "N3" })],
    },
  ];
  const detailStates = new Map<number, BuildLineState>([
    [2, { included: false, override: null, note: "drop" }],
  ]);
  const detailRows = payoutDetailCsvRows(detailLines, detailStates);
  const cols = PAYOUT_DETAIL_CSV_COLUMNS;
  const col = (row: (string | number)[], label: string) =>
    row[cols.indexOf(label as (typeof cols)[number])];
  eq(detailRows.length, 3, "one CSV row per contributing invoice (2 + 1)");
  eq(
    col(detailRows[0], "Payment dates"),
    "2026-05-29",
    "payment date exported (ISO, machine-sortable)",
  );
  eq(col(detailRows[0], "Engine payout"), 258.5, "mentee payout on the FIRST invoice row");
  eq(col(detailRows[1], "Engine payout"), "", "blank on the SECOND invoice row (no double-count)");
  eq(col(detailRows[0], "Effective payout"), 258.5, "included line: effective == engine");
  eq(col(detailRows[2], "Included"), "no", "excluded line marked not included");
  eq(col(detailRows[2], "Effective payout"), 0, "excluded line contributes $0 effective");
  eq(col(detailRows[1], "Recognized into month"), 0, "the June (day-30) slice recognizes $0");
}

console.log("[13b] per-invoice + per-line-item exclusions in a payout line");
{
  const mk = (
    over: Partial<import("../lib/pay.js").PayLineSource>,
  ): import("../lib/pay.js").PayLineSource => {
    const base = {
      invoiceId: 0,
      invoiceNumber: null,
      serviceDate: "2026-05-01",
      serviceMonth: "2026-05",
      invoiceDay: 1,
      slice: "rollover" as const,
      billed: 0,
      collected: 0,
      elapsedFraction: 0,
      recognized: 0,
      tier: "4x",
      payments: [],
      lineItems: [],
      ...over,
    };
    return { ...base, eligibleBilled: over.eligibleBilled ?? base.billed };
  };
  const cc = PAYOUT_DETAIL_CSV_COLUMNS;
  const cget = (row: (string | number)[], label: string) =>
    row[cc.indexOf(label as (typeof cc)[number])];

  // --- Whole-invoice drop: Ty Miller's June payout (user CSV). A JumpStart/JYF
  // "Supervised Progress" rollover ($5.83) rides alongside two MN 4x slices ($425
  // rolled-in + $0 this-month). Earned 430.83 × 60% = $258.50; drop JYF -> $255.00.
  const jyf = mk({
    invoiceId: 4061,
    invoiceNumber: "4061",
    billed: 175,
    collected: 175,
    elapsedFraction: 1 / 30,
    recognized: 175 * (1 / 30),
    lineItems: [{ item: "JYF Supervised Progress", amount: 175 }],
  });
  const mn1 = mk({
    invoiceId: 4126,
    invoiceNumber: "4126",
    serviceDate: "2026-05-30",
    invoiceDay: 30,
    billed: 425,
    collected: 425,
    elapsedFraction: 1,
    recognized: 425,
    lineItems: [{ item: "MN Subscription | (4x Month)", amount: 425 }],
  });
  const mn2 = mk({
    invoiceId: 4187,
    invoiceNumber: "4187",
    serviceDate: "2026-06-30",
    serviceMonth: "2026-06",
    invoiceDay: 30,
    slice: "this-month",
    billed: 425,
    collected: 425,
    elapsedFraction: 1,
    recognized: 0,
    lineItems: [{ item: "MN Subscription | (4x Month)", amount: 425 }],
  });
  const ty = { clientId: 294592, payout: 258.5, splitPct: 0.6, sources: [jyf, mn1, mn2] };

  eq(payLineSourceKey(jyf), "id:4061", "source key prefers the CA invoice id");
  eq(
    payLineSourceKey(mk({ invoiceId: null, invoiceNumber: "X9" })),
    "no:X9",
    "source key falls back to invoice number",
  );

  const dropJyfInv: BuildLineState = {
    included: true,
    override: null,
    note: null,
    excludedInvoices: ["id:4061"],
  };
  const dropJyfLI: BuildLineState = {
    included: true,
    override: null,
    note: null,
    excludedLineItems: [payLineItemKey(jyf, 0)],
  };
  eq(
    payoutAfterExclusions(ty, DEFAULT_LINE_STATE),
    258.5,
    "no exclusions == engine payout, to the penny",
  );
  eq(
    payoutAfterExclusions(ty, dropJyfInv),
    255,
    "dropping the whole JYF invoice -> earned 425 x 60% = $255.00",
  );
  eq(
    payoutAfterExclusions(ty, dropJyfLI),
    255,
    "dropping the JYF via its single line item -> same $255.00",
  );
  eq(
    payoutAfterExclusions(ty, {
      included: true,
      override: null,
      note: null,
      excludedInvoices: ["id:9999"],
    }),
    258.5,
    "a non-matching drop is a no-op",
  );
  eq(
    payoutAfterExclusions(ty, {
      included: true,
      override: null,
      note: null,
      excludedInvoices: ["id:4061", "id:4126", "id:4187"],
    }),
    0,
    "dropping every invoice -> $0",
  );

  // Precedence in effectiveLineTotal: line-exclude > manual override > invoice/line-item drops.
  eq(effectiveLineTotal(ty, dropJyfInv), 255, "invoice drop flows through effectiveLineTotal");
  eq(
    effectiveLineTotal(ty, { ...dropJyfInv, override: 250 }),
    250,
    "a manual override wins over invoice/line-item drops",
  );
  eq(
    effectiveLineTotal(ty, { ...dropJyfInv, included: false }),
    0,
    "a line-level exclusion zeroes it regardless",
  );
  eq(effectiveLineTotal(ty, DEFAULT_LINE_STATE), 258.5, "default state -> engine payout");

  // isDefaultLineState: a line carrying only invoice OR line-item drops isn't default.
  eq(isDefaultLineState(dropJyfInv), false, "an invoice-dropped line is not default (persists)");
  eq(isDefaultLineState(dropJyfLI), false, "a line-item-dropped line is not default (persists)");
  eq(
    isDefaultLineState({
      included: true,
      override: null,
      note: null,
      excludedInvoices: [],
      excludedLineItems: [],
    }),
    true,
    "empty drop lists are default",
  );
  eq(excludedInvoiceSet(dropJyfInv).has("id:4061"), true, "excludedInvoiceSet reads the state");

  // summarizeBuild: builtTotal honors drops; computedTotal stays raw engine.
  const others = [
    {
      clientId: 287546,
      payout: 255,
      splitPct: 0.6,
      sources: [mk({ invoiceId: 1, recognized: 425 })],
    },
    {
      clientId: 280993,
      payout: 255,
      splitPct: 0.6,
      sources: [mk({ invoiceId: 2, recognized: 425 })],
    },
  ];
  const sm = summarizeBuild([ty, ...others], new Map([[294592, dropJyfInv]]));
  eq(sm.computedTotal, 768.5, "computed total = raw engine (258.5 + 255 + 255)");
  eq(sm.builtTotal, 765, "built total drops the JYF invoice (255 + 255 + 255)");
  eq(sm.invoiceAdjustedCount, 1, "one line adjusted by a drop");
  eq(sm.overriddenCount, 0, "a drop is not counted as an override");

  const csvRows = payoutDetailCsvRows(
    [
      {
        clientId: 294592,
        clientName: "Ty Miller",
        tier: "4x",
        splitPct: 0.6,
        payout: 258.5,
        sources: [jyf, mn1, mn2],
      },
    ],
    new Map([[294592, dropJyfInv]]),
  );
  eq(
    cget(
      csvRows.find((r) => cget(r, "Invoice #") === "4061")!,
      "Invoice incl.",
    ),
    "no",
    "the JYF invoice row is flagged excluded",
  );
  eq(
    cget(
      csvRows.find((r) => cget(r, "Invoice #") === "4126")!,
      "Invoice incl.",
    ),
    "yes",
    "the MN Subscription invoice stays included",
  );
  eq(cget(csvRows[0], "Engine payout"), 258.5, "engine payout stays the raw number");
  eq(cget(csvRows[0], "Effective payout"), 255, "effective payout reflects the dropped invoice");

  // --- Line-item drop: Josh Lehman's #4109 (user CSV) — a multi-line invoice.
  //   $425 (MN) + $425 (MN) − $175 (credit) − $50 (credit) = $625, this-month day 11.
  //   Recognized = 625 × (1 − 11/30) = $395.83; alone -> 395.83 × 60% = $237.50.
  const inv4109 = mk({
    invoiceId: 4109,
    invoiceNumber: "4109",
    serviceDate: "2026-05-11",
    invoiceDay: 11,
    slice: "this-month",
    billed: 625,
    collected: 625,
    elapsedFraction: 11 / 30,
    recognized: 625 * (1 - 11 / 30),
    lineItems: [
      { item: "MN Subscription (4x Month)", amount: 425 },
      { item: "MN Subscription (4x Month)", amount: 425 },
      { item: "Credit for previous payment", amount: -175 },
      { item: '"Apology" Credit', amount: -50 },
    ],
  });
  const josh = { clientId: 289870, payout: 237.5, splitPct: 0.6, sources: [inv4109] };

  eq(lineItemsSplittable(inv4109), true, "line items reconcile to the $625 total -> splittable");
  eq(
    payLineItemKey(inv4109, 2).startsWith("id:4109#2:"),
    true,
    "line-item key = sourceKey#index:item-slug",
  );
  eq(
    sourceIncludedBilled(inv4109, {
      included: true,
      override: null,
      note: null,
      excludedLineItems: [payLineItemKey(inv4109, 2), payLineItemKey(inv4109, 3)],
    }),
    850,
    "dropping both credits -> basis = 425 + 425 = 850",
  );

  eq(payoutAfterExclusions(josh, DEFAULT_LINE_STATE), 237.5, "no drops -> engine payout $237.50");
  eq(
    payoutAfterExclusions(josh, {
      included: true,
      override: null,
      note: null,
      excludedLineItems: [payLineItemKey(inv4109, 2), payLineItemKey(inv4109, 3)],
    }),
    323,
    "drop the two credits -> 850 × 19/30 × 60% = $323.00",
  );
  eq(
    payoutAfterExclusions(josh, {
      included: true,
      override: null,
      note: null,
      excludedLineItems: [payLineItemKey(inv4109, 0)],
    }),
    76,
    "drop one $425 line -> 200 × 19/30 × 60% = $76.00",
  );
  eq(
    payoutAfterExclusions(josh, {
      included: true,
      override: null,
      note: null,
      excludedLineItems: [
        payLineItemKey(inv4109, 0),
        payLineItemKey(inv4109, 1),
        payLineItemKey(inv4109, 2),
        payLineItemKey(inv4109, 3),
      ],
    }),
    0,
    "drop every line item -> $0",
  );

  const joshState: BuildLineState = {
    included: true,
    override: null,
    note: null,
    excludedLineItems: [payLineItemKey(inv4109, 2), payLineItemKey(inv4109, 3)],
  };
  const smJ = summarizeBuild([josh], new Map([[289870, joshState]]));
  eq(smJ.computedTotal, 237.5, "computed total = raw engine payout");
  eq(smJ.builtTotal, 323, "built total reflects the dropped credit lines");
  eq(smJ.invoiceAdjustedCount, 1, "line-item drop counts as an adjusted line");

  const csvJ = payoutDetailCsvRows(
    [
      {
        clientId: 289870,
        clientName: "Josh Lehman",
        tier: "4x",
        splitPct: 0.6,
        payout: 237.5,
        sources: [inv4109],
      },
    ],
    new Map([[289870, joshState]]),
  );
  const row4109 = csvJ.find((r) => cget(r, "Invoice #") === "4109")!;
  eq(cget(row4109, "Invoice incl."), "partial", "a partially-dropped invoice reads 'partial'");
  eq(cget(row4109, "Effective payout"), 323, "line-item drop reflected in effective payout");
  eq(
    String(cget(row4109, "Line items")).includes("[removed by review]"),
    true,
    "reviewer-dropped line items are tagged in the CSV",
  );
  eq(
    cget(row4109, "Recognized into month"),
    538.33,
    "recognized scales to the surviving $850 basis",
  );
}

console.log("[13c] INVOICE-TRUTH mode: line-item basis engine + review flow");
{
  // Real-world regression set from Harry Shenk's April 2026 audit (2026-07-17):
  // CA engagement flags lied — "canceled" engagements still billing monthly were
  // DROPPED (Brett/Wynn/Lavon), and live engagements swept in JYF/training
  // invoices (Nelson's $550 MT tuition, Joel/David/Josh JYF fees).
  const TPL_4X = "MN Subscription | (4x Month) Zoom Meetings";
  const TPL_2X = "MN Subscription | (2x Month) Zoom Meetings";
  const TPL_1X = "MN Subscription | (1x Month) Zoom Meetings";
  const cfg = parsePayGroupsConfig(
    JSON.stringify({
      groups: [
        { id: "mentors", name: "Mentors", templateNames: [TPL_4X, TPL_2X, TPL_1X], coachIds: [] },
      ],
    }),
  );
  const liPred = lineItemEligibleForGroup(cfg, MENTORS_GROUP_ID)!;

  // --- the matcher itself ---
  eq(
    liPred("MN Subscription | (4x Month) Zoom Meetings (Harry Shenk) ($425)"),
    true,
    "line item matches template by prefix",
  );
  eq(
    liPred("MN Subscription | (2x Month) Zoom Meetings (Harry Shank) ($265)"),
    true,
    "coach-name typo in the suffix doesn't matter",
  );
  eq(liPred("mn subscription | (4x month)  zoom meetings (X)"), true, "case/whitespace lenient");
  eq(liPred("JYF Supervised Progress (w/ Dave Troyer) ($175)"), false, "JYF fee doesn't match");
  eq(
    liPred("MT Engagement | One-Year Mentor Training Program (1 of 3 payments) ($550)"),
    false,
    "MT tuition doesn't match",
  );
  eq(liPred("Credit for the JYF Fee ($-175)"), false, "credits never match a template");
  eq(
    lineItemEligibleForGroup(DEFAULT_PAY_GROUPS_CONFIG, MENTORS_GROUP_ID),
    null,
    "unconfigured group -> null (legacy fallback)",
  );

  // --- the engine in invoice-truth mode ---
  const li = (item: string, amount: number) => ({ item, amount });
  const MN4 = (coach = "Harry Shenk") =>
    `MN Subscription | (4x Month) Zoom Meetings (${coach}) ($425)`;
  const inv = (
    clientId: number,
    serviceDate: string,
    billed: number,
    items: { item: string; amount: number }[],
    id: number,
  ): PayInvoiceInput => ({
    clientId,
    serviceDate,
    billed,
    collected: billed,
    invoiceId: id,
    invoiceNumber: String(id),
    lineItems: items,
  });
  const invoices: PayInvoiceInput[] = [
    // Brett (1): 4x engagement is CANCELED in CA but bills $425 MN monthly.
    inv(1, "2026-03-19", 425, [li(MN4(), 425)], 101),
    inv(1, "2026-04-19", 425, [li(MN4(), 425)], 102),
    // Wynn (2): canceled 2x engagement still billing $265 monthly, day 21.
    inv(
      2,
      "2026-03-21",
      265,
      [li("MN Subscription | (2x Month) Zoom Meetings (Harry Shenk) ($265)", 265)],
      201,
    ),
    inv(
      2,
      "2026-04-21",
      265,
      [li("MN Subscription | (2x Month) Zoom Meetings (Harry Shenk) ($265)", 265)],
      202,
    ),
    // Nelson (3): March MN + April MT tuition (must NOT be paid).
    inv(3, "2026-03-09", 425, [li(MN4(), 425)], 301),
    inv(
      3,
      "2026-04-14",
      550,
      [li("MT Engagement | One-Year Mentor Training Program (1 of 3 payments) ($550)", 550)],
      302,
    ),
    // Cade (4): JYF-only both months (must produce NO pay line, only excludedBilled).
    inv(4, "2026-03-21", 175, [li("JYF Supervised Progress (w/ Dave Troyer) ($175)", 175)], 401),
    inv(4, "2026-04-21", 175, [li("JYF Supervised Progress (w/ Dave Troyer) ($175)", 175)], 402),
    // Kendrick (5): April MN + discount credit -> basis 355 (net), day 13.
    inv(5, "2026-04-13", 355, [li(MN4(), 425), li("First-Month Discount Credit", -70)], 501),
    // Orphan (6): eligible MN but NO owner and NO engagement -> unassigned bucket.
    inv(6, "2026-04-10", 425, [li(MN4("Unknown"), 425)], 601),
  ];
  // Engagements: Brett/Wynn CANCELED (the trap — must not matter); Nelson live 4x.
  const engagements: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 900,
      startDate: "2025-09-15",
      endDate: null,
      isCanceled: true,
      name: TPL_4X,
    },
    {
      clientId: 2,
      coachId: 900,
      startDate: "2025-11-19",
      endDate: null,
      isCanceled: true,
      name: TPL_2X,
    },
    {
      clientId: 3,
      coachId: 900,
      startDate: "2026-01-05",
      endDate: "2026-06-05",
      isCanceled: false,
      name: TPL_4X,
    },
    // Tenure anchor way back so the mentor is at the 60% rate.
    {
      clientId: 99,
      coachId: 900,
      startDate: "2024-01-01",
      endDate: "2024-06-01",
      isCanceled: false,
      name: TPL_4X,
    },
  ];
  const owner = new Map<number, number>([
    [1, 900],
    [2, 900],
    [3, 900],
    [4, 900],
    [5, 900],
  ]); // 6 unowned
  const rpt = computePayReport({
    ym: "2026-04",
    invoices,
    engagements,
    coachName: (id) => (id === 900 ? "Harry" : `#${id}`),
    clientName: (id) => `C${id}`,
    primaryCoachOf: (cid) => owner.get(cid) ?? null,
    payEligible: payEligibleForGroup(cfg, MENTORS_GROUP_ID)!,
    payEligibleLineItem: liPred,
  });
  const harry = rpt.mentors.find((m) => m.coachId === 900)!;
  const lineOf = (cid: number) => harry.lines.find((l) => l.clientId === cid)!;

  // Brett: 425×(19/31) rolled from a 31-day March + 425×(11/30) this month = 416.32.
  eq(lineOf(1).earned, 416.32, "CANCELED-engagement mentee still earns (Brett $416.32)");
  eq(lineOf(1).payout, 249.79, "Brett pays $249.79 despite canceled CA engagement");
  eq(lineOf(1).tier, "4x", "tier read from the LINE ITEM, not the engagement");
  // Wynn: 265×(21/31) rolled + 265×(9/30) this month = 259.02 -> ×60%.
  eq(lineOf(2).earned, 259.02, "canceled 2x mentee still earns (Wynn $259.02)");
  eq(lineOf(2).payout, 155.41, "Wynn pays $155.41");
  eq(lineOf(2).tier, "2x", "2x tier from the line item");
  // Nelson: only the March rollover counts (425×9/31); the $550 MT tuition is excluded.
  eq(lineOf(3).earned, 123.39, "Nelson April = March rollover only (425×9/31)");
  eq(lineOf(3).payout, 74.03, "Nelson pays $74.03 — MT tuition NOT swept in");
  // Cade: no pay line at all.
  eq(
    harry.lines.some((l) => l.clientId === 4),
    false,
    "JYF-only mentee has NO pay line",
  );
  // Kendrick: basis = 425 − 70 = 355 (credit auto-included as reduction).
  eq(lineOf(5).billed, 355, "discount credit reduces the basis (425−70)");
  const kSrc = lineOf(5).sources[0];
  eq(kSrc.eligibleBilled, 355, "source carries the eligible basis");
  eq(kSrc.lineItems[0].status, "included", "MN line auto-included");
  eq(kSrc.lineItems[1].status, "credit", "credit line flagged for review");
  // excludedBilled picks up the MT tuition + Cade's April JYF fee.
  eq(rpt.excludedBilled, 550 + 175, "MT tuition + JYF fee land in excludedBilled");
  // The unowned/uncovered eligible invoice surfaces as unassigned, not dropped.
  eq(
    rpt.unassigned.some((u) => u.clientId === 6),
    true,
    "eligible line with no coach -> unassigned bucket",
  );

  // Legacy mode is untouched: same inputs WITHOUT the line-item predicate drops
  // Brett/Wynn (canceled) and pays Nelson's MT invoice — the old (wrong) behavior,
  // proven here so the mode switch is intentional and observable.
  const legacy = computePayReport({
    ym: "2026-04",
    invoices,
    engagements,
    coachName: () => "Harry",
    clientName: (id) => `C${id}`,
    primaryCoachOf: (cid) => owner.get(cid) ?? null,
  });
  const lHarry = legacy.mentors.find((m) => m.coachId === 900);
  eq(
    lHarry?.lines.some((l) => l.clientId === 1) ?? false,
    false,
    "legacy still drops the canceled-engagement mentee",
  );
  eq(
    lHarry?.lines.find((l) => l.clientId === 3)?.billed ?? 0,
    550,
    "legacy still sweeps the MT tuition (the bug, preserved until configured)",
  );

  // --- review flow on classified sources ---
  const bLine = lineOf(3); // Nelson: rollover MN (included) + this-month MT (…wait, MT invoice produced no source)
  eq(bLine.sources.length, 1, "Nelson's line has only the MN source (MT invoice never joined)");
  const kLine = lineOf(5);
  eq(sourceIsClassified(kLine.sources[0]), true, "engine-classified source detected");
  eq(sourceAutoBasis(kLine.sources[0]), 355, "auto basis = eligible net");
  // Exclude the credit -> basis rises to 425; payout = 425×(17/30)×0.6.
  const noCredit: BuildLineState = {
    included: true,
    override: null,
    note: null,
    excludedLineItems: [payLineItemKey(kLine.sources[0], 1)],
  };
  eq(lineItemCounts(kLine.sources[0], 1, noCredit), false, "excluded credit no longer counts");
  eq(sourceIncludedBilled(kLine.sources[0], noCredit), 425, "basis without the credit = 425");
  eq(
    payoutAfterExclusions(kLine, noCredit),
    round2(round2(425 * (17 / 30)) * 0.6),
    "payout recomputes with credit excluded",
  );
  // Exclude the MN line, keep the credit -> clamped at 0, not negative.
  const onlyCredit: BuildLineState = {
    included: true,
    override: null,
    note: null,
    excludedLineItems: [payLineItemKey(kLine.sources[0], 0)],
  };
  eq(
    sourceIncludedBilled(kLine.sources[0], onlyCredit),
    -70,
    "credit-only basis stays raw per source (negative)",
  );
  eq(
    payoutAfterExclusions(kLine, onlyCredit),
    0,
    "…and the LINE clamps the payout at $0 (never negative)",
  );
  // Opt IN an auto-excluded line: give Nelson's MT invoice a hand-inclusion…
  // (MT invoice creates no source, so opt-in applies to lines on eligible invoices —
  // exercise via a synthetic classified source with an excluded JYF line.)
  const mixed: import("../lib/pay.js").PayLineSource = {
    invoiceId: 700,
    invoiceNumber: "700",
    serviceDate: "2026-04-10",
    serviceMonth: "2026-04",
    invoiceDay: 10,
    slice: "this-month",
    billed: 600,
    eligibleBilled: 425,
    collected: 600,
    elapsedFraction: 1 / 3,
    recognized: 425 * (2 / 3),
    tier: "4x",
    payments: [],
    lineItems: [
      { item: MN4(), amount: 425, status: "included" },
      { item: "JYF Supervised Progress ($175)", amount: 175, status: "excluded" },
    ],
  };
  const mixedLine = {
    payout: round2(round2(425 * (2 / 3)) * 0.6),
    splitPct: 0.6,
    sources: [mixed],
  };
  const optIn: BuildLineState = {
    included: true,
    override: null,
    note: null,
    includedLineItems: [payLineItemKey(mixed, 1)],
  };
  eq(
    lineItemCounts(mixed, 1, DEFAULT_LINE_STATE),
    false,
    "auto-excluded line doesn't count by default",
  );
  eq(lineItemCounts(mixed, 1, optIn), true, "…until the reviewer opts it in");
  eq(sourceIncludedBilled(mixed, optIn), 600, "opt-in raises the basis to 600");
  eq(
    payoutAfterExclusions(mixedLine, optIn),
    round2(round2(600 * (2 / 3)) * 0.6),
    "payout recomputes with the opt-in",
  );
  eq(
    isDefaultLineState({ included: true, override: null, note: null, includedLineItems: ["x"] }),
    false,
    "an opt-in persists (not default)",
  );
  eq(
    includedLineItemSet(optIn).has(payLineItemKey(mixed, 1)),
    true,
    "includedLineItemSet reads the state",
  );
  // CSV: partial flag + tags for the mixed invoice.
  const mixedRows = payoutDetailCsvRows(
    [
      {
        clientId: 9,
        clientName: "Mixed",
        tier: "4x",
        splitPct: 0.6,
        payout: mixedLine.payout,
        sources: [mixed],
      },
    ],
    new Map(),
  );
  const mcols = PAYOUT_DETAIL_CSV_COLUMNS;
  const mget = (row: (string | number)[], label: string) =>
    row[mcols.indexOf(label as (typeof mcols)[number])];
  eq(
    mget(mixedRows[0], "Invoice incl."),
    "partial",
    "auto-partial invoice (excluded JYF line) reads 'partial'",
  );
  eq(
    String(mget(mixedRows[0], "Line items")).includes("[not in pay]"),
    true,
    "auto-excluded line tagged in CSV",
  );
  const kRows = payoutDetailCsvRows(
    [
      {
        clientId: 5,
        clientName: "Kendrick",
        tier: "4x",
        splitPct: 0.6,
        payout: kLine.payout,
        sources: kLine.sources,
      },
    ],
    new Map(),
  );
  eq(
    String(mget(kRows[0], "Line items")).includes("[credit]"),
    true,
    "counted credit line tagged [credit] in CSV",
  );
}

console.log("[13d] pay stub model (mentor-facing dispositions + totals)");
{
  const src = (
    over: Partial<import("../lib/pay.js").PayLineSource>,
  ): import("../lib/pay.js").PayLineSource => {
    const base = {
      invoiceId: 4147,
      invoiceNumber: "4147",
      serviceDate: "2026-06-10",
      serviceMonth: "2026-06",
      invoiceDay: 10,
      slice: "this-month" as const,
      billed: 425,
      collected: 425,
      elapsedFraction: 1 / 3,
      recognized: 425 * (2 / 3),
      tier: "4x",
      payments: [],
      lineItems: [
        {
          item: "MN Subscription | (4x Month) Zoom Meetings (Harry Shenk) ($425)",
          amount: 425,
          status: "included" as const,
        },
      ],
      ...over,
    };
    return { ...base, eligibleBilled: over.eligibleBilled ?? base.billed };
  };
  // Josh-style: MN charge + a refund credit the engine auto-includes (reduces),
  // which the REVIEWER kicks out — the stub must say "does not reduce your pay".
  const joshSrc = src({
    invoiceId: 900,
    invoiceNumber: "900",
    billed: 250,
    eligibleBilled: 250,
    recognized: 250 * (2 / 3),
    lineItems: [
      {
        item: "MN Subscription | (4x Month) Zoom Meetings (Harry Shenk) ($425)",
        amount: 425,
        status: "included",
      },
      { item: "Credit for previous payment", amount: -175, status: "credit" },
    ],
  });
  const mkLine = (
    over: Partial<import("../lib/pay.js").PayMenteeLine>,
  ): import("../lib/pay.js").PayMenteeLine => ({
    clientId: 1,
    clientName: "Josh Lehman",
    coachId: 900,
    billed: 250,
    collected: 250,
    invoiceDay: 10,
    recognizedThis: round2(250 * (2 / 3)),
    rolloverPrev: 0,
    earned: round2(250 * (2 / 3)),
    splitPct: 0.6,
    payout: round2(round2(250 * (2 / 3)) * 0.6),
    tier: "4x",
    sources: [joshSrc],
    ...over,
  });
  const josh = mkLine({});
  const plain = mkLine({
    clientId: 2,
    clientName: "Myles Miller",
    sources: [src({ invoiceId: 4135, invoiceNumber: "4135" })],
    billed: 425,
    earned: round2(425 * (2 / 3)),
    recognizedThis: round2(425 * (2 / 3)),
    payout: round2(round2(425 * (2 / 3)) * 0.6),
  });
  const creditOut: BuildLineState = {
    included: true,
    override: null,
    note: "refund shouldn't hit Harry",
    excludedLineItems: [payLineItemKey(joshSrc, 1)],
  };
  const model = buildPayStubModel({
    coachName: "Harry Shenk",
    ym: "2026-06",
    splitPct: 0.6,
    status: "draft",
    lines: [josh, plain],
    states: new Map([[1, creditOut]]),
    monthNote: "June payout",
    generatedOn: "2026-07-17",
  });
  eq(model.approved, false, "draft build -> review copy");
  eq(model.monthLabel, "June 2026", "long month label");
  const jr = model.rows.find((r) => r.name === "Josh Lehman")!;
  eq(
    jr.invoices[0].items[1].disposition,
    "credit-out",
    "reviewer-excluded credit reads credit-out (does NOT reduce pay)",
  );
  eq(jr.invoices[0].items[0].disposition, "counted", "MN line reads counted");
  eq(jr.invoices[0].counts, 425, "invoice counts $425 once the credit is kicked out");
  eq(jr.earned, round2(425 * (2 / 3)), "earned recomputed from the surviving basis");
  eq(jr.payout, round2(round2(425 * (2 / 3)) * 0.6), "payout follows the review");
  eq(jr.adjusted, true, "credit-out marks the line adjusted/reviewed");
  const mr = model.rows.find((r) => r.name === "Myles Miller")!;
  eq(mr.adjusted, false, "untouched line is not flagged");
  eq(model.totals.payout, round2(jr.payout + mr.payout), "stub total = Σ effective payouts");
  eq(
    model.totals.delta,
    round2(model.totals.payout - model.totals.enginePayout),
    "delta = effective − engine",
  );
  eq(model.totals.adjustedCount, 1, "one adjusted line counted");
  // credit COUNTED (default) reads credit-counted; excluded line-level states.
  const model2 = buildPayStubModel({
    coachName: "Harry Shenk",
    ym: "2026-06",
    splitPct: 0.6,
    status: "approved",
    lines: [josh, plain],
    states: new Map([[2, { included: false, override: null, note: "no-show month" }]]),
    generatedOn: "2026-07-17",
  });
  eq(model2.approved, true, "approved build -> final stub");
  eq(
    model2.rows.find((r) => r.name === "Josh Lehman")!.invoices[0].items[1].disposition,
    "credit-counted",
    "default credit reads credit-counted",
  );
  const mx = model2.rows.find((r) => r.name === "Myles Miller")!;
  eq(mx.excluded, true, "line-level exclusion surfaces");
  eq(mx.payout, 0, "excluded line pays 0 on the stub");
  eq(model2.totals.menteeCount, 1, "excluded mentee not counted");
  // HTML smoke: renders, carries the key transparency string + watermark rules.
  const html = payStubHtml(model);
  eq(
    html.includes("does not reduce your pay"),
    true,
    "stub HTML carries the credit-out explanation",
  );
  eq(html.includes("REVIEW COPY"), true, "draft stub is watermarked/badged");
  eq(payStubHtml(model2).includes("APPROVED PAY STUB"), true, "approved stub badged");
  eq(html.includes("<script"), false, "no scripts in the stub document");
  eq(model.pieces.length, 0, "no piece work on the stub by default");
  eq(
    model.totals.payout,
    model.totals.linePayout,
    "without piece work, payout == mentee-line payout",
  );

  // Piece work on a MENTOR stub: adds to the check and prints its own row.
  const pieceModel = buildPayStubModel({
    coachName: "Harry Shenk",
    ym: "2026-06",
    splitPct: 0.6,
    status: "approved",
    lines: [josh, plain],
    states: new Map(),
    generatedOn: "2026-07-25",
    pieces: [{ date: null, label: "New mentee onboarded", qty: 8, unitRate: 25 }],
  });
  eq(pieceModel.piecesTotal, 200, "mentor stub carries the piece-work total");
  eq(
    pieceModel.totals.payout,
    round2(pieceModel.totals.linePayout + 200),
    "piece work is added to the mentor's check",
  );
  const pieceHtml = payStubHtml(pieceModel);
  eq(
    pieceHtml.includes("New mentee onboarded"),
    true,
    "piece-work item printed on the mentor stub",
  );
  eq(pieceHtml.includes("piece work"), true, "piece-work row tagged on the mentor stub");
  eq(pieceHtml.includes("<script"), false, "no scripts in the piece-work mentor stub");
}

console.log(
  "[13e] adversarial-review regressions (empty line items, refunds, tier stability, canceled attribution)",
);
{
  const TPL_4X = "MN Subscription | (4x Month) Zoom Meetings";
  const cfg = parsePayGroupsConfig(
    JSON.stringify({
      groups: [{ id: "mentors", name: "Mentors", templateNames: [TPL_4X], coachIds: [] }],
    }),
  );
  const liPred = lineItemEligibleForGroup(cfg, MENTORS_GROUP_ID)!;
  const MN = "MN Subscription | (4x Month) Zoom Meetings (Harry Shenk) ($425)";
  const inv = (
    clientId: number,
    serviceDate: string,
    billed: number,
    items: { item: string; amount: number }[],
    id: number,
  ): PayInvoiceInput => ({
    clientId,
    serviceDate,
    billed,
    collected: billed,
    invoiceId: id,
    invoiceNumber: String(id),
    lineItems: items,
  });
  const baseIn = {
    coachName: () => "Harry",
    clientName: (id: number) => `C${id}`,
    payEligible: payEligibleForGroup(cfg, MENTORS_GROUP_ID)!,
    payEligibleLineItem: liPred,
  };
  const engLive: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 900,
      startDate: "2024-01-01",
      endDate: null,
      isCanceled: false,
      name: TPL_4X,
    },
  ];

  // (1) EMPTY line items in liMode -> legacy per-invoice fallback (engagement-
  //     gated, full billed basis) instead of silently dropping real revenue.
  const rEmpty = computePayReport({
    ym: "2026-04",
    ...baseIn,
    engagements: engLive,
    invoices: [inv(1, "2026-04-10", 425, [], 1)],
    primaryCoachOf: () => 900,
  });
  const eLine = rEmpty.mentors[0]?.lines[0];
  eq(eLine?.billed ?? 0, 425, "no-line-items invoice still pays via the legacy fallback");
  eq(rEmpty.excludedBilled, 0, "…and is NOT dumped into excludedBilled");
  // Without engagement coverage it stays excluded (auditable), as legacy did.
  const rEmptyNoCov = computePayReport({
    ym: "2026-04",
    ...baseIn,
    engagements: [],
    invoices: [inv(1, "2026-04-10", 425, [], 1)],
    primaryCoachOf: () => 900,
  });
  eq(
    rEmptyNoCov.excludedBilled,
    425,
    "no-line-items + no coverage -> excludedBilled (unchanged from legacy)",
  );

  // (2) A matched REFUND invoice nets against the month; the line clamps at $0.
  //     Charge +425 day 10 (recognizes 283.33) + refund −425 day 20 (recognizes
  //     −141.67 this month, −283.33 next) -> April earned 141.67, payout 85;
  //     May earned = 283.33 rollover − 283.33 refund rollover = 0, payout 0.
  const refundInvs = [
    inv(1, "2026-04-10", 425, [{ item: MN, amount: 425 }], 11),
    inv(1, "2026-04-20", -425, [{ item: MN, amount: -425 }], 12),
  ];
  const rApr = computePayReport({
    ym: "2026-04",
    ...baseIn,
    engagements: engLive,
    invoices: refundInvs,
    primaryCoachOf: () => 900,
  });
  const rMay = computePayReport({
    ym: "2026-05",
    ...baseIn,
    engagements: engLive,
    invoices: refundInvs,
    primaryCoachOf: () => 900,
  });
  const aprLine = rApr.mentors[0].lines[0];
  eq(aprLine.sources.length, 2, "the refund invoice EMITS a source (visible + reviewable)");
  eq(aprLine.earned, round2(425 * (2 / 3) - 425 * (1 / 3)), "April nets charge minus refund");
  const mayLine = rMay.mentors[0]?.lines[0];
  eq(
    mayLine?.earned ?? 0,
    round2(425 * (1 / 3) - 425 * (2 / 3)),
    "May nets negative (refund rollover exceeds charge rollover)",
  );
  eq(mayLine?.payout ?? 0, 0, "…and pays $0, never negative");
  const life = round2((rApr.mentors[0]?.payout ?? 0) + (rMay.mentors[0]?.payout ?? 0));
  eq(life, 85, "lifetime payout = 60% x April's net recognized (no phantom $255)");

  // (3) LEGACY tier labels are stable again (first-processed wins, as before the
  //     diff); invoice-truth still relabels to the LATEST invoice's tier.
  const tierInvs = [
    inv(1, "2026-03-09", 425, [{ item: MN, amount: 425 }], 21),
    inv(
      1,
      "2026-04-09",
      265,
      [{ item: "MN Subscription | (2x Month) Zoom Meetings (Harry Shenk) ($265)", amount: 265 }],
      22,
    ),
  ];
  const tierEngs: PayEngagementInput[] = [
    {
      clientId: 1,
      coachId: 900,
      startDate: "2024-01-01",
      endDate: "2026-04-01",
      isCanceled: false,
      name: TPL_4X,
    },
    {
      clientId: 1,
      coachId: 900,
      startDate: "2026-04-01",
      endDate: null,
      isCanceled: false,
      name: "MN Subscription | (2x Month) Zoom Meetings",
    },
  ];
  const legacyTier = computePayReport({
    ym: "2026-04",
    invoices: tierInvs,
    engagements: tierEngs,
    coachName: () => "Harry",
    clientName: (id) => `C${id}`,
    primaryCoachOf: () => 900,
  });
  eq(
    legacyTier.mentors[0].lines[0].tier,
    "4x",
    "legacy keeps the FIRST-processed tier (pre-diff behavior)",
  );
  const cfg2 = parsePayGroupsConfig(
    JSON.stringify({
      groups: [
        {
          id: "mentors",
          name: "Mentors",
          templateNames: [TPL_4X, "MN Subscription | (2x Month) Zoom Meetings"],
          coachIds: [],
        },
      ],
    }),
  );
  const liTier = computePayReport({
    ym: "2026-04",
    invoices: tierInvs,
    engagements: tierEngs,
    coachName: () => "Harry",
    clientName: (id) => `C${id}`,
    primaryCoachOf: () => 900,
    payEligible: payEligibleForGroup(cfg2, MENTORS_GROUP_ID)!,
    payEligibleLineItem: lineItemEligibleForGroup(cfg2, MENTORS_GROUP_ID)!,
  });
  eq(liTier.mentors[0].lines[0].tier, "2x", "invoice-truth labels with the LATEST invoice's tier");

  // (4) liMode attribution fallback tolerates CANCELED engagements when no owner
  //     is synced (the Brett/Wynn record shape).
  const rCanc = computePayReport({
    ym: "2026-04",
    ...baseIn,
    engagements: [
      {
        clientId: 1,
        coachId: 900,
        startDate: "2025-09-15",
        endDate: null,
        isCanceled: true,
        name: TPL_4X,
      },
    ],
    invoices: [inv(1, "2026-04-19", 425, [{ item: MN, amount: 425 }], 31)],
    primaryCoachOf: () => null,
  });
  eq(
    rCanc.mentors[0]?.coachId ?? null,
    900,
    "no owner + canceled-but-billing engagement still credits its coach",
  );
  eq(rCanc.unassigned.length, 0, "…instead of landing unassigned");
}

console.log("[13f] build-level Split % override (review layer + stub)");
{
  const mkSrc = (): import("../lib/pay.js").PayLineSource => ({
    invoiceId: 1,
    invoiceNumber: "1",
    serviceDate: "2026-06-10",
    serviceMonth: "2026-06",
    invoiceDay: 10,
    slice: "this-month",
    billed: 425,
    eligibleBilled: 425,
    collected: 425,
    elapsedFraction: 1 / 3,
    recognized: 425 * (2 / 3),
    tier: "4x",
    payments: [],
    lineItems: [
      {
        item: "MN Subscription | (4x Month) Zoom Meetings (X) ($425)",
        amount: 425,
        status: "included",
      },
    ],
  });
  const line = {
    clientId: 1,
    clientName: "A",
    coachId: 9,
    billed: 425,
    collected: 425,
    invoiceDay: 10,
    recognizedThis: round2(425 * (2 / 3)),
    rolloverPrev: 0,
    earned: round2(425 * (2 / 3)),
    splitPct: 0.6,
    payout: round2(round2(425 * (2 / 3)) * 0.6),
    tier: "4x",
    sources: [mkSrc()],
  } as import("../lib/pay.js").PayMenteeLine;

  eq(effectiveLineTotal(line, DEFAULT_LINE_STATE), line.payout, "no override -> engine payout");
  eq(
    effectiveLineTotal(line, DEFAULT_LINE_STATE, 0.5),
    round2(round2(425 * (2 / 3)) * 0.5),
    "split override reprices the line (engine earned x 50%)",
  );
  eq(
    effectiveLineTotal(line, { included: true, override: 100, note: null }, 0.5),
    100,
    "a per-line $ override still beats the split override",
  );
  eq(
    effectiveLineTotal(line, { included: false, override: null, note: null }, 0.5),
    0,
    "a line exclusion still zeroes it",
  );
  // Split override composes with line-item flips (recompute basis, then x split).
  const drop: BuildLineState = {
    included: true,
    override: null,
    note: null,
    excludedInvoices: ["id:1"],
  };
  eq(payoutAfterExclusions(line, drop, 0.5), 0, "override + whole-invoice drop -> $0");
  const sm = summarizeBuild([line], new Map(), 0.5);
  eq(sm.builtTotal, round2(round2(425 * (2 / 3)) * 0.5), "builtTotal honors the split override");
  eq(sm.computedTotal, line.payout, "computedTotal stays the raw engine number");
  // CSV: Split cell discloses both; effective payout uses the override.
  const rows = payoutDetailCsvRows([line], new Map(), 0.5);
  const cc = PAYOUT_DETAIL_CSV_COLUMNS;
  const g = (row: (string | number)[], label: string) =>
    row[cc.indexOf(label as (typeof cc)[number])];
  eq(g(rows[0], "Split"), "50% (engine 60%)", "CSV Split cell discloses the override");
  eq(
    g(rows[0], "Effective payout"),
    round2(round2(425 * (2 / 3)) * 0.5),
    "CSV effective payout uses the override",
  );
  // Stub: effective rate + disclosure flag; totals reprice.
  const model = buildPayStubModel({
    coachName: "H",
    ym: "2026-06",
    splitPct: 0.6,
    splitOverride: 0.5,
    status: "approved",
    lines: [line],
    states: new Map(),
    generatedOn: "2026-07-20",
  });
  eq(model.splitPct, 0.5, "stub shows the effective rate");
  eq(model.splitAdjusted, true, "stub flags the adjustment");
  eq(model.totals.payout, round2(round2(425 * (2 / 3)) * 0.5), "stub total repriced");
  eq(
    payStubHtml(model).includes("set by HJG for this month"),
    true,
    "stub HTML discloses the adjusted rate",
  );
}

console.log("[13g] hourly (timesheet) staff pay math + stub");
{
  const entries = [
    { date: "2026-07-02", label: "Admin", hours: 3.5 },
    { date: null, label: "JYF supervision", hours: 10 },
    { date: "2026-07-09", label: "", hours: 0 }, // blank editor row -> dropped
    { date: null, label: "Zero-hour noted line", hours: 0 }, // kept (has a label)
  ];
  const clean = normalizeEntries(entries);
  eq(clean.length, 3, "blank rows dropped, noted zero-hour lines kept");
  eq(hoursTotal(clean), 13.5, "hours total");
  eq(hourlyTotal(clean, 22), 297, "13.5h x $22 = $297.00");
  eq(hourlyTotal(clean, 22, 25), 322, "adjustment adds on top");
  eq(hourlyTotal(clean, 22, -47), 250, "negative adjustment subtracts");
  eq(hourlyTotal([], 22), 0, "empty sheet pays $0");
  // jsonb parse defensiveness
  eq(
    parseEntries('[{"date":"2026-07-02","label":"A","hours":"2.5"}]')[0].hours,
    2.5,
    "string hours coerced",
  );
  eq(parseEntries("garbage").length, 0, "garbage json -> empty");
  eq(parseEntries(null).length, 0, "null -> empty");
  // stub model + html
  const model = buildHourlyStubModel({
    staffName: "Dave Troyer",
    ym: "2026-07",
    rate: 22,
    entries,
    adjustment: 25,
    adjustmentNote: "July bonus",
    notes: "Thanks for covering the extra JYF calls.",
    status: "draft",
    generatedOn: "2026-07-21",
  });
  eq(model.hours, 13.5, "model hours");
  eq(model.base, 297, "model base = hours x rate");
  eq(model.total, 322, "model total includes adjustment");
  eq(model.monthLabel, "July 2026", "long month label");
  const html = hourlyStubHtml(model);
  eq(html.includes("REVIEW COPY"), true, "draft hourly stub watermarked/badged");
  eq(html.includes("July bonus"), true, "adjustment note printed");
  eq(html.includes("Dave Troyer"), true, "staff name printed");
  eq(html.includes("<script"), false, "no scripts in the stub document");
  const finalHtml = hourlyStubHtml(
    buildHourlyStubModel({
      ...{
        staffName: "Dave Troyer",
        ym: "2026-07",
        rate: 22,
        entries,
        generatedOn: "2026-07-21",
      },
      status: "approved",
    }),
  );
  eq(finalHtml.includes("APPROVED PAY STUB"), true, "approved hourly stub badged");

  // ---- PER-LINE RATE (2026-07-25): some work bills above the standing rate ----
  eq(
    entryRate({ date: null, label: "a", hours: 1 }, 22),
    22,
    "no per-line rate -> the period default",
  );
  eq(
    entryRate({ date: null, label: "a", hours: 1, rate: null }, 22),
    22,
    "explicit null -> the period default",
  );
  eq(entryRate({ date: null, label: "a", hours: 1, rate: 40 }, 22), 40, "per-line rate wins");
  eq(
    entryRate({ date: null, label: "a", hours: 1, rate: 0 }, 22),
    0,
    "an explicit $0 line rate is honored",
  );
  eq(
    entryRate({ date: null, label: "a", hours: 1, rate: -5 }, 22),
    22,
    "a negative line rate falls back to the default",
  );
  eq(entryAmount({ date: null, label: "a", hours: 2.5, rate: 40 }, 22), 100, "2.5h x $40 = $100");
  const mixed = [
    { date: null, label: "Admin", hours: 10 }, // default $22 -> 220
    { date: null, label: "Training delivery", hours: 5, rate: 40 }, // 200
  ];
  eq(laborTotal(mixed, 22), 420, "mixed-rate sheet: 10h@22 + 5h@40 = $420");
  eq(hoursTotal(mixed), 15, "hours still total across mixed rates");
  eq(hasCustomRates(mixed, 22), true, "mixed sheet flagged as having custom rates");
  eq(hasCustomRates(clean, 22), false, "single-rate sheet is not flagged");
  // Back-compat: a sheet with no per-line rates pays exactly what it always did.
  eq(laborTotal(clean, 22), 297, "no per-line rates -> identical to hours x rate");
  eq(
    parseEntries('[{"label":"A","hours":2}]')[0].rate,
    null,
    "pre-2026-07-25 rows read back with rate null",
  );
  eq(
    parseEntries('[{"label":"A","hours":2,"rate":"37.5"}]')[0].rate,
    37.5,
    "string per-line rate coerced",
  );

  // ---- PIECE WORK: Dave Troyer's real case — $25 per new mentee, 8 in June ----
  const dave = [{ date: null, label: "New mentee onboarded", qty: 8, unitRate: 25 }];
  eq(pieceAmount(dave[0]), 200, "8 new mentees x $25 = $200");
  eq(piecesTotal(dave), 200, "piece-work total");
  eq(piecesQty(dave), 8, "piece-work unit count");
  eq(piecesTotal([]), 0, "no piece work -> $0");
  eq(
    normalizePieces([{ date: null, label: "", qty: 0, unitRate: 0 }, ...dave]).length,
    1,
    "blank piece rows dropped",
  );
  eq(
    normalizePieces([{ date: null, label: "0 new mentees", qty: 0, unitRate: 25 }]).length,
    1,
    "a deliberate zero-quantity noted line is kept",
  );
  eq(
    piecesTotal([{ date: null, label: "Clawback", qty: -2, unitRate: 25 }]),
    -50,
    "negative quantity claws back",
  );
  eq(parsePieces('[{"label":"X","qty":"3","unitRate":"10"}]')[0].qty, 3, "string qty coerced");
  eq(
    parsePieces('[{"label":"X","qty":3,"unit_rate":10}]')[0].unitRate,
    10,
    "snake_case unit_rate tolerated",
  );
  eq(parsePieces("garbage").length, 0, "garbage piece json -> empty");
  eq(parsePieces(null).length, 0, "null piece json -> empty");
  // Piece work rides on top of hours and the adjustment.
  eq(hourlyTotal(clean, 22, 0, dave), 497, "hours ($297) + piece work ($200)");
  eq(hourlyTotal(clean, 22, 25, dave), 522, "hours + piece work + adjustment");
  eq(hourlyTotal([], 0, 0, dave), 200, "piece-work-only period still pays");

  const daveModel = buildHourlyStubModel({
    staffName: "Dave Troyer",
    ym: "2026-06",
    rate: 22,
    entries: mixed,
    pieces: dave,
    status: "approved",
    generatedOn: "2026-07-25",
  });
  eq(daveModel.base, 420, "stub base uses per-line rates");
  eq(daveModel.piecesTotal, 200, "stub carries the piece-work total");
  eq(daveModel.piecesQty, 8, "stub carries the piece-work unit count");
  eq(daveModel.mixedRates, true, "stub knows rates vary -> renders the Rate column");
  eq(daveModel.total, 620, "stub total = labor $420 + piece work $200");
  const daveHtml = hourlyStubHtml(daveModel);
  eq(daveHtml.includes("New mentee onboarded"), true, "piece-work item printed on the stub");
  eq(daveHtml.includes("Piece work"), true, "piece-work section labelled");
  eq(daveHtml.includes("<th>Rate</th>"), true, "Rate column appears when rates vary");
  eq(
    hourlyStubHtml(model).includes("<th>Rate</th>"),
    false,
    "no Rate column on a single-rate stub",
  );
  eq(daveHtml.includes("<script"), false, "no scripts in the piece-work stub");
}

console.log("[13h] payment-run scheduling (default service month + month completion)");
{
  eq(prevYm("2026-07"), "2026-06", "prevYm mid-year");
  eq(prevYm("2026-01"), "2025-12", "prevYm across the year boundary");
  // The user's exact scenario: today is July 2026, nothing marked paid yet →
  // the builder opens on June.
  eq(defaultServiceMonth("2026-07", []), "2026-06", "no payments recorded → previous month (June)");
  eq(defaultServiceMonth("2026-07", ["2026-05", "2026-06"]), "2026-06", "newest paid month wins");
  eq(defaultServiceMonth("2026-07", ["2026-06", "2026-05"]), "2026-06", "order-independent");
  eq(defaultServiceMonth("2026-07", ["garbage", ""]), "2026-06", "malformed paid months ignored");
  eq(defaultServiceMonth("2026-01", []), "2025-12", "fallback handles the year boundary");

  const mm = [
    { coachId: 1, ym: "2026-06" },
    { coachId: 2, ym: "2026-06" },
    { coachId: 1, ym: "2026-06" }, // duplicate — must not double-count
    { coachId: 1, ym: "2026-05" },
    { coachId: 3, ym: "not-a-month" }, // dropped
  ];
  const paidSet = new Set(["1|2026-06", "1|2026-05"]);
  const prog = monthPayProgress(mm, (c, m) => paidSet.has(`${c}|${m}`));
  eq(prog.length, 2, "two valid months");
  eq(prog[0].ym, "2026-06", "newest month first");
  eq(prog[0].paid, 1, "June: one of two mentors paid");
  eq(prog[0].total, 2, "June: duplicate mentor-month deduped");
  eq(prog[0].complete, false, "June incomplete");
  eq(prog[0].unpaidCoachIds.join(","), "2", "June: coach 2 still unpaid");
  eq(prog[1].ym, "2026-05", "May second");
  eq(prog[1].complete, true, "May complete (its only mentor is paid)");
}

console.log("[25] user permissions — tab resolution (lib/permissions)");
{
  const all = APP_TAB_KEYS.length;
  eq(resolveAllowedTabs(null).size, all, "no app_users row → ALL tabs (today's behavior)");
  eq(resolveAllowedTabs(undefined).size, all, "undefined record → ALL tabs");
  eq(
    resolveAllowedTabs({ role: "admin", allowedTabs: ["metrics"], isActive: true }).size,
    all,
    "admin always sees everything, whatever the list says",
  );
  eq(
    resolveAllowedTabs({ role: "admin", allowedTabs: null, isActive: false }).size,
    all,
    "even an inactive admin keeps access (can't lock the owner out)",
  );
  const staffPick = resolveAllowedTabs({
    role: "staff",
    allowedTabs: ["paystaff", "timeclock", "bogus"],
    isActive: true,
  });
  eq(staffPick.size, 2, "explicit list is exact; unknown keys dropped");
  eq(staffPick.has("paystaff") && staffPick.has("timeclock"), true, "explicit tabs kept");
  eq(
    resolveAllowedTabs({ role: "staff", allowedTabs: null, isActive: true }).size,
    all,
    "staff role default = all tabs",
  );
  eq(
    resolveAllowedTabs({ role: "staff", allowedTabs: [], isActive: true }).size,
    all,
    "staff empty list fails OPEN (no lockout)",
  );
  eq(
    resolveAllowedTabs({ role: "mentor", allowedTabs: null, isActive: true }).size,
    0,
    "mentor role default = nothing yet",
  );
  eq(
    resolveAllowedTabs({ role: "mentor", allowedTabs: [], isActive: true }).size,
    0,
    "mentor empty list = nothing",
  );
  eq(
    resolveAllowedTabs({ role: "mentor", allowedTabs: ["timeclock"], isActive: true }).has(
      "timeclock",
    ),
    true,
    "mentor with a granted tab sees it",
  );
  eq(
    resolveAllowedTabs({ role: "staff", allowedTabs: ["metrics"], isActive: false }).size,
    0,
    "inactive non-admin → no tabs",
  );
  eq(normalizeRole("weird"), "staff", "unknown role normalizes to staff");
  eq(DEFAULT_ROLE_TABS.mentor.length, 0, "mentor default set is empty (bones)");
}

console.log("[26] Update-Mentee transition options (parse/serialize)");
{
  eq(
    parseTransitionOptions(null).join("|"),
    DEFAULT_TRANSITION_OPTIONS.join("|"),
    "null → seed defaults",
  );
  eq(
    parseTransitionOptions("not json").join("|"),
    DEFAULT_TRANSITION_OPTIONS.join("|"),
    "garbage → seed defaults",
  );
  eq(
    parseTransitionOptions("[]").join("|"),
    DEFAULT_TRANSITION_OPTIONS.join("|"),
    "empty list → seed defaults (dropdown never empty)",
  );
  eq(
    parseTransitionOptions('["A"," B ","A","",42]').join("|"),
    "A|B|42",
    "trim, dedupe, drop blanks, stringify",
  );
  eq(serializeTransitionOptions([" X ", "X", "", "Y"]), '["X","Y"]', "serialize trims + dedupes");
  const roundTrip = parseTransitionOptions(serializeTransitionOptions(DEFAULT_TRANSITION_OPTIONS));
  eq(roundTrip.join("|"), DEFAULT_TRANSITION_OPTIONS.join("|"), "round-trip stable");
  eq(DEFAULT_TRANSITION_OPTIONS[0], "Jumpstart Your Freedom", "seed order preserved (user's list)");
  eq(DEFAULT_TRANSITION_OPTIONS.length, 7, "seven seeded options");
}

console.log("[14] meetings to freedom (all 1-on-1 meetings per mentee, by outcome)");
{
  const mt = (date: string, isGroup = false) => ({ date, isGroup });
  const base = { mentor: "Harry", handStatus: null, effectiveStatus: null, caStatus: null };
  const mentees: FreedomMenteeInput[] = [
    {
      // Hand-set graduated: every 1-on-1 counts, whatever the date; group excluded.
      ...base,
      id: "a",
      clientId: 1,
      name: "Alice",
      handStatus: "graduated",
      effectiveStatus: "graduated",
      meetings: [
        mt("2026-01-15"),
        mt("2026-02-10"),
        mt("2026-03-10", true),
        mt("2026-04-10"),
        mt("2026-07-15"),
      ],
    },
    {
      // Notion says graduated, nobody confirmed it.
      ...base,
      id: "b",
      clientId: 2,
      name: "Bob",
      effectiveStatus: "graduated",
      meetings: [mt("2026-03-05"), mt("2026-04-05")],
    },
    {
      // Fired counts as Quit and keeps its exact status.
      ...base,
      id: "c",
      clientId: 3,
      name: "Cara",
      handStatus: "fired",
      effectiveStatus: "fired",
      meetings: [mt("2026-03-01")],
    },
    {
      // Only CoachAccountable's guess.
      ...base,
      id: "d",
      clientId: 4,
      name: "Dan",
      caStatus: "active",
      meetings: [mt("2026-05-01"), mt("2026-05-08"), mt("2026-05-15")],
    },
    {
      // No status anywhere and CA shows inactive -> needs a status.
      ...base,
      id: "e",
      clientId: 5,
      name: "Eve",
      caStatus: "inactive",
      meetings: [mt("2026-02-01"), mt("2026-02-08")],
    },
    // Graduated but only group sessions -> no 1-on-1 meeting, not measured.
    {
      ...base,
      id: "f",
      clientId: 6,
      name: "Finn",
      handStatus: "graduated",
      effectiveStatus: "graduated",
      meetings: [mt("2026-02-01", true)],
    },
    // IMN sits outside the funnel -> left out entirely.
    {
      ...base,
      id: "g",
      clientId: 7,
      name: "Gus",
      effectiveStatus: "imn",
      meetings: [mt("2026-02-01")],
    },
  ];

  const rep = computeMeetingsToFreedom(mentees);
  eq(rep.n, 5, "five measured mentees (Finn has no 1-on-1, Gus is IMN)");
  eq(rep.noMeetings, 1, "Finn counted as no 1-on-1 meetings");
  eq(rep.rows[0].name, "Alice", "rows sorted by meetings desc");
  eq(rep.rows[0].meetings, 4, "Alice: all four 1-on-1s count, no date window; group excluded");
  eq(rep.rows[0].firstMeeting, "2026-01-15", "first meeting");
  eq(rep.rows[0].lastMeeting, "2026-07-15", "last meeting");
  eq(rep.byOutcome.graduated.n, 2, "two graduated (Alice, Bob)");
  eq(rep.byOutcome.graduated.avg, 3, "graduated avg = (4+2)/2");
  eq(rep.byOutcome.graduated.median, 3, "graduated median of [2,4]");
  eq(rep.byOutcome.graduated.min, 2, "graduated min");
  eq(rep.byOutcome.graduated.max, 4, "graduated max");
  eq(rep.byOutcome.quit.n, 1, "fired counts as quit");
  eq(rep.byOutcome.quit.avg, 1, "quit avg");
  eq(rep.byOutcome.active.n, 1, "CA-guess active");
  eq(rep.byOutcome.review.n, 1, "Eve needs a status");
  eq(rep.byOutcome.review.avg, 2, "review avg");
  const row = (id: string) => rep.rows.find((r) => r.id === id)!;
  eq(row("a").confirmed, true, "hand status is confirmed");
  eq(row("b").source, "notion", "Bob's status comes from Notion");
  eq(row("b").confirmed, false, "Notion status is not confirmed");
  eq(row("c").status, "fired", "exact status kept");
  eq(row("c").outcome, "quit", "fired -> quit group");
  eq(row("d").source, "ca", "Dan's status is CA's guess");
  eq(row("e").source, "none", "Eve has no status");
  eq(rep.unconfirmed, 3, "Bob, Dan, Eve unconfirmed");

  // Setting a status by hand moves the mentee and confirms them.
  const rep2 = applyFreedomStatus(rep, "e", "quit");
  eq(rep2.byOutcome.quit.n, 2, "Eve moved to quit");
  eq(rep2.byOutcome.review.n, 0, "nobody left needing a status");
  eq(rep2.byOutcome.quit.avg, 1.5, "quit avg = (1+2)/2");
  eq(rep2.unconfirmed, 2, "Eve now confirmed");
  eq(rep.byOutcome.review.n, 1, "original report untouched");
  const rep3 = applyFreedomStatus(rep2, "b", "graduated");
  eq(rep3.byOutcome.graduated.n, 2, "confirming Bob keeps him graduated");
  eq(rep3.unconfirmed, 1, "Bob confirmed");
  eq(applyFreedomStatus(rep, "a", "imn").n, 4, "setting IMN takes the mentee off the card");

  const dist = freedomDistribution(rep.rows);
  eq(dist[0].label, "1–5", "first bucket");
  eq(dist[0].graduated, 2, "both graduates in 1–5");
  eq(dist[0].quit, 1, "Cara in 1–5");
  eq(
    dist.reduce((s2, d) => s2 + d.graduated + d.quit + d.active + d.review, 0),
    rep.n,
    "every measured mentee lands in one bucket",
  );
  eq(
    freedomDistribution([{ ...rep.rows[0], meetings: 75 }])[7].graduated,
    1,
    "61+ bucket catches large counts",
  );

  eq(computeMeetingsToFreedom([]).n, 0, "empty input -> n 0");
  eq(computeMeetingsToFreedom([]).byOutcome.graduated.avg, null, "empty input -> avg null");
}

console.log("[15] JYF vs Active Mentoring cohort (open engagements by phase, distinct people)");
{
  const engs: CohortEngagementInput[] = [
    // Two distinct people in open JumpStart.
    { clientId: 1, name: "JumpStart Your Freedom", isComplete: false, isCanceled: false },
    { clientId: 2, name: "MN Subscription | (0x Month) JYF", isComplete: false, isCanceled: false },
    // Completed / canceled JumpStarts drop out (client 3 also has an open 4x -> mentoring).
    { clientId: 3, name: "JumpStart Your Freedom", isComplete: true, isCanceled: false },
    { clientId: 3, name: "MN Subscription | (4x Month) ...", isComplete: false, isCanceled: false },
    { clientId: 4, name: "JumpStart Your Freedom", isComplete: false, isCanceled: true },
    // Mentoring tiers (distinct people): 4x x2 (clients 3,5), 2x x1 (client 6), 1x x1 (client 7).
    { clientId: 5, name: "MN Subscription | (4x Month) ...", isComplete: false, isCanceled: false },
    { clientId: 6, name: "MN Subscription | (2x Month) ...", isComplete: false, isCanceled: false },
    { clientId: 7, name: "ONE appointment per month", isComplete: false, isCanceled: false },
    // A second open 4x for client 5 must NOT double-count them.
    { clientId: 5, name: "Every 4 appointments", isComplete: false, isCanceled: false },
    // Non-pipeline tiers ignored.
    { clientId: 8, name: "After Graduation Care", isComplete: false, isCanceled: false },
    { clientId: 9, name: "Mentor Training", isComplete: false, isCanceled: false },
    { clientId: 10, name: "Gain Momentum Group", isComplete: false, isCanceled: false },
  ];
  const c = computeJyfVsMentoring(engs);
  eq(c.jyf, 2, "JYF = distinct open-JumpStart people (clients 1,2; completed/canceled excluded)");
  eq(c.mentoring, 4, "Active Mentoring = distinct people across open 4x/2x/1x (clients 3,5,6,7)");
  eq(c.byTier["4x"], 2, "4x distinct people (clients 3,5; client 5's two 4x count once)");
  eq(c.byTier["2x"], 1, "2x distinct people (client 6)");
  eq(c.byTier["1x"], 1, "1x distinct people (client 7)");
  eq(c.total, 6, "total distinct people in either bucket (1,2,3,5,6,7)");

  const empty = computeJyfVsMentoring([]);
  eq(empty.jyf, 0, "empty -> jyf 0");
  eq(empty.mentoring, 0, "empty -> mentoring 0");
  eq(empty.total, 0, "empty -> total 0");

  // Roster (Export CSV): the same rows, with names, one row per cohort × person.
  const named = (id: number) => ({ clientName: `Person ${id}`, dateClosed: null, endDate: null });
  const asOfEngs: CohortEngagementAsOfInput[] = engs.map((e, i) => ({
    ...e,
    ...named(e.clientId),
    startDate: `2026-01-${String(i + 1).padStart(2, "0")}`,
    dateAdded: `2025-12-${String(i + 1).padStart(2, "0")}`,
  }));
  const roster = jyfVsMentoringRoster(asOfEngs);
  const byCohort = (k: "jyf" | "4x" | "2x" | "1x") => roster.filter((r) => r.cohort === k);
  eq(byCohort("jyf").length, c.jyf, "roster JYF rows = JYF tile");
  eq(byCohort("4x").length, c.byTier["4x"], "roster 4x rows = 4x tile");
  eq(byCohort("2x").length, c.byTier["2x"], "roster 2x rows = 2x tile");
  eq(byCohort("1x").length, c.byTier["1x"], "roster 1x rows = 1x tile");
  eq(
    new Set(roster.map((r) => r.clientId)).size,
    c.total,
    "distinct people across roster rows = pipeline total",
  );
  eq(
    roster.map((r) => r.cohort).join(","),
    "jyf,jyf,4x,4x,2x,1x",
    "roster ordered JYF, 4x, 2x, 1x (then by name)",
  );
  eq(byCohort("jyf")[0].clientName, "Person 1", "roster carries the person's name");
  const five = byCohort("4x").find((r) => r.clientId === 5)!;
  eq(
    five.engagements,
    "MN Subscription | (4x Month) ... / Every 4 appointments",
    "two open engagements in one tier -> one row listing both",
  );
  eq(five.startDate, "2026-01-06", "roster start = earliest start across the person's engagements");
  eq(five.dateAdded, "2025-12-06", "roster added = earliest date_added across them");
  eq(JYF_COHORT_LABELS.jyf, "JumpStart (JYF)", "cohort label for the CSV");
  // As-of roster: a day before client 5's second 4x was created still lists them once.
  const then = jyfVsMentoringRoster(asOfEngs, "2025-12-08");
  eq(then.filter((r) => r.cohort === "4x").length, 2, "as-of roster: 4x people on that day");
  eq(
    then.find((r) => r.clientId === 5)!.engagements,
    "MN Subscription | (4x Month) ...",
    "as-of roster lists only the engagements that existed that day",
  );
  eq(
    jyfVsMentoringRoster(asOfEngs, "2025-11-01").length,
    0,
    "as-of before anything existed -> empty",
  );

  // Drill-down groups (table rows open into people): sizes equal the tiles.
  const g = jyfGroupMembers(roster);
  eq(g.jyf.length, c.jyf, "drill-down JYF people = JYF tile");
  eq(g.mentoring.length, c.mentoring, "drill-down Active Mentoring people = distinct headline");
  eq(g["4x"].length, c.byTier["4x"], "drill-down 4x people = 4x tile");
  eq(g["2x"].length, c.byTier["2x"], "drill-down 2x people = 2x tile");
  eq(g["1x"].length, c.byTier["1x"], "drill-down 1x people = 1x tile");
  eq(g.total.length, c.total, "drill-down Total people = pipeline total");
  eq(
    g.mentoring.map((m) => m.clientName).join(","),
    "Person 3,Person 5,Person 6,Person 7",
    "drill-down members sorted by name",
  );
  // A person in two cohorts is one member of Total, listing both cohorts.
  const twoCohorts = jyfGroupMembers([
    {
      cohort: "jyf",
      clientId: 1,
      clientName: "A",
      engagements: "JYF",
      startDate: "2026-02-01",
      dateAdded: null,
    },
    {
      cohort: "4x",
      clientId: 1,
      clientName: "A",
      engagements: "4x plan",
      startDate: "2026-01-01",
      dateAdded: null,
    },
  ]);
  eq(twoCohorts.total.length, 1, "person in JYF and 4x -> one Total member");
  eq(
    twoCohorts.total[0].cohorts.join(","),
    "jyf,4x",
    "their cohorts are both listed, in card order",
  );
  eq(twoCohorts.total[0].engagements, "JYF / 4x plan", "their engagements are both listed");
  eq(twoCohorts.total[0].startDate, "2026-01-01", "Total member start = earliest across cohorts");
  // Compare: joined / left by client ID.
  const dm = diffMembers(g["4x"], jyfGroupMembers(then)["4x"]);
  eq(dm.joined.size, 0, "no new 4x people between 2025-12-08 and today in the fixture");
  eq(
    diffMembers(g.jyf, []).joined.size,
    g.jyf.length,
    "everyone is new against an empty earlier day",
  );
  eq(diffMembers([], g.jyf).left.length, g.jyf.length, "everyone left against an empty today");
}

console.log("[15b] JYF cohort settings — per-engagement-name overrides (the ⚙ on §005)");
{
  // Auto (no overrides) reads the wording, exactly like before.
  eq(autoJyfCohort("MN Subscription | (0x Month) JYF"), "jyf", "auto: 0x / JYF wording -> JYF");
  eq(
    autoJyfCohort("IMN Subscription | JYF intro"),
    "jyf",
    "auto: an IMN name with JYF wording reads as JYF",
  );
  eq(autoJyfCohort("MN Subscription | (4x Month) ..."), "4x", "auto: 4x");
  eq(autoJyfCohort("Every 2 appointments"), "2x", "auto: 2x");
  eq(autoJyfCohort("After Graduation Care"), null, "auto: non-pipeline -> not counted");
  eq(resolveJyfCohort("IMN Subscription | JYF intro"), "jyf", "resolve with no overrides = auto");

  // Parse / serialize round-trip; keys normalize; junk is dropped.
  const parsed = parseJyfCohortOverrides(
    '{"byName":{"  IMN Subscription |  JYF intro ":"off","Weird Plan":"4x","Bad":"nope","":"jyf"}}',
  );
  eq(countJyfOverrides(parsed), 2, "parse keeps only valid assignments with a non-empty name");
  eq(parsed.byName["imn subscription | jyf intro"], "off", "parse normalizes the name key");
  eq(parsed.byName["weird plan"], "4x", "parse keeps a cohort override");
  eq(
    serializeJyfCohortOverrides(parsed),
    '{"byName":{"imn subscription | jyf intro":"off","weird plan":"4x"}}',
    "serialize is sorted, normalized JSON",
  );
  eq(countJyfOverrides(parseJyfCohortOverrides("not json")), 0, "malformed JSON -> no overrides");
  eq(countJyfOverrides(parseJyfCohortOverrides(null)), 0, "missing value -> no overrides");
  eq(countJyfOverrides(undefined), 0, "undefined overrides -> 0");

  // resolve: "off" takes a name off the card; a cohort override moves it.
  eq(resolveJyfCohort("IMN Subscription | JYF Intro", parsed), null, "override off -> not counted");
  eq(resolveJyfCohort("Weird  Plan", parsed), "4x", "override 4x -> 4x (whitespace-insensitive)");
  eq(
    resolveJyfCohort("MN Subscription | (2x Month) ...", parsed),
    "2x",
    "untouched names stay auto",
  );

  // setJyfOverride: returns a new object; auto-equal overrides are dropped; null clears.
  let o: JyfCohortOverrides = { byName: {} };
  o = setJyfOverride(o, "IMN Subscription | JYF intro", "off");
  eq(countJyfOverrides(o), 1, "set off -> one override");
  const o2 = setJyfOverride(o, "IMN Subscription | JYF intro", "jyf");
  eq(countJyfOverrides(o2), 0, "setting a name to its auto cohort drops the override");
  eq(countJyfOverrides(o), 1, "setJyfOverride does not mutate its input");
  o = setJyfOverride(o, "After Graduation Care", "off");
  eq(countJyfOverrides(o), 1, "'off' on a name that is auto-off is a no-op");
  o = setJyfOverride(o, "After Graduation Care", "1x");
  eq(countJyfOverrides(o), 2, "a non-pipeline name can be pulled into a tier");
  o = setJyfOverride(o, "After Graduation Care", null);
  eq(countJyfOverrides(o), 1, "null clears an override");

  // The card's math honors the overrides end to end (counts, as-of, roster, groups).
  const engs: CohortEngagementAsOfInput[] = [
    { clientId: 1, name: "JumpStart Your Freedom", isComplete: false, isCanceled: false },
    { clientId: 2, name: "IMN Subscription | JYF intro", isComplete: false, isCanceled: false },
    { clientId: 3, name: "IMN Subscription | JYF intro", isComplete: false, isCanceled: false },
    { clientId: 3, name: "MN Subscription | (4x Month) ...", isComplete: false, isCanceled: false },
    { clientId: 4, name: "After Graduation Care", isComplete: false, isCanceled: false },
    { clientId: 5, name: "IMN Subscription | JYF intro", isComplete: true, isCanceled: false },
  ].map((e, i) => ({
    ...e,
    clientName: `Person ${e.clientId}`,
    dateAdded: `2026-01-0${i + 1}`,
    startDate: null,
    dateClosed: e.isComplete ? "2026-03-01" : null,
    endDate: null,
  }));
  const before = computeJyfVsMentoring(engs);
  eq(before.jyf, 3, "no overrides: the IMN people count as JYF (1,2,3)");
  eq(before.total, 3, "no overrides: total 3");
  const off = setJyfOverride({ byName: {} }, "IMN Subscription | JYF intro", "off");
  const after = computeJyfVsMentoring(engs, off);
  eq(after.jyf, 1, "IMN switched off: JYF = 1 (only the real JumpStart)");
  eq(after.mentoring, 1, "IMN switched off: mentoring unchanged (client 3's 4x)");
  eq(after.total, 2, "IMN switched off: total = clients 1 and 3");
  const moved = setJyfOverride({ byName: {} }, "IMN Subscription | JYF intro", "2x");
  const m2 = computeJyfVsMentoring(engs, moved);
  eq(m2.jyf, 1, "IMN moved to 2x: JYF = 1");
  eq(m2.byTier["2x"], 2, "IMN moved to 2x: 2x = clients 2 and 3");
  eq(m2.mentoring, 2, "IMN moved to 2x: mentoring = distinct 2,3");
  const pulled = setJyfOverride({ byName: {} }, "After Graduation Care", "1x");
  eq(
    computeJyfVsMentoring(engs, pulled).byTier["1x"],
    1,
    "a non-pipeline name pulled into 1x counts",
  );
  // As-of: same overrides on the earlier day, and unknownClose only counts names on the card.
  const asOf = computeJyfVsMentoringAsOf(engs, "2026-02-15", off);
  eq(asOf.jyf, 1, "as-of honors the override too");
  const noClose = engs.map((e) => ({ ...e, dateClosed: null }));
  eq(
    computeJyfVsMentoringAsOf(noClose, "2026-02-15").unknownClose,
    1,
    "auto: a closed IMN with no close date is 'unknown'",
  );
  eq(
    computeJyfVsMentoringAsOf(noClose, "2026-02-15", off).unknownClose,
    0,
    "IMN off: it is no longer an unknown-close on the card",
  );
  // Roster + drill-down follow the same resolution, so the lists still equal the tiles.
  const roster = jyfVsMentoringRoster(engs, undefined, off);
  eq(
    roster.filter((r) => r.cohort === "jyf").length,
    after.jyf,
    "roster JYF rows = JYF tile with overrides",
  );
  eq(jyfGroupMembers(roster).total.length, after.total, "drill-down total = tile with overrides");
  eq(
    roster.some((r) => r.engagements.includes("IMN")),
    false,
    "the switched-off engagement is not in the roster",
  );

  // Settings-dialog rows: one per normalized name, grouped by effective cohort, people counts.
  const rows = jyfEngagementNames(engs, off);
  eq(rows.length, 4, "one row per distinct engagement name");
  const imn = rows.find((r) => r.key === "imn subscription | jyf intro")!;
  eq(imn.name, "IMN Subscription | JYF intro", "row keeps the display spelling");
  eq(imn.auto, "jyf", "row shows what auto would be");
  eq(imn.override, "off", "row shows its override");
  eq(imn.effective, null, "row's effective cohort = not counted");
  eq(imn.openPeople, 2, "open people = distinct clients with it open (2,3; 5 is complete)");
  eq(imn.allPeople, 3, "ever = distinct clients that ever had it (2,3,5)");
  eq(rows[0].key, imn.key, "rows sort by open people, most first");
  const stale = jyfEngagementNames(engs, setJyfOverride({ byName: {} }, "Renamed Plan", "4x"));
  eq(
    stale.some((r) => r.key === "renamed plan" && r.allPeople === 0),
    true,
    "an override with no rows still shows (so it can be cleared)",
  );
  eq(JYF_ASSIGNMENT_LABELS.off, "Not counted", "assignment label for 'off'");
}

console.log("[16] Journeys per-stage colors (gradient interpolation + config resolution)");
{
  // Gradient endpoints are inclusive; the midpoint of 3 black->white steps is grey.
  const g3 = gradientColors("#000000", "#ffffff", 3);
  eq(g3.length, 3, "gradient(3) returns 3 colors");
  eq(g3[0], "#000000", "gradient start = from");
  eq(g3[2], "#ffffff", "gradient end = to");
  eq(g3[1], "#808080", "gradient midpoint of black->white = mid grey");

  const g6 = gradientColors("#e11d48", "#15803d");
  eq(g6.length, STAGE_COUNT, "gradient default length = 6 stages");
  eq(g6[0].toLowerCase(), "#e11d48", "6-step gradient keeps the red endpoint");
  eq(g6[5].toLowerCase(), "#15803d", "6-step gradient keeps the green endpoint");

  // Invalid endpoints fall back to defaults rather than throwing / NaN.
  eq(hexToRgb("nope"), null, "hexToRgb rejects a non-hex string");
  eq(gradientColors("nope", "#15803d").length, 6, "invalid 'from' still yields 6 colors");

  // Gradient mode ignores the explicit colors; custom mode uses them.
  const grad = resolveStageColors({
    mode: "gradient",
    from: "#000000",
    to: "#ffffff",
    colors: ["#111111"],
  });
  eq(grad[0], "#000000", "gradient mode interpolates (ignores colors[])");
  const cust = resolveStageColors({
    mode: "custom",
    from: "#000000",
    to: "#ffffff",
    colors: ["#123456", "#abcdef"],
  });
  eq(cust[0], "#123456", "custom mode uses colors[0]");
  eq(
    cust[2],
    DEFAULT_STAGE_COLORS[2],
    "custom mode fills a missing color from the default palette",
  );

  // Defensive parsing: junk / empty -> a complete, valid default config.
  const def = parseStageColorConfig("not json");
  eq(def.colors.length, 6, "malformed JSON -> 6 default colors");
  eq(stageColorsFromRaw(null).length, 6, "null raw -> 6 default colors");
  const round = parseStageColorConfig(
    JSON.stringify({ mode: "gradient", from: "#aabbcc", to: "#112233", colors: [] }),
  );
  eq(round.mode, "gradient", "round-trip preserves mode");
  eq(round.from, "#aabbcc", "round-trip preserves 'from'");
}

console.log("[17] Margins on Mentoring — per-mentee margin per meeting (computeMenteeMargin)");
{
  // Brian's example (the user's spec): a 4x at $425/month, mentor 60% / HJG 40%.
  const inv = (
    id: number,
    serviceDate: string,
    amount: number,
    collected: number,
    item = "MN Subscription | (4x Month) weekly",
    dueDate: string | null = null,
  ): MarginInvoiceInput => ({
    id,
    invoiceNumber: `#${1000 + id}`,
    serviceDate,
    issuedDate: serviceDate,
    dueDate,
    amount,
    collected,
    lineItems: [{ item, amount }],
    payments:
      collected > 0
        ? [{ datePaid: `${serviceDate} 09:00:00`, amount: collected, method: "Card" }]
        : [],
  });
  const mtg = (
    id: number,
    startRaw: string,
    engagementId: number | null = 1,
  ): MarginMeetingInput => ({
    id,
    name: "Mentoring Call",
    isGroup: false,
    coachName: "Harry",
    engagementId,
    startDate: startRaw.slice(0, 10),
    startRaw,
    countsInEngagement: 1,
  });
  const eng4x: MarginEngagementInput = {
    id: 1,
    name: "MN Subscription | (4x Month) weekly",
    startDate: "2026-06-01",
    endDate: null,
    isComplete: false,
    isCanceled: false,
    nextInvoiceDate: null,
  };
  const today = "2026-09-17";
  const now = "2026-09-17 12:00:00";
  // 12 occurred meetings: 4 in Jun, 4 in Jul, 4 in Aug; 3 upcoming in Sep.
  const meetings: MarginMeetingInput[] = [];
  let mid = 1;
  for (const m of ["06", "07", "08"])
    for (const d of ["03", "10", "17", "24"]) meetings.push(mtg(mid++, `2026-${m}-${d} 10:00:00`));
  for (const d of ["21", "28"]) meetings.push(mtg(mid++, `2026-09-${d} 10:00:00`));
  meetings.push(mtg(mid, "2026-10-05 10:00:00"));

  // Three paid months → $1,275 in, $510 to HJG, 12 meetings → $42.50/meeting, no skew.
  const three = computeMenteeMargin({
    invoices: [
      inv(1, "2026-06-01", 425, 425),
      inv(2, "2026-07-01", 425, 425),
      inv(3, "2026-08-01", 425, 425),
    ],
    meetings,
    engagements: [eng4x],
    today,
    now,
  });
  eq(three.mentorShare, 0.6, "default split: mentor 60%");
  eq(three.hjgShare, 0.4, "default split: HJG 40%");
  eq(three.invoices.issued, 3, "3 mentoring invoices issued");
  eq(three.invoices.paid, 3, "all 3 paid");
  eq(three.money.billed, 1275, "billed $1,275");
  eq(three.money.collected, 1275, "collected $1,275");
  eq(three.money.hjgCollected, 510, "HJG share $510 (40%)");
  eq(three.money.mentorCollected, 765, "mentor share $765 (60%)");
  eq(three.meetings.occurred, 12, "12 meetings occurred");
  eq(three.meetings.upcoming, 3, "3 meetings upcoming (after now)");
  eq(three.meetings.booked, 15, "booked = occurred + upcoming");
  eq(three.meetings.paidFor, 12, "3 paid 4x invoices buy 12 meetings");
  eq(three.meetings.prepaid, 0, "no prepaid gap");
  eq(three.margin.perMeetingDelivered, 42.5, "$510 ÷ 12 = $42.50 per meeting delivered");
  eq(three.margin.perMeetingPaidFor, 42.5, "$510 ÷ 12 paid for = $42.50 (agree)");
  eq(three.money.hjgEarned, 510, "all of HJG's share is earned");
  eq(three.money.hjgDeferred, 0, "nothing deferred");
  eq(three.meetings.credited, 12, "CA credited all 12 occurred meetings");

  // A 4th invoice paid ahead (September) → $680 to HJG but still 12 delivered: the
  // cash-basis figure inflates to $56.67; the entitlement figure holds at $42.50.
  const four = computeMenteeMargin({
    invoices: [
      inv(1, "2026-06-01", 425, 425),
      inv(2, "2026-07-01", 425, 425),
      inv(3, "2026-08-01", 425, 425),
      inv(4, "2026-09-01", 425, 425),
    ],
    meetings,
    engagements: [eng4x],
    today,
    now,
  });
  eq(four.money.hjgCollected, 680, "4 paid months → HJG $680");
  eq(four.meetings.paidFor, 16, "4 paid 4x invoices buy 16 meetings");
  eq(four.meetings.prepaid, 4, "16 paid for − 12 occurred = 4 prepaid (the skew)");
  eq(four.margin.perMeetingDelivered, 56.67, "cash basis $680 ÷ 12 = $56.67 (inflated)");
  eq(four.margin.perMeetingPaidFor, 42.5, "entitlement basis $680 ÷ 16 = $42.50 (steady)");
  eq(four.money.hjgEarned, 510, "earned = $680 × 12/16 = $510");
  eq(four.money.hjgDeferred, 170, "deferred = $680 − $510 = $170 (4 meetings × $42.50)");
  // By month: September has money and no delivered meetings → margin null (the skew is visible).
  eq(four.byMonth.length, 5, "by-month rows: Jun, Jul, Aug, Sep, Oct");
  eq(four.byMonth[0].month, "2026-06", "by-month is oldest first");
  const jun = four.byMonth.find((r) => r.month === "2026-06")!;
  eq(jun.hjgCollected, 170, "Jun HJG share $170");
  eq(jun.meetingsOccurred, 4, "Jun 4 meetings occurred");
  eq(jun.marginPerMeeting, 42.5, "Jun margin per meeting $42.50");
  const sep = four.byMonth.find((r) => r.month === "2026-09")!;
  eq(sep.invoicesPaid, 1, "Sep invoice paid");
  eq(sep.meetingsOccurred, 0, "Sep: no meeting occurred yet");
  eq(sep.meetingsUpcoming, 2, "Sep: 2 upcoming");
  eq(sep.marginPerMeeting, null, "Sep: margin per meeting undefined (prepaid month)");
  const oct = four.byMonth.find((r) => r.month === "2026-10")!;
  eq(oct.invoicesIssued, 0, "Oct: no invoice yet");
  eq(oct.meetingsUpcoming, 1, "Oct: 1 upcoming");

  // Custom split (mentor 50%): HJG keeps 50%.
  const half = computeMenteeMargin({
    invoices: [inv(1, "2026-06-01", 425, 425)],
    meetings: meetings.slice(0, 4),
    engagements: [eng4x],
    today,
    now,
    mentorShare: 0.5,
  });
  eq(half.money.hjgCollected, 212.5, "mentor 50% → HJG $212.50 of $425");
  eq(half.margin.perMeetingDelivered, 53.13, "$212.50 ÷ 4 = $53.13");
  eq(clampShare(1.7), 1, "share clamps to 1");
  eq(clampShare(-2), 0, "share clamps to 0");
  eq(clampShare(NaN), DEFAULT_MENTOR_SHARE, "unparseable share → default");

  // Partial, unpaid, overdue, credit, and non-mentoring invoices.
  const mixed = computeMenteeMargin({
    invoices: [
      inv(1, "2026-06-01", 425, 425),
      inv(2, "2026-07-01", 425, 212.5), // half paid → buys 2 meetings
      inv(3, "2026-08-01", 425, 0, "MN Subscription | (4x Month) weekly", "2026-08-15"), // unpaid + overdue
      inv(4, "2026-09-01", 425, 0, "MN Subscription | (4x Month) weekly", "2026-09-30"), // unpaid, not yet due
      inv(5, "2026-05-01", 1500, 1500, "JumpStart Your Freedom"), // JYF → excluded
      inv(6, "2026-06-15", -50, 0), // credit
    ],
    meetings,
    engagements: [eng4x],
    today,
    now,
  });
  eq(mixed.invoices.issued, 5, "5 mentoring invoices (JYF excluded; the credit counts as issued)");
  eq(mixed.invoices.paid, 1, "1 paid in full");
  eq(mixed.invoices.partial, 1, "1 partial");
  eq(mixed.invoices.unpaid, 2, "2 unpaid");
  eq(mixed.invoices.overdue, 1, "1 overdue (Aug, due 8/15 < today)");
  eq(mixed.invoices.nonMentoring, 1, "1 non-mentoring invoice excluded");
  eq(mixed.money.billed, 1650, "billed = 425×4 − 50 credit (JYF excluded)");
  eq(mixed.money.collected, 637.5, "collected $637.50");
  eq(mixed.money.outstanding, 1012.5, "outstanding = billed − collected");
  eq(mixed.meetings.paidFor, 6, "paid for = 4 (full) + 2 (half)");
  eq(mixed.meetings.overDelivered, 6, "12 occurred − 6 paid for = 6 delivered beyond paid");
  eq(
    mixed.money.hjgEarned,
    mixed.money.hjgCollected,
    "over-delivered → everything collected is earned",
  );
  const jyfRow = mixed.invoiceRows.find((r) => r.id === 5)!;
  eq(jyfRow.tier, "jumpstart", "JYF invoice tier from its line item");
  eq(jyfRow.mentoring, false, "JYF invoice is out of scope");
  eq(jyfRow.meetingsBought, 0, "JYF invoice buys no mentoring meetings");
  const credit = mixed.invoiceRows.find((r) => r.id === 6)!;
  eq(credit.status, "credit", "negative invoice → credit status");
  const aug = mixed.invoiceRows.find((r) => r.id === 3)!;
  eq(aug.status, "unpaid", "unpaid status");
  eq(aug.overdue, true, "past due → overdue flag");
  eq(mixed.invoiceRows[0].id, 4, "invoice rows newest service date first");
  eq(
    mixed.invoiceRows.find((r) => r.id === 1)!.paidOn,
    "2026-06-01 09:00:00",
    "last payment date carried",
  );

  // Tier fallback: a line item that names no tier resolves through the covering engagement.
  const plain = inv(9, "2026-07-10", 425, 425, "Monthly mentoring");
  eq(invoiceTier(plain, [eng4x]), "4x", "no tier in the line item → covering engagement's tier");
  eq(invoiceTier(plain, []), "other", "no line-item tier, no engagement → other");
  const twoX = inv(10, "2026-07-10", 250, 250, "MN Subscription | (2x Month)");
  eq(invoiceTier(twoX, [eng4x]), "2x", "line item wins over engagement coverage");
  eq(invoiceStatus(425, 425), "paid", "status paid");
  eq(invoiceStatus(425, 424.999), "paid", "status paid within a cent");
  eq(invoiceStatus(425, 10), "partial", "status partial");
  eq(invoiceStatus(425, 0), "unpaid", "status unpaid");
  eq(invoiceStatus(0, 0), "credit", "status credit for $0");

  // Meetings: unknown engagement stays in scope; a JumpStart engagement's meeting is excluded.
  const jyfEng: MarginEngagementInput = {
    id: 2,
    name: "JumpStart Your Freedom",
    startDate: "2026-04-01",
    endDate: "2026-05-31",
    isComplete: true,
    isCanceled: false,
    nextInvoiceDate: null,
  };
  const scoped = computeMenteeMargin({
    invoices: [],
    meetings: [
      mtg(1, "2026-05-05 10:00:00", 2), // JYF engagement → excluded
      mtg(2, "2026-06-05 10:00:00", null), // unknown engagement → kept
      mtg(3, "2026-06-12 10:00:00", 1),
      { ...mtg(4, "2026-06-19 10:00:00", 1), startRaw: null, startDate: "2026-06-19" }, // date-only fallback
      { ...mtg(5, "2026-09-17 13:00:00", 1) }, // later today → upcoming
      { ...mtg(6, "2026-09-17 11:00:00", 1), countsInEngagement: null }, // earlier today → occurred
    ],
    engagements: [eng4x, jyfEng],
    today,
    now,
  });
  eq(scoped.meetings.nonMentoring, 1, "JumpStart-engagement meeting excluded");
  eq(scoped.meetings.occurred, 4, "occurred: unknown-engagement + 4x + date-only + earlier-today");
  eq(scoped.meetings.upcoming, 1, "later today → upcoming");
  eq(scoped.meetings.credited, 3, "credited counts CA's 1s only (null = unsynced)");
  eq(scoped.margin.perMeetingDelivered, 0, "no money, 4 meetings → $0 per meeting delivered");
  eq(scoped.margin.perMeetingPaidFor, null, "nothing paid for → entitlement margin undefined");
  eq(scoped.meetingRows[0].id, 5, "meeting rows newest first");
  eq(scoped.meetingRows.find((r) => r.id === 2)!.tier, null, "unknown engagement → tier null");
  eq(
    scoped.meetingRows.find((r) => r.id === 6)!.credited,
    null,
    "unsynced countsInEngagement → null",
  );
  eq(scoped.engagementRows[0].id, 1, "engagement rows newest start first");
  eq(scoped.engagementRows[1].state, "complete", "completed engagement state");

  // Scheduled (future) invoices from CA's nextInvoiceDate.
  eq(addMonths("2026-01-31", 1), "2026-02-28", "addMonths clamps to month length");
  eq(addMonths("2026-11-15", 2), "2027-01-15", "addMonths rolls the year");
  const noData = projectScheduledInvoices([eng4x], today);
  eq(noData.hasData, false, "no next-invoice dates synced → hasData false");
  eq(noData.count, 0, "…and count 0");
  const openEnded = projectScheduledInvoices([{ ...eng4x, nextInvoiceDate: "2026-10-01" }], today);
  eq(openEnded.hasData, true, "next-invoice date present → hasData");
  eq(openEnded.openEnded, true, "no end date → open-ended");
  eq(openEnded.count, null, "open-ended → no finite count");
  eq(openEnded.nextInvoiceDate, "2026-10-01", "next invoice date reported");
  const bounded = projectScheduledInvoices(
    [{ ...eng4x, nextInvoiceDate: "2026-10-01", endDate: "2026-12-15" }],
    today,
  );
  eq(bounded.count, 3, "Oct 1, Nov 1, Dec 1 → 3 scheduled invoices through Dec 15");
  eq(bounded.openEnded, false, "bounded engagement is not open-ended");
  const closed = projectScheduledInvoices(
    [{ ...eng4x, nextInvoiceDate: "2026-10-01", isCanceled: true }],
    today,
  );
  eq(closed.count, 0, "a canceled engagement schedules nothing");
  const past = projectScheduledInvoices([{ ...eng4x, nextInvoiceDate: "2026-09-01" }], today);
  eq(past.count, 0, "a next-invoice date already in the past schedules nothing");
  const viaReport = computeMenteeMargin({
    invoices: [],
    meetings: [],
    engagements: [{ ...eng4x, nextInvoiceDate: "2026-10-01", endDate: "2026-11-30" }],
    today,
  });
  eq(viaReport.invoices.scheduled.count, 2, "report carries the scheduled projection (Oct, Nov)");
}

console.log("[18] Conversion-rate trend window (parse + rolling trailing rate)");
{
  // Parse / serialize / label.
  eq(parseTrendWindow(null).n, DEFAULT_TREND_WINDOW.n, "null -> default n");
  eq(parseTrendWindow(null).unit, DEFAULT_TREND_WINDOW.unit, "null -> default unit");
  eq(parseTrendWindow("garbage").unit, "months", "junk -> default");
  eq(parseTrendWindow('{"n":6,"unit":"weeks"}').n, 6, "parse n=6");
  eq(parseTrendWindow('{"n":6,"unit":"weeks"}').unit, "weeks", "parse unit=weeks");
  eq(parseTrendWindow('{"n":0,"unit":"months"}').n, 3, "n<1 clamps to default");
  eq(parseTrendWindow('{"n":999,"unit":"months"}').n, 60, "n clamps to 60 max");
  eq(parseTrendWindow(serializeTrendWindow({ n: 6, unit: "weeks" })).n, 6, "round-trip n");
  eq(trendWindowLabel({ n: 3, unit: "months" }), "3-month", "label months");
  eq(trendWindowLabel({ n: 6, unit: "weeks" }), "6-week", "label weeks");

  const buckets = [
    { key: "2026-01", label: "Jan" },
    { key: "2026-02", label: "Feb" },
    { key: "2026-03", label: "Mar" },
    { key: "2026-04", label: "Apr" },
  ];
  // Jan 1/2, Feb 2/2, Mar 1/4, Apr 0 calls.
  const calls: TrendCall[] = [
    { date: "2026-01-10", converted: true },
    { date: "2026-01-20", converted: false },
    { date: "2026-02-15", converted: true },
    { date: "2026-02-16", converted: true },
    { date: "2026-03-10", converted: false },
    { date: "2026-03-12", converted: false },
    { date: "2026-03-14", converted: false },
    { date: "2026-03-30", converted: true },
  ];

  // months, n=1 = each month's raw rate; Apr has no calls -> null.
  const m1 = rollingConversionTrend(calls, buckets, { n: 1, unit: "months" });
  eq(m1[0].rate, 50, "months n=1 Jan = 50");
  eq(m1[1].rate, 100, "months n=1 Feb = 100");
  eq(m1[2].rate, 25, "months n=1 Mar = 25");
  eq(m1[3].rate, null, "months n=1 Apr (no calls) = null");

  // months, n=2 trailing (this + prior bucket).
  const m2 = rollingConversionTrend(calls, buckets, { n: 2, unit: "months" });
  eq(m2[1].rate, 75, "months n=2 Feb = (1+2)/(2+2) = 75");
  eq(m2[2].rate, 50, "months n=2 Mar = (2+1)/(2+4) = 50");
  eq(m2[3].rate, 25, "months n=2 Apr = (1+0)/(4+0) = 25");

  // months, n=3 trailing.
  const m3 = rollingConversionTrend(calls, buckets, { n: 3, unit: "months" });
  eq(m3[2].rate, 50, "months n=3 Mar = (1+2+1)/(2+2+4) = 50");

  // weeks: exact trailing N*7 days ending at the bucket's month end (Mar 31).
  const w1 = rollingConversionTrend(calls, buckets, { n: 1, unit: "weeks" });
  eq(w1[2].rate, 100, "weeks n=1 Mar (only 3/30) = 100");
  const w4 = rollingConversionTrend(calls, buckets, { n: 4, unit: "weeks" });
  eq(w4[2].rate, 25, "weeks n=4 Mar (3/3..3/31: 1 of 4) = 25");
  const w8 = rollingConversionTrend(calls, buckets, { n: 8, unit: "weeks" });
  eq(w8[2].total, 6, "weeks n=8 Mar includes Feb 15-16 + all March = 6 calls");
  eq(w8[2].rate, 50, "weeks n=8 Mar = 3 of 6 = 50");
}

console.log("[19] Pipeline-timing start-date cohort compare (windowing + roll-up)");
{
  const today = "2026-06-24";
  eq(monthsAgoYmd(today, 0), "2026-06-24", "monthsAgo 0 = today");
  eq(monthsAgoYmd(today, 3), "2026-03-24", "monthsAgo 3 = Mar 24");
  eq(monthsAgoYmd(today, 6), "2025-12-24", "monthsAgo 6 = prev-year Dec 24");

  // Cohort A = started 0–3 months ago (Mar 24 .. Jun 24 inclusive).
  const winA = { fromMonths: 0, toMonths: 3 };
  assert(inStartWindow("2026-05-01", winA, today), "A: May 1 in 0–3");
  assert(inStartWindow("2026-06-24", winA, today), "A: today edge inclusive");
  assert(inStartWindow("2026-03-24", winA, today), "A: far edge inclusive");
  assert(!inStartWindow("2026-02-01", winA, today), "A: Feb 1 out of 0–3");
  assert(!inStartWindow(null, winA, today), "A: null start never in window");
  // Order-insensitive (from/to swapped is the same band).
  assert(
    inStartWindow("2026-05-01", { fromMonths: 3, toMonths: 0 }, today),
    "A: swapped edges same band",
  );

  // Cohort B = 4–6 months ago (Dec 24 .. Feb 24).
  const winB = { fromMonths: 4, toMonths: 6 };
  assert(inStartWindow("2026-01-15", winB, today), "B: Jan 15 in 4–6");
  assert(!inStartWindow("2026-05-01", winB, today), "B: May 1 out of 4–6");

  eq(startWindowLabel(winA), "0–3 mo ago", "label A");

  const base: CohortJourneyInput = {
    startDate: "2026-05-01",
    daysInSystem: 100,
    resolvedStatus: "active",
    currentTier: "4x",
    excluded: false,
    inSourceOfTruth: true,
  };
  const cohort: CohortJourneyInput[] = [
    { ...base, resolvedStatus: "active", currentTier: "jumpstart", daysInSystem: 10 },
    { ...base, resolvedStatus: "graduated", currentTier: "graduated", daysInSystem: 200 },
    { ...base, resolvedStatus: "active", currentTier: "4x", daysInSystem: 90 },
    { ...base, excluded: true, daysInSystem: 9999 }, // dropped (excluded)
    { ...base, inSourceOfTruth: false, daysInSystem: 9999 }, // dropped (off-roster)
    { ...base, resolvedStatus: "active", currentTier: null, daysInSystem: -5 }, // counted, but no tier + negative days skip the avg
  ];
  const s = summarizeCohort(cohort);
  eq(s.total, 4, "summarize: 4 in-scope (excluded + off-roster dropped)");
  eq(s.active, 3, "summarize: 3 active");
  eq(s.graduated, 1, "summarize: 1 graduated");
  assert(
    s.pctGraduated != null && Math.abs(s.pctGraduated - 0.25) < 1e-9,
    "summarize: 25% graduated",
  );
  eq(s.avgDaysInSystem, 100, "summarize: avg days = (10+200+90)/3 (negative skipped)");
  eq(s.tierMix.jumpstart, 1, "tierMix jumpstart");
  eq(s.tierMix["4x"], 1, "tierMix 4x");
  eq(s.tierMix.graduated, 1, "tierMix graduated");
  eq(s.tierMix["2x"], 0, "tierMix 2x empty");
  eq(s.tierMix["1x"], 0, "tierMix 1x empty (null tier not counted)");

  const empty = summarizeCohort([]);
  eq(empty.total, 0, "empty cohort total 0");
  assert(empty.pctGraduated === null, "empty cohort pctGraduated null");
  assert(empty.avgDaysInSystem === null, "empty cohort avgDaysInSystem null");
}

console.log("[20] Mentee management — CA-layer derivation (deriveMenteeCaRecords)");
{
  const today = "2026-06-24";
  const coaches = [
    { id: 1, name: "Arthur" },
    { id: 2, name: "Caleb" },
  ];
  const clients = [
    { id: 10, name: "Grad Mentee", coachId: 1, isExcluded: false },
    { id: 11, name: "Active 4x", coachId: 2, isExcluded: false },
    { id: 12, name: "Declined", coachId: null, isExcluded: false },
    { id: 99, name: "Gain Momentum Group 1", coachId: null, isExcluded: true }, // dropped
  ];
  const engagements = [
    {
      id: 100,
      clientId: 10,
      name: "MN Subscription | (0x Month) JumpStart",
      startDate: "2025-01-01",
      endDate: "2025-02-01",
      isComplete: true,
      isCanceled: false,
    },
    {
      id: 101,
      clientId: 10,
      name: "MN Subscription | (4x Month)",
      startDate: "2025-02-01",
      endDate: null,
      isComplete: true,
      isCanceled: false,
    },
    {
      id: 102,
      clientId: 10,
      name: "After Graduation Care",
      startDate: "2025-12-01",
      endDate: null,
      isComplete: false,
      isCanceled: false,
    },
    {
      id: 110,
      clientId: 11,
      name: "MN Subscription | (4x Month)",
      startDate: "2026-06-01",
      endDate: null,
      isComplete: false,
      isCanceled: false,
    }, // open
    {
      id: 999,
      clientId: 99,
      name: "(4x)",
      startDate: "2026-01-01",
      endDate: null,
      isComplete: false,
      isCanceled: false,
    }, // excluded client
  ];
  const appointments = [
    { clientId: 10, coachId: 1, engagementId: null, category: "discoveryZoom", date: "2024-12-15" },
    {
      clientId: 11,
      coachId: 2,
      engagementId: null,
      category: "discoveryPhone",
      date: "2026-05-01",
    },
    { clientId: 11, coachId: 2, engagementId: 110, category: "mentoring", date: "2026-06-05" },
    { clientId: 12, coachId: 1, engagementId: null, category: "discoveryZoom", date: "2025-01-01" }, // stale discovery only
  ];
  const purchases = [{ clientId: 11, date: "2026-05-20" }];
  const recs = deriveMenteeCaRecords({
    clients,
    engagements,
    appointments,
    coaches,
    purchases,
    today,
    basis: "engagement_start",
  });
  eq(recs.length, 3, "3 records (excluded client dropped)");
  const byId = new Map(recs.map((r) => [r.clientId, r]));

  const g = byId.get(10)!;
  eq(g.status, "graduated", "10: graduated (after-graduation engagement)");
  eq(g.currentTier, "graduated", "10: current tier graduated");
  eq(g.ownerCoachName, "Arthur", "10: owner = primary coach Arthur");
  eq(g.ownerSource, "primary", "10: owner source primary");
  eq(g.discoveryDate, "2024-12-15", "10: discovery date");
  eq(g.jumpstartDate, "2025-01-01", "10: jumpstart date");
  eq(g.tier4xDate, "2025-02-01", "10: 4x date");
  eq(g.graduationDate, "2025-12-01", "10: graduation date");
  eq(g.jumpstartEnd, "2025-02-01", "10: jumpstart end");
  eq(g.startDate, "2024-12-15", "10: start = discovery");
  eq(g.meetingCount, 0, "10: no mentoring meetings");

  const a = byId.get(11)!;
  eq(a.status, "active", "11: active (open engagement)");
  eq(a.currentTier, "4x", "11: current tier 4x");
  eq(a.ownerCoachName, "Caleb", "11: owner Caleb");
  eq(a.tier4xDate, "2026-06-01", "11: 4x engagement start");
  eq(a.discoveryDate, "2026-05-01", "11: discovery date");
  eq(a.firstMeeting, "2026-06-05", "11: first meeting");
  eq(a.meetingCount, 1, "11: one meeting");
  eq(a.jyfPurchaseDate, "2026-05-20", "11: JYF purchase");
  eq(a.startDate, "2026-05-01", "11: start = discovery");
  assert(a.hasOpen, "11: has an open engagement");

  const d = byId.get(12)!;
  eq(d.status, "inactive", "12: inactive (stale discovery, no follow-through)");
  assert(d.currentTier === null, "12: no tier (discovery only)");
  eq(d.discoveryDate, "2025-01-01", "12: discovery date");
  eq(d.ownerSource, "none", "12: no owner (no primary, no meetings)");
  assert(d.ownerCoachName === null, "12: owner name null");
  eq(d.startDate, "2025-01-01", "12: start = discovery");
  eq(d.meetingCount, 0, "12: no meetings");

  // Upsert-row mapper carries only ca_* columns + client_id + synced timestamp.
  const row = toMenteeCaUpsertRow(g, "2026-06-24T00:00:00.000Z");
  eq(row.client_id, 10, "upsert row client_id");
  eq(row.ca_status, "graduated", "upsert row ca_status");
  eq(row.ca_graduation_date, "2025-12-01", "upsert row ca_graduation_date");
  eq(row.ca_synced_at, "2026-06-24T00:00:00.000Z", "upsert row ca_synced_at");
  assert(!("status" in row) && !("is_test" in row), "upsert row has NO hand-layer columns");
}

console.log("[21] Mentee management — effective view-model (hand ?? CA) + leg roll-up");
{
  const base = (o: Partial<MenteeRowLike>): MenteeRowLike => ({
    id: "x",
    client_id: 1,
    ca_name: null,
    ca_owner_coach_id: null,
    ca_owner_coach_name: null,
    ca_discovery_date: null,
    ca_jumpstart_date: null,
    ca_tier_4x_date: null,
    ca_tier_2x_date: null,
    ca_tier_1x_date: null,
    ca_graduation_date: null,
    ca_first_meeting: null,
    ca_last_meeting: null,
    ca_meeting_count: 0,
    ca_jumpstart_end: null,
    ca_jyf_purchase_date: null,
    ca_start_date: null,
    ca_status: null,
    ca_synced_at: null,
    name_override: null,
    status: null,
    status_stage: null,
    status_date: null,
    discovery_date_override: null,
    jumpstart_date_override: null,
    tier_4x_date_override: null,
    tier_2x_date_override: null,
    tier_1x_date_override: null,
    graduation_date_override: null,
    owner_coach_id_override: null,
    notion_name: null,
    notion_status: null,
    notion_coach: null,
    notion_coach_conflict: false,
    notion_email: null,
    notion_phone: null,
    notion_dc_date: null,
    notion_offering_signup: null,
    notion_imported_at: null,
    pre_waiting_date_override: null,
    email_override: null,
    phone_override: null,
    coach_override: null,
    is_test: false,
    ...o,
  });
  const today = "2026-06-24";

  // Hand layer wins over CA layer.
  const e1 = toEffectiveMentee(
    base({
      id: "a",
      client_id: 1,
      ca_name: "CA Name",
      ca_discovery_date: "2026-01-01",
      ca_jumpstart_date: "2026-01-15",
      ca_status: "active",
      name_override: "Hand Name",
      discovery_date_override: "2026-02-01",
      status: "quit",
      status_stage: "jumpstart",
      status_date: "2026-03-01",
    }),
    today,
  );
  eq(e1.name, "Hand Name", "effective name = override");
  eq(e1.discoveryDate, "2026-02-01", "effective discovery = override (hand wins)");
  eq(e1.status, "quit", "hand status wins");
  eq(e1.resolvedStatus, "quit", "resolved = hand quit");
  eq(e1.statusLabel, "Quit", "status label");
  eq(e1.currentStage, "jumpstart", "current stage jumpstart");
  eq(e1.daysInSystem, 28, "days in system = override discovery -> status_date");

  // CA-only row: effective = CA values; status derives from the CA guess.
  const e2 = toEffectiveMentee(
    base({
      id: "b",
      client_id: 2,
      ca_name: "Grad",
      ca_discovery_date: "2025-01-01",
      ca_jumpstart_date: "2025-02-01",
      ca_tier_4x_date: "2025-03-01",
      ca_graduation_date: "2025-12-01",
      ca_status: "graduated",
      ca_owner_coach_name: "Arthur",
    }),
    today,
  );
  eq(e2.discoveryDate, "2025-01-01", "CA-only discovery");
  eq(e2.graduationDate, "2025-12-01", "CA-only graduation");
  eq(e2.currentTier, "graduated", "CA-only current tier graduated");
  assert(e2.status === null, "no hand status");
  eq(e2.resolvedStatus, "graduated", "resolved graduated from CA");
  eq(e2.statusLabel, "Graduated", "label graduated");
  eq(e2.ownerCoachName, "Arthur", "owner from CA");
  eq(e2.daysInSystem, 334, "days = discovery -> graduation");

  // CA inactive + no hand status => Unclassified, sitting at discovery.
  const e3 = toEffectiveMentee(
    base({
      id: "c",
      client_id: 3,
      ca_name: "Stale",
      ca_discovery_date: "2025-01-01",
      ca_status: "inactive",
    }),
    today,
  );
  eq(e3.statusLabel, "Unclassified", "inactive + unclassified");
  eq(e3.currentStage, "discovery", "discovery-only stage");
  assert(e3.currentTier === null, "no tier");

  // Leg durations off effective mentees; is_test dropped.
  const m1 = base({
    id: "m1",
    client_id: 11,
    ca_discovery_date: "2025-01-01",
    ca_jumpstart_date: "2025-01-11",
    ca_tier_4x_date: "2025-01-21",
    ca_graduation_date: "2025-02-01",
  });
  const m2 = base({
    id: "m2",
    client_id: 12,
    ca_discovery_date: "2025-01-01",
    ca_jumpstart_date: "2025-01-21",
  });
  const mt = base({
    id: "mt",
    client_id: 13,
    ca_discovery_date: "2020-01-01",
    ca_jumpstart_date: "2020-06-01",
    is_test: true,
  });
  const legs = aggregateLegDurations([m1, m2, mt].map((r) => toEffectiveMentee(r, today)));
  const byKey = new Map(legs.map((l) => [l.key, l]));
  eq(byKey.get("dc_js")!.n, 2, "dc_js n=2 (test dropped)");
  eq(byKey.get("dc_js")!.avgDays, 15, "dc_js avg = (10+20)/2");
  eq(byKey.get("dc_js")!.medianDays, 15, "dc_js median");
  eq(byKey.get("js_4x")!.n, 1, "js_4x n=1");
  eq(byKey.get("js_4x")!.avgDays, 10, "js_4x avg");
}

console.log("[22] Mentee management — funnel + exits (computeFunnel)");
{
  const b = (o: Partial<MenteeRowLike>): MenteeRowLike => ({
    id: "x",
    client_id: 1,
    ca_name: null,
    ca_owner_coach_id: null,
    ca_owner_coach_name: null,
    ca_discovery_date: null,
    ca_jumpstart_date: null,
    ca_tier_4x_date: null,
    ca_tier_2x_date: null,
    ca_tier_1x_date: null,
    ca_graduation_date: null,
    ca_first_meeting: null,
    ca_last_meeting: null,
    ca_meeting_count: 0,
    ca_jumpstart_end: null,
    ca_jyf_purchase_date: null,
    ca_start_date: null,
    ca_status: null,
    ca_synced_at: null,
    name_override: null,
    status: null,
    status_stage: null,
    status_date: null,
    discovery_date_override: null,
    jumpstart_date_override: null,
    tier_4x_date_override: null,
    tier_2x_date_override: null,
    tier_1x_date_override: null,
    graduation_date_override: null,
    owner_coach_id_override: null,
    notion_name: null,
    notion_status: null,
    notion_coach: null,
    notion_coach_conflict: false,
    notion_email: null,
    notion_phone: null,
    notion_dc_date: null,
    notion_offering_signup: null,
    notion_imported_at: null,
    pre_waiting_date_override: null,
    email_override: null,
    phone_override: null,
    coach_override: null,
    is_test: false,
    ...o,
  });
  const t = "2026-06-24";
  const mentees = [
    b({ id: "A", client_id: 1, ca_discovery_date: "2026-01-01", status: "declined" }), // declined @ discovery
    b({
      id: "B",
      client_id: 2,
      ca_discovery_date: "2026-01-01",
      ca_jumpstart_date: "2026-01-20",
      status: "quit",
    }), // quit @ jumpstart
    b({
      id: "C",
      client_id: 3,
      ca_discovery_date: "2025-01-01",
      ca_jumpstart_date: "2025-02-01",
      ca_tier_4x_date: "2025-03-01",
      ca_graduation_date: "2025-09-01",
      ca_status: "graduated",
    }), // graduated from 4x
    b({
      id: "D",
      client_id: 4,
      ca_discovery_date: "2026-02-01",
      ca_jumpstart_date: "2026-03-01",
      ca_tier_4x_date: "2026-05-01",
      ca_status: "active",
    }), // active @ 4x
    b({
      id: "T",
      client_id: 5,
      ca_discovery_date: "2020-01-01",
      ca_jumpstart_date: "2020-02-01",
      is_test: true,
    }), // dropped
  ].map((r) => toEffectiveMentee(r, t));
  const f = computeFunnel(mentees);
  eq(f.total, 4, "funnel total excludes test");
  const byStage = new Map(f.stages.map((s) => [s.stage, s]));
  eq(byStage.get("discovery")!.entered, 4, "entered discovery = 4");
  eq(byStage.get("jumpstart")!.entered, 3, "entered jumpstart = 3");
  eq(byStage.get("4x")!.entered, 2, "entered 4x = 2");
  eq(byStage.get("2x")!.entered, 0, "entered 2x = 0 (C graduated from 4x, skipped 2x)");
  eq(byStage.get("graduated")!.entered, 1, "entered graduated = 1");
  eq(byStage.get("discovery")!.exits.declined, 1, "1 declined at discovery");
  eq(byStage.get("jumpstart")!.exits.quit, 1, "1 quit at jumpstart");
  eq(byStage.get("4x")!.activeHere, 1, "1 active at 4x (D)");
  eq(byStage.get("graduated")!.activeHere, 0, "graduated not counted active");
  assert(
    Math.abs((byStage.get("discovery")!.conversionToNext ?? -1) - 0.75) < 1e-9,
    "discovery->jumpstart conversion 75%",
  );
  assert(byStage.get("graduated")!.conversionToNext === null, "graduated has no next");
}

console.log("[23] Mentee management — Notion CSV importer (notionCsv)");
{
  // RFC4180: quoted comma, embedded newline, escaped "" quote.
  const grid = parseCsv('Name,Note\n"Doe, John","li\nne"\nJane,"say ""hi"""\n');
  eq(grid.length, 3, "parseCsv row count (header + 2)");
  eq(grid[1][0], "Doe, John", "quoted comma preserved");
  eq(grid[1][1], "li\nne", "embedded newline preserved");
  eq(grid[2][1], 'say "hi"', "escaped quote unescaped");

  // Notion page-link stripping.
  eq(
    stripNotionLink("Arthur Nisly (https://app.notion.com/p/Arthur-Nisly-1a4?pvs=21)"),
    "Arthur Nisly",
    "strip notion link",
  );
  eq(stripNotionLink("Plain Name"), "Plain Name", "plain name untouched");

  // Coach reconciliation (Mentor 1 + Mentor). Notion exports render person cells
  // as `Name (https://app.notion.com/p/…)`; stripNotionLink removes that.
  const c1 = reconcileCoach(
    "Arthur Nisly (https://app.notion.com/p/x?pvs=21)",
    "Arthur Nisly (https://app.notion.com/p/y?pvs=21)",
  );
  assert(c1.value === "Arthur Nisly" && c1.conflict === false, "coach agree → no conflict");
  const c2 = reconcileCoach(
    "Arthur Nisly (https://app.notion.com/p/a?pvs=21)",
    "Bill Moser (https://app.notion.com/p/b?pvs=21)",
  );
  assert(
    c2.value === "Arthur Nisly" && c2.conflict === true,
    "coach disagree → conflict, prefer Mentor 1",
  );
  const c3 = reconcileCoach(
    "“None Available” (Placeholder) (https://app.notion.com/p/n?pvs=21)",
    "",
  );
  assert(c3.value === null && c3.conflict === false, "none-placeholder → null coach");

  // Name normalization + date parsing.
  eq(normalizeName("  Dr.  Laverne   Miller "), "dr laverne miller", "normalize name");
  eq(parseNotionDate("April 1, 2024"), "2024-04-01", "parse 'Month D, YYYY'");
  eq(parseNotionDate("2024-04-01"), "2024-04-01", "parse ISO date");
  assert(parseNotionDate("") === null, "blank date → null");

  // End-to-end parse with the default HJG mapping.
  const csv =
    "Mentees Paired,Status,Mentor 1,Mentor,Email Address,Phone,DC Date,Offering Signup\n" +
    'Daniel Strite,Done (Graduated),Arthur Nisly (https://app.notion.com/p/x?pvs=21),Arthur Nisly (https://app.notion.com/p/y?pvs=21),d@e.com,,"April 1, 2024",Arthur Nisly (https://app.notion.com/p/z?pvs=21)\n';
  const { rows } = parseNotionCsv(csv);
  eq(rows.length, 1, "parseNotionCsv row count");
  eq(rows[0].name, "Daniel Strite", "mapped name");
  eq(rows[0].notion_status, "Done (Graduated)", "mapped status");
  eq(rows[0].notion_coach, "Arthur Nisly", "mapped+reconciled coach");
  eq(rows[0].notion_coach_conflict, false, "no coach conflict");
  eq(rows[0].notion_dc_date, "2024-04-01", "mapped dc date");

  // Match planning: 1 match → update, 0 → insert, >1 → ambiguous.
  const existing = [
    { id: "e1", clientId: 1, name: "Daniel Strite" },
    { id: "e2", clientId: 2, name: "Bryce Miller" },
    { id: "e3", clientId: null, name: "Bryce Miller" },
  ];
  const importRows: NotionImportRow[] = [
    {
      name: "daniel  strite",
      notion_status: null,
      notion_coach: null,
      notion_coach_conflict: false,
      notion_email: null,
      notion_phone: null,
      notion_dc_date: null,
      notion_offering_signup: null,
    },
    {
      name: "New Prospect",
      notion_status: null,
      notion_coach: null,
      notion_coach_conflict: false,
      notion_email: null,
      notion_phone: null,
      notion_dc_date: null,
      notion_offering_signup: null,
    },
    {
      name: "Bryce Miller",
      notion_status: null,
      notion_coach: null,
      notion_coach_conflict: false,
      notion_email: null,
      notion_phone: null,
      notion_dc_date: null,
      notion_offering_signup: null,
    },
  ];
  const plan = planNotionUpsert(existing, importRows);
  eq(plan.updates.length, 1, "1 matched → update");
  eq(plan.updates[0].id, "e1", "matched the right id (normalized name)");
  eq(plan.inserts.length, 1, "1 unmatched → insert");
  eq(plan.ambiguous.length, 1, "1 homonym → ambiguous");
  eq(plan.ambiguous[0].candidateIds.length, 2, "ambiguous has 2 candidates");

  // Non-ASCII names must not collapse to "" (else they never match on re-import).
  eq(normalizeName("李明"), "李明", "non-ASCII name kept (no empty-key collapse)");
  eq(normalizeName("Søren"), "soren", "ø transliterated → soren (no token split)");
  // Dates with a trailing time / abbreviated month still parse.
  eq(parseNotionDate("April 1, 2024 9:00 AM"), "2024-04-01", "date tolerates trailing time");
  eq(parseNotionDate("Apr 1, 2024"), "2024-04-01", "abbreviated month parses");
  // Bare-CR (classic-Mac) line endings still split rows.
  {
    const g = parseCsv("a,b\rc,d");
    eq(g.length, 2, "bare-CR splits rows");
    eq(g[1][0], "c", "bare-CR row 2 starts cleanly");
  }
  // A Notion-only row (client_id NULL) is claimed by name when its CA client appears,
  // so the CA upsert merges instead of duplicating.
  {
    const ex = [
      { id: "n1", clientId: null, name: "Sam Twin" },
      { id: "c1", clientId: 7, name: "Other Person" },
    ];
    const claims = planClientIdClaims(ex, [
      { clientId: 5, name: "sam  twin" },
      { clientId: 7, name: "Other Person" },
    ]);
    eq(claims.length, 1, "one client-id claim");
    eq(claims[0].id, "n1", "claim merges the Notion-only row by name");
    eq(claims[0].clientId, 5, "claim sets the CA client id");
  }
}

console.log("[24] Mentee management — new stages / exits / IMN (Notion-driven)");
{
  const b2 = (o: Partial<MenteeRowLike>): MenteeRowLike => ({
    id: "x",
    client_id: 1,
    ca_name: null,
    ca_owner_coach_id: null,
    ca_owner_coach_name: null,
    ca_discovery_date: null,
    ca_jumpstart_date: null,
    ca_tier_4x_date: null,
    ca_tier_2x_date: null,
    ca_tier_1x_date: null,
    ca_graduation_date: null,
    ca_first_meeting: null,
    ca_last_meeting: null,
    ca_meeting_count: 0,
    ca_jumpstart_end: null,
    ca_jyf_purchase_date: null,
    ca_start_date: null,
    ca_status: null,
    ca_synced_at: null,
    name_override: null,
    status: null,
    status_stage: null,
    status_date: null,
    discovery_date_override: null,
    jumpstart_date_override: null,
    tier_4x_date_override: null,
    tier_2x_date_override: null,
    tier_1x_date_override: null,
    graduation_date_override: null,
    owner_coach_id_override: null,
    notion_name: null,
    notion_status: null,
    notion_coach: null,
    notion_coach_conflict: false,
    notion_email: null,
    notion_phone: null,
    notion_dc_date: null,
    notion_offering_signup: null,
    notion_imported_at: null,
    pre_waiting_date_override: null,
    email_override: null,
    phone_override: null,
    coach_override: null,
    is_test: false,
    ...o,
  });
  const t = "2026-06-27";

  // Notion status drives the effective status when there's no hand classification.
  const pw = toEffectiveMentee(
    b2({ id: "PW", client_id: 1, notion_status: "Pre-Waiting List" }),
    t,
  );
  eq(pw.effectiveStatus, "active", "Pre-Waiting List → active");
  eq(pw.mappedStage, "pre_waiting", "mapped stage pre_waiting");
  assert(
    reachedStage(pw, "pre_waiting") && !reachedStage(pw, "discovery"),
    "reached pre_waiting only",
  );

  const coarse = toEffectiveMentee(
    b2({
      id: "Q",
      client_id: 2,
      ca_discovery_date: "2026-01-01",
      ca_jumpstart_date: "2026-02-01",
      notion_status: "Done (Quit OR No Mentoring)",
    }),
    t,
  );
  eq(coarse.effectiveStatus, "quit", "Done (Quit OR No Mentoring) → quit");
  assert(coarse.coarseExit === true, "coarse exit flagged for hand refinement");

  const imn = toEffectiveMentee(
    b2({ id: "I", client_id: 3, ca_discovery_date: "2026-01-01", notion_status: "IMN" }),
    t,
  );
  eq(imn.effectiveStatus, "imn", "IMN status");

  const grad = toEffectiveMentee(
    b2({
      id: "G",
      client_id: 4,
      ca_discovery_date: "2025-01-01",
      ca_jumpstart_date: "2025-02-01",
      ca_tier_4x_date: "2025-03-01",
      ca_graduation_date: "2025-09-01",
      notion_status: "Done (Graduated)",
    }),
    t,
  );
  const active4x = toEffectiveMentee(
    b2({
      id: "A4",
      client_id: 5,
      ca_discovery_date: "2026-02-01",
      ca_jumpstart_date: "2026-03-01",
      ca_tier_4x_date: "2026-05-01",
      notion_status: "4x Mentoring",
    }),
    t,
  );
  const other = toEffectiveMentee(
    b2({
      id: "O",
      client_id: 6,
      ca_discovery_date: "2026-01-01",
      ca_jumpstart_date: "2026-02-01",
      notion_status: "Done (Other)",
    }),
    t,
  );

  const f = computeFunnel([pw, coarse, imn, grad, active4x, other]);
  eq(f.imnCount, 1, "IMN excluded from funnel, counted separately");
  eq(f.total, 5, "funnel total excludes IMN (6 - 1)");
  const byStage = new Map(f.stages.map((s) => [s.stage, s]));
  eq(byStage.get("pre_waiting")!.entered, 1, "1 entered pre_waiting (PW)");
  eq(byStage.get("graduated")!.entered, 1, "1 graduated (G)");
  eq(byStage.get("jumpstart")!.exits.quit, 1, "coarse quit attributed to jumpstart");
  eq(byStage.get("jumpstart")!.exits.declined, 1, "Done (Other) → declined at jumpstart");
  eq(byStage.get("4x")!.activeHere, 1, "active@4x (A4)");
  assert(
    byStage.get("pre_waiting")!.conversionToNext === null,
    "pre_waiting conversion is null (opt-in side stage)",
  );

  // currentStage = furthest of date- and status-derived stage; exit lands there.
  const ahead = toEffectiveMentee(
    b2({
      id: "AH",
      client_id: 9,
      ca_jumpstart_date: "2026-02-01",
      notion_status: "1x Mentoring",
      status: "quit",
    }),
    t,
  );
  eq(ahead.currentStage, "1x", "currentStage = furthest (Notion 1x beats a CA jumpstart date)");
  const sAhead = new Map(computeFunnel([ahead]).stages.map((s) => [s.stage, s]));
  eq(sAhead.get("1x")!.exits.quit, 1, "exit attributed to 1x (furthest reached)");
  eq(sAhead.get("jumpstart")!.exits.quit, 0, "no phantom exit at jumpstart");
  assert(sAhead.get("1x")!.entered >= sAhead.get("1x")!.exitedHere, "entered >= exited at 1x");

  // Dateless coarse decline: exit lands at discovery AND is counted entered there.
  const dl = toEffectiveMentee(b2({ id: "DL", client_id: 10, notion_status: "Done (Other)" }), t);
  const sDl = new Map(computeFunnel([dl]).stages.map((s) => [s.stage, s]));
  eq(sDl.get("discovery")!.exits.declined, 1, "dateless decline attributed to discovery");
  eq(sDl.get("discovery")!.entered, 1, "...and counted entered there (entered >= exited)");

  // An exit never lands on the graduated stage, even with a graduation date.
  const ge = toEffectiveMentee(
    b2({
      id: "GE",
      client_id: 11,
      ca_discovery_date: "2025-01-01",
      ca_jumpstart_date: "2025-02-01",
      ca_tier_4x_date: "2025-03-01",
      ca_graduation_date: "2025-09-01",
      status: "quit",
    }),
    t,
  );
  const sGe = new Map(computeFunnel([ge]).stages.map((s) => [s.stage, s]));
  eq(sGe.get("graduated")!.exitedHere, 0, "no exit attributed to graduated");
  eq(sGe.get("4x")!.exits.quit, 1, "exit capped to furthest non-grad stage (4x)");
}

console.log("[27] sync — canceled appointments reach the mirror; rows stamped per run");
{
  // Session 018: the sync now asks CA for canceled appointments too (status "C")
  // and stamps every upserted row with the run's synced_at, so rows CA stops
  // returning can be told apart (they keep an older stamp) and marked gone.
  const base = {
    ID: 2703506,
    CoachID: 9315,
    ClientID: 49321,
    EngagementID: 0,
    name: "Discovery Call Appointment (Zoom)",
    startDate: "2026-08-10T09:00:00-05:00",
    endDate: "2026-08-10T10:00:00-05:00",
    dateAdded: "2026-08-01T12:00:00-05:00",
    countsInEngagement: 0,
  };
  const stamp = "2026-09-16T13:00:00.000Z";
  const canceled = toAppointmentRow({ ...base, status: "C" }, stamp);
  eq(canceled.status, "C", "canceled status stored as CA returns it (not coerced)");
  eq(canceled.synced_at, stamp, "row carries this run's synced_at stamp");
  eq(canceled.category, "discoveryZoom", "category still derived from the label");
  eq(canceled.start_date, "2026-08-10", "start_date parsed from the CA string");
  eq(canceled.date_added, "2026-08-01", "date_added parsed from the CA string");
  const active = toAppointmentRow({ ...base, status: "A" }, stamp);
  eq(active.status, "A", "active status passes through");
  eq(active.id, 2703506, "id is the CA appointment ID");
  eq(MIRROR_STATUS_GONE, "X", "gone marker is X");
  eq(
    ["A", "C", "P", "D"].includes(MIRROR_STATUS_GONE),
    false,
    "gone marker is never a real CA status",
  );
  // Every metric reader keeps counting status A only, so a canceled row is inert.
  const m = computeMonthlyMetrics(
    [
      { ...base, status: "A" },
      { ...base, ID: 2703507, status: "C" },
    ],
    new Map([[49321, { ID: 49321, firstName: "Test", lastName: "Prospect" }]]),
    { year: 2026, endMonth: 12 },
  );
  eq(m.discoveryZoom[7], 1, "monthly metrics count the active call only (Aug)");
}

console.log(
  "[28] JYF vs Active Mentoring — point-in-time compare (as-of presets + reconstruction)",
);
{
  // The three presets, verbatim labels, and the "then" date each one picks.
  eq(ASOF_PRESETS.length, 3, "three as-of presets");
  eq(
    ASOF_PRESETS.map((p) => p.label).join("|"),
    "Today vs a month ago|Today vs a quarter ago|Today vs a year ago",
    "preset labels read exactly as requested",
  );
  eq(asOfDate("2026-09-16", "month"), "2026-08-16", "a month ago from Sep 16 = Aug 16");
  eq(asOfDate("2026-09-16", "quarter"), "2026-06-16", "a quarter ago from Sep 16 = Jun 16");
  eq(asOfDate("2026-09-16", "year"), "2025-09-16", "a year ago from Sep 16 = Sep 16 last year");
  eq(asOfDate("2026-03-31", "month"), "2026-02-28", "day-of-month clamps to a short month");

  // One engagement's state at the end of a given day.
  const base: CohortEngagementAsOfInput = {
    clientId: 1,
    name: "JumpStart Your Freedom",
    isComplete: false,
    isCanceled: false,
    dateAdded: "2026-08-20",
    startDate: "2026-09-01",
    dateClosed: null,
    endDate: "2026-12-01",
  };
  eq(engagementStateAsOf(base, "2026-08-16"), "not_yet", "created after the day -> not yet there");
  eq(engagementStateAsOf(base, "2026-08-20"), "open", "created that day -> counts (end of day)");
  eq(
    engagementStateAsOf(base, "2026-08-25"),
    "open",
    "open engagement created before the day counts even if its start date is later (mirrors live)",
  );
  eq(
    engagementStateAsOf({ ...base, dateAdded: null }, "2026-08-25"),
    "not_yet",
    "no dateAdded -> existence falls back to startDate",
  );
  eq(
    engagementStateAsOf({ ...base, dateAdded: null, startDate: null }, "2020-01-01"),
    "open",
    "no dates at all -> assumed to exist (the live card never checks dates)",
  );
  const done = { ...base, isComplete: true, dateClosed: "2026-09-01" };
  eq(engagementStateAsOf(done, "2026-08-25"), "open", "completed later -> was still open then");
  eq(engagementStateAsOf(done, "2026-09-01"), "closed", "closed that day -> closed (end of day)");
  eq(engagementStateAsOf(done, "2026-09-16"), "closed", "closed before the day -> closed");
  const doneNoDate = { ...base, isComplete: true, dateClosed: null, endDate: "2026-09-10" };
  eq(
    engagementStateAsOf(doneNoDate, "2026-09-05"),
    "open",
    "completed with no dateClosed -> endDate stands in (still open before it)",
  );
  eq(
    engagementStateAsOf(doneNoDate, "2026-09-10"),
    "closed",
    "completed with no dateClosed -> closed from its endDate",
  );
  eq(
    engagementStateAsOf({ ...doneNoDate, endDate: null }, "2026-09-05"),
    "unknown_close",
    "completed with no dateClosed and no endDate -> unknown",
  );
  eq(
    engagementStateAsOf(
      { ...base, isCanceled: true, dateClosed: null, endDate: "2026-12-01" },
      "2026-09-05",
    ),
    "unknown_close",
    "canceled with no dateClosed -> unknown (endDate is not a cancel proxy)",
  );

  // The card rebuilt as of Aug 16 vs Sep 16 (the user's "what would August have shown").
  const jyf = (id: number, over: Partial<CohortEngagementAsOfInput> = {}) => ({
    ...base,
    clientId: id,
    name: "JumpStart Your Freedom",
    ...over,
  });
  const four = (id: number, over: Partial<CohortEngagementAsOfInput> = {}) => ({
    ...base,
    clientId: id,
    name: "MN Subscription | (4x Month) Zoom",
    ...over,
  });
  const engs: CohortEngagementAsOfInput[] = [
    jyf(1, { dateAdded: "2026-07-01" }), // in JYF both days
    jyf(2, { dateAdded: "2026-07-01" }), // in JYF both days
    jyf(3, { dateAdded: "2026-07-01", isComplete: true, dateClosed: "2026-09-01" }), // JYF then, done now
    four(3, { dateAdded: "2026-09-01" }), // ...and moved to 4x on Sep 1
    jyf(4, { dateAdded: "2026-09-10" }), // joined JYF after Aug 16
    four(5, { dateAdded: "2026-05-01", isCanceled: true, dateClosed: "2026-08-20" }), // 4x then, canceled since
    four(6, { dateAdded: "2026-05-01", isCanceled: true, dateClosed: null }), // canceled, unknown when
    { ...base, clientId: 7, name: "Mentor Training", dateAdded: "2026-01-01" }, // never a pipeline tier
  ];
  const aug = computeJyfVsMentoringAsOf(engs, "2026-08-16");
  eq(aug.asOf, "2026-08-16", "snapshot carries its as-of day");
  eq(aug.jyf, 3, "Aug 16: JYF = clients 1,2,3");
  eq(aug.mentoring, 1, "Aug 16: mentoring = client 5 (canceled only on Aug 20)");
  eq(aug.byTier["4x"], 1, "Aug 16: 4x = client 5");
  eq(aug.total, 4, "Aug 16: pipeline total = 1,2,3,5");
  eq(
    aug.unknownClose,
    1,
    "Aug 16: client 6's canceled 4x has no close date -> reported, not counted",
  );
  const sep = computeJyfVsMentoringAsOf(engs, "2026-09-16");
  eq(sep.jyf, 3, "Sep 16: JYF = clients 1,2,4 (3 completed, 4 joined)");
  eq(sep.mentoring, 1, "Sep 16: mentoring = client 3 (5 canceled)");
  eq(sep.total, 4, "Sep 16: pipeline total = 1,2,3,4");
  // Today's reconstruction must equal the live card on the same rows.
  const live = computeJyfVsMentoring(engs);
  eq(sep.jyf, live.jyf, "as-of today reproduces the live JYF count");
  eq(sep.mentoring, live.mentoring, "as-of today reproduces the live mentoring count");
  eq(sep.byTier["4x"], live.byTier["4x"], "as-of today reproduces the live 4x count");
  eq(sep.total, live.total, "as-of today reproduces the live total");
  // Δ wiring: today minus then, percent vs then.
  const d = delta(sep.mentoring, aug.mentoring);
  eq(d.abs, 0, "mentoring Δ = 0 (one person out, one in)");
  eq(Math.round(delta(sep.jyf + 1, aug.jyf).pct ?? NaN), 33, "Δ% is relative to the earlier day");
  // A day before anything existed reads as an empty card, not an error.
  const empty = computeJyfVsMentoringAsOf(engs, "2025-12-31");
  eq(empty.jyf + empty.mentoring + empty.total, 0, "before any engagement existed -> all zero");
}

console.log("[29] Margins by tier — all active mentees grouped by bracket (computeTierMargins)");
{
  const today = "2026-09-17";
  const now = "2026-09-17 12:00:00";
  const inv = (
    id: number,
    serviceDate: string,
    amount: number,
    collected: number,
    item: string,
  ): MarginInvoiceInput => ({
    id,
    invoiceNumber: `#${id}`,
    serviceDate,
    issuedDate: serviceDate,
    dueDate: serviceDate,
    amount,
    collected,
    lineItems: [{ item, amount }],
    payments:
      collected > 0
        ? [{ datePaid: `${serviceDate} 09:00:00`, amount: collected, method: "Card" }]
        : [],
  });
  const mtg = (id: number, startRaw: string, engagementId: number | null): MarginMeetingInput => ({
    id,
    name: "Mentoring Call",
    isGroup: false,
    coachName: "Harry",
    engagementId,
    startDate: startRaw.slice(0, 10),
    startRaw,
    countsInEngagement: 1,
  });
  const eng = (
    id: number,
    name: string,
    startDate: string,
    opts: Partial<MarginEngagementInput> = {},
  ): MarginEngagementInput => ({
    id,
    name,
    startDate,
    endDate: null,
    isComplete: false,
    isCanceled: false,
    nextInvoiceDate: null,
    ...opts,
  });
  const FOUR = "MN Subscription | (4x Month) weekly";
  const TWO = "MN Subscription | (2x Month)";
  const ONE = "MN Subscription | (1x Month)";
  const weekly = (from: number, month: string, engagementId: number | null, n = 4) =>
    ["03", "10", "17", "24"]
      .slice(0, n)
      .map((d, i) => mtg(from + i, `2026-${month}-${d} 10:00:00`, engagementId));

  const members: TierMemberInput[] = [
    {
      // A: 4x, 3 paid months, 12 occurred (one with an unknown engagement), 2 upcoming.
      clientId: 1,
      name: "Amos",
      ownerCoachName: "Harry",
      invoices: [
        inv(1, "2026-06-01", 425, 425, FOUR),
        inv(2, "2026-07-01", 425, 425, FOUR),
        inv(3, "2026-08-01", 425, 425, FOUR),
      ],
      meetings: [
        ...weekly(100, "06", 1),
        ...weekly(110, "07", 1),
        ...weekly(120, "08", 1).map((m, i) => (i === 0 ? { ...m, engagementId: null } : m)),
        mtg(130, "2026-09-21 10:00:00", 1),
        mtg(131, "2026-09-28 10:00:00", 1),
      ],
      engagements: [eng(1, FOUR, "2026-06-01", { nextInvoiceDate: "2026-10-01" })],
    },
    {
      // B: 4x, 2 paid + 1 unpaid, 6 occurred → 8 paid for, 2 prepaid.
      clientId: 2,
      name: "Ben",
      ownerCoachName: "Caleb",
      invoices: [
        inv(4, "2026-07-01", 425, 425, FOUR),
        inv(5, "2026-08-01", 425, 425, FOUR),
        inv(6, "2026-09-01", 425, 0, FOUR),
      ],
      meetings: [...weekly(200, "07", 2), ...weekly(210, "08", 2, 2)],
      engagements: [eng(2, FOUR, "2026-07-01")],
    },
    {
      // C: moved 4x → 2x. The completed 4x history must not count anywhere.
      clientId: 3,
      name: "Chris",
      // Only July is paid; August's 2x meetings were delivered on an unpaid invoice.
      invoices: [
        inv(7, "2026-04-01", 425, 425, FOUR),
        inv(8, "2026-07-01", 265, 265, TWO),
        inv(9, "2026-08-01", 265, 0, TWO),
      ],
      meetings: [...weekly(300, "04", 3), ...weekly(310, "07", 4, 2), ...weekly(320, "08", 4, 2)],
      engagements: [
        eng(3, FOUR, "2026-04-01", { endDate: "2026-05-31", isComplete: true }),
        eng(4, TWO, "2026-07-01"),
      ],
    },
    {
      // D: brand-new 1x, nothing billed or delivered yet.
      clientId: 4,
      name: "Dan",
      invoices: [],
      meetings: [],
      engagements: [eng(5, ONE, "2026-09-15")],
    },
    {
      // E: not active (4x completed) → skipped.
      clientId: 5,
      name: "Eli",
      invoices: [inv(10, "2026-03-01", 425, 425, FOUR)],
      meetings: weekly(500, "03", 6),
      engagements: [eng(6, FOUR, "2026-03-01", { endDate: "2026-03-31", isComplete: true })],
    },
    {
      // F: two open tiers (odd but possible) with one unknown-engagement meeting → unassigned.
      clientId: 6,
      name: "Fred",
      invoices: [],
      meetings: [mtg(600, "2026-09-02 10:00:00", null)],
      engagements: [eng(7, FOUR, "2026-09-01"), eng(8, TWO, "2026-09-01")],
    },
  ];

  const rep = computeTierMargins({ members, today, now });
  eq(rep.hjgShare, 0.4, "default HJG share 40%");
  eq(rep.prices["4x"], 425, "default 4x price $425");
  eq(rep.prices["2x"], 265, "default 2x price $265");
  eq(rep.prices["1x"], 145, "default 1x price $145");
  eq(rep.activeMentees, 5, "active = A, B, C, D, F (E has nothing open)");
  eq(rep.inactiveSkipped, 1, "E skipped as inactive");
  eq(rep.unassignedMeetings, 1, "F's unknown-engagement meeting is unassigned (two open tiers)");

  const [t4, t2, t1] = rep.tiers;
  eq(t4.tier, "4x", "tiers ordered 4x, 2x, 1x");
  eq(t4.expectedHjgPerMonth, 170, "4x expected HJG per month = 425 × 40%");
  eq(t4.expectedMarginPerMeeting, 42.5, "4x expected margin per meeting = 170 ÷ 4");
  eq(t2.expectedMarginPerMeeting, 53, "2x expected = 265 × 40% ÷ 2 = $53.00");
  eq(t1.expectedMarginPerMeeting, 58, "1x expected = 145 × 40% ÷ 1 = $58.00");

  eq(t4.mentees, 3, "4x bracket: A, B, F");
  eq(t4.invoices.issued, 6, "4x invoices issued: A 3 + B 3");
  eq(t4.invoices.paid, 5, "4x paid: 5");
  eq(t4.invoices.unpaid, 1, "4x unpaid: B's September");
  eq(t4.money.collected, 2125, "4x collected: 1275 + 850");
  eq(t4.money.hjgCollected, 850, "4x HJG share: $850");
  eq(t4.avgBilledPerInvoice, 425, "4x avg billed per invoice = $425 (price assumption holds)");
  eq(t4.meetings.occurred, 18, "4x occurred: A 12 (incl. the unknown-engagement one) + B 6");
  eq(t4.meetings.upcoming, 2, "4x upcoming: A's two September meetings");
  eq(t4.meetings.paidFor, 20, "4x paid for: A 12 + B 8");
  eq(t4.meetings.prepaid, 2, "4x prepaid: B's 2");
  eq(t4.margin.perMeetingPaidFor, 42.5, "4x pooled margin per meeting paid for = 850 ÷ 20");
  eq(
    t4.margin.perMeetingDelivered,
    47.22,
    "4x pooled cash-basis = 850 ÷ 18 (inflated by B's prepay)",
  );
  eq(t4.margin.vsExpected, 0, "4x actual (paid-for) equals expected → Δ 0");
  eq(
    t4.margin.avgMenteePaidFor,
    42.5,
    "4x avg of mentees (paid-for) = 42.50 (A and B both; F has none)",
  );
  eq(t4.money.hjgEarned, 765, "4x HJG earned = A 510 + B 340 × 6/8 = 255");
  eq(t4.money.hjgDeferred, 85, "4x deferred = 850 − 765");
  const amos = t4.members.find((m) => m.name === "Amos")!;
  eq(amos.since, "2026-06-01", "member 'since' = open engagement start");
  eq(amos.marginPerMeetingPaidFor, 42.5, "Amos's own entitlement margin");
  eq(
    amos.meetingsOccurred,
    12,
    "Amos: unknown-engagement meeting assigned to his single open tier",
  );
  eq(amos.scheduled.openEnded, true, "Amos: open-ended subscription (no end date)");
  eq(amos.scheduled.nextInvoiceDate, "2026-10-01", "Amos: next invoice date carried");
  const fred4 = t4.members.find((m) => m.name === "Fred")!;
  eq(fred4.meetingsOccurred, 0, "Fred (two open tiers): unknown-engagement meeting not assigned");

  eq(t2.mentees, 2, "2x bracket: C, F");
  eq(t2.invoices.issued, 2, "2x invoices: C's two 2x months only (his 4x month excluded)");
  eq(t2.money.collected, 265, "2x collected: July only");
  eq(t2.invoices.unpaid, 1, "2x unpaid: August");
  eq(t2.meetings.occurred, 4, "2x occurred: C's four 2x meetings (his 4x meetings excluded)");
  eq(t2.meetings.paidFor, 2, "2x paid for: 1 paid invoice × 2");
  eq(t2.meetings.overDelivered, 2, "2x delivered beyond paid: August's two meetings");
  eq(t2.margin.perMeetingPaidFor, 53, "2x pooled = 106 ÷ 2 = $53.00");
  eq(t2.margin.perMeetingDelivered, 26.5, "2x cash basis = 106 ÷ 4 (understated: unpaid August)");
  eq(t2.margin.vsExpected, 0, "2x matches expected");

  eq(t1.mentees, 1, "1x bracket: D");
  eq(t1.invoices.issued, 0, "1x: nothing invoiced yet");
  eq(t1.margin.perMeetingPaidFor, null, "1x: no margin yet (no paid meetings)");
  eq(t1.margin.avgMenteePaidFor, null, "1x: no member figures yet");

  const all = rep.total;
  eq(all.tier, "all", "total row");
  eq(all.mentees, 6, "total bracket memberships = 3 + 2 + 1 (F counted in two brackets)");
  eq(all.money.hjgCollected, 956, "total HJG share = 850 + 106");
  eq(all.meetings.occurred, 22, "total occurred = 18 + 4");
  eq(all.meetings.paidFor, 22, "total paid for = 20 + 2");
  eq(
    all.meetings.prepaid,
    2,
    "total prepaid is GROSS across tiers (4x 2), not netted against 2x over-delivery",
  );
  eq(all.meetings.overDelivered, 2, "total over-delivered is gross too (2x 2)");
  eq(all.margin.perMeetingPaidFor, 43.45, "total pooled = 956 ÷ 22");
  eq(all.expectedMarginPerMeeting, 45.88, "blended expected = (510 + 212 + 58) ÷ (12 + 4 + 1)");
  eq(all.margin.vsExpected, -2.43, "total vs expected = 43.45 − 45.88");
  eq(all.members.length, 6, "total members list = every bracket membership");

  // Price / share overrides flow into expected figures, not the actuals.
  const custom = computeTierMargins({
    members,
    today,
    now,
    prices: { "4x": 400 },
    mentorShare: 0.5,
  });
  eq(custom.prices["4x"], 400, "4x price override");
  eq(custom.prices["2x"], 265, "other prices keep their defaults");
  eq(custom.tiers[0].expectedMarginPerMeeting, 50, "4x expected at $400 and 50% = $50.00");
  eq(custom.tiers[0].money.hjgCollected, 1062.5, "HJG share at 50% of $2,125");
  eq(custom.tiers[0].margin.perMeetingPaidFor, 53.13, "actual at 50% = 1062.5 ÷ 20");
  const bad = computeTierMargins({ members: [], today, prices: { "1x": -5 } });
  eq(bad.prices["1x"], 145, "a negative price override is ignored");
  eq(bad.activeMentees, 0, "no members → empty report");
  eq(bad.total.expectedMarginPerMeeting, null, "no members → no blended expectation");
}

console.log("[30] Pay stubs by email — recipient rules, email content, PDF layout + render");
{
  // --- addresses: one plain address, nothing a header could be split on ---
  for (const ok of ["harry@example.com", "a.b+pay@sub.example.org", "  X@Y.CO  "])
    assert(isValidEmail(ok), `valid: ${JSON.stringify(ok)}`);
  for (const bad of [
    "",
    "harry",
    "harry@",
    "@example.com",
    "harry@example",
    "harry@@example.com",
    "a@b@example.com",
    "Harry <harry@example.com>",
    "a@example.com, b@example.com",
    "a@example.com;b@example.com",
    "harry shenk@example.com",
    "harry@example.com\nBcc: x@evil.com",
    "harry@.example.com",
    "harry@example..com",
  ])
    assert(!isValidEmail(bad), `invalid: ${JSON.stringify(bad)}`);
  eq(normalizeEmail("  Harry@Example.COM "), "harry@example.com", "normalize trims + lowercases");
  eq(normalizeEmail("   "), null, "blank normalizes to null");

  // --- who a MENTOR's stub goes to ---
  const m1 = resolveMentorPayEmail({ payEmail: "Pay@X.org", caEmail: "ca@x.org" });
  eq(m1?.email, "pay@x.org", "mentor: pay-stub email wins over the CA email");
  eq(m1?.source, "pay-email", "mentor: source = pay-email");
  const m2 = resolveMentorPayEmail({ payEmail: "  ", caEmail: "ca@x.org" });
  eq(m2?.email, "ca@x.org", "mentor: blank override falls back to CoachAccountable");
  eq(m2?.source, "coachaccountable", "mentor: source = coachaccountable");
  eq(resolveMentorPayEmail({}), null, "mentor: nothing on file -> null");
  const m3 = resolveMentorPayEmail({ payEmail: "not-an-email", caEmail: "ca@x.org" });
  eq(m3?.email, "not-an-email", "mentor: a typed override wins even when malformed…");
  eq(m3?.valid, false, "…and is reported invalid (never a silent fallback to another address)");

  // --- who an HOURLY stub goes to ---
  const h1 = resolveHourlyPayEmail({
    profileEmail: "ruth@x.org",
    linkedCoach: { payEmail: "p@x.org", caEmail: "c@x.org" },
  });
  eq(h1?.email, "ruth@x.org", "hourly: the profile email wins");
  eq(h1?.source, "staff-profile", "hourly: source = staff-profile");
  const h2 = resolveHourlyPayEmail({
    profileEmail: null,
    linkedCoach: { payEmail: null, caEmail: "c@x.org" },
  });
  eq(h2?.email, "c@x.org", "hourly: blank profile -> the linked coach's CA email");
  eq(h2?.source, "coachaccountable", "hourly: linked-coach source kept");
  eq(
    resolveHourlyPayEmail({ profileEmail: "", linkedCoach: null }),
    null,
    "hourly: nothing on file -> null",
  );

  // --- a stub is sendable only while it matches its approved build ---
  assert(totalsMatch(707.64, 707.64), "totals match exactly");
  assert(totalsMatch(707.64, 707.65), "totals within a cent match (float/rounding slack)");
  assert(!totalsMatch(707.64, 707.66), "two cents apart -> stale stub");
  assert(!totalsMatch(707.64, 590.29), "a changed build -> stale stub");

  // --- double-send guard ---
  const now = Date.parse("2026-09-25T15:00:00Z");
  const at = (msAgo: number) => new Date(now - msAgo).toISOString();
  const log = [
    { to_email: "Harry@X.org", status: "sent", created_at: at(30_000) },
    { to_email: "old@x.org", status: "sent", created_at: at(RESEND_GUARD_MS + 1000) },
    { to_email: "fail@x.org", status: "failed", created_at: at(10_000) },
  ];
  assert(sentRecently(log, "harry@x.org", now), "guard: same address 30s ago (case-insensitive)");
  assert(!sentRecently(log, "old@x.org", now), "guard: outside the 2-minute window -> allowed");
  assert(!sentRecently(log, "fail@x.org", now), "guard: a FAILED attempt never blocks a retry");
  assert(!sentRecently(log, "new@x.org", now), "guard: a different address -> allowed");

  // --- the email itself: month only, never an amount ---
  eq(periodLabel("2026-06"), "June 2026", "period label");
  eq(firstNameOf("Harry Shenk"), "Harry", "first name");
  eq(firstNameOf("  "), "there", "no name -> 'there'");
  eq(
    paystubPdfFilename("Zoë O'Brien-Yoder", "2026-06"),
    "HJG-pay-stub-Zoe-O-Brien-Yoder-2026-06.pdf",
    "PDF filename is ASCII-safe",
  );
  eq(paystubPdfFilename("", "junk"), "HJG-pay-stub-staff-period.pdf", "filename fallbacks");
  const em = paystubEmailContent({ staffName: "Harry Shenk", ym: "2026-06", kind: "mentor" });
  eq(em.subject, "Your June 2026 pay stub from HJG", "subject names the month");
  assert(!/\$/.test(em.subject + em.text + em.html), "no dollar amounts in subject / text / html");
  assert(em.html.includes("Hi Harry,") && !em.html.includes("Shenk"), "greets by first name only");
  const hostile = paystubEmailContent({
    staffName: "<img/src=x>Eve Doe",
    ym: "2026-06",
    kind: "mentor",
  });
  assert(
    hostile.html.includes("Hi &lt;img/src=x&gt;Eve,") && !hostile.html.includes("<img"),
    "names are HTML-escaped (no injected markup)",
  );
  assert(em.text.includes("mentor payment statement"), "mentor wording");
  assert(
    em.text.endsWith("Derrick Wengerd - Admin & Finance\nHope Journey Guide") &&
      em.html.includes("Derrick Wengerd - Admin &amp; Finance<br/>Hope Journey Guide"),
    "signed by Admin & Finance",
  );
  assert(
    !/<style|var\(|display:\s*flex/i.test(em.html),
    "email HTML is client-safe (no <style>, var(), flex)",
  );
  const eh = paystubEmailContent({ staffName: "Ruth Beiler", ym: "2026-06", kind: "hourly" });
  assert(
    eh.text.includes("Hi Ruth,") && eh.text.includes("pay stub for June 2026"),
    "hourly wording",
  );

  // --- PDF layout from the SAME models the printed stubs use ---
  const srcA = {
    invoiceId: 4135,
    invoiceNumber: "4135",
    serviceDate: "2026-06-10",
    serviceMonth: "2026-06",
    invoiceDay: 10,
    slice: "this-month" as const,
    billed: 425,
    eligibleBilled: 425,
    collected: 425,
    elapsedFraction: 1 / 3,
    recognized: 425 * (2 / 3),
    tier: "4x",
    payments: [],
    lineItems: [
      { item: "MN Subscription | (4x Month) ($425)", amount: 425, status: "included" as const },
    ],
  } as import("../lib/pay.js").PayLineSource;
  const mkMentee = (i: number): import("../lib/pay.js").PayMenteeLine => ({
    clientId: i,
    clientName: `Mentee ${i} → test`,
    coachId: 900,
    billed: 425,
    collected: 425,
    invoiceDay: 10,
    recognizedThis: round2(425 * (2 / 3)),
    rolloverPrev: 0,
    earned: round2(425 * (2 / 3)),
    splitPct: 0.6,
    payout: round2(round2(425 * (2 / 3)) * 0.6),
    tier: "4x",
    sources: [{ ...srcA, invoiceId: 4000 + i, invoiceNumber: String(4000 + i) }],
  });
  const lines = [1, 2, 3].map(mkMentee);
  const approved = buildPayStubModel({
    coachName: "Harry Shenk",
    ym: "2026-06",
    splitPct: 0.6,
    status: "approved",
    lines,
    states: new Map([[2, { included: false, override: null, note: "left" }]]),
    pieces: [{ date: null, label: "New mentee onboarded", qty: 2, unitRate: 25 }],
    monthNote: "Thanks → great month ✓",
    generatedOn: "2026-07-17",
  });
  const doc = mentorStubPdfDoc(approved);
  eq(doc.pageSize, "LETTER", "PDF page size");
  eq(doc.watermark, undefined, "approved stub: no REVIEW COPY watermark");
  const table = (doc.content[2] as { table: { body: unknown[][] } }).table;
  eq(table.body.length, 1 + 3 + 1 + 1, "summary rows = header + 3 mentees + 1 piece + TOTAL");
  const totalRow = table.body[table.body.length - 1] as { text?: string }[];
  eq(totalRow[5]?.text, pdfUsd(approved.totals.payout), "PDF TOTAL payout = the model's payout");
  eq(totalRow[4]?.text, pdfUsd(approved.totals.earned), "PDF TOTAL earned = the model's earned");
  const docJson = JSON.stringify(doc.content);
  assert(!docJson.includes("→") && !docJson.includes("✓"), "no glyphs Roboto can't draw (→, ✓)");
  assert(docJson.includes("Thanks -> great month"), "typed arrows become '->'");
  assert(docJson.includes('"pageBreak":"before"'), "breakdown starts on a new page");
  eq(pdfUsd(-15), "−$15.00", "negative money uses the minus sign like the printed stub");
  const draft = mentorStubPdfDoc({ ...approved, approved: false });
  eq((draft.watermark as { text?: string } | undefined)?.text, "REVIEW COPY", "draft: watermark");

  const hourlyMixed = buildHourlyStubModel({
    staffName: "Dave Troyer",
    ym: "2026-06",
    rate: 22,
    entries: [
      { date: "2026-06-03", label: "Intake", hours: 6.5, rate: null },
      { date: "2026-06-10", label: "Training", hours: 4, rate: 40 },
    ],
    pieces: [{ date: null, label: "New mentee", qty: 8, unitRate: 25 }],
    adjustment: -15,
    status: "approved",
    generatedOn: "2026-07-17",
  });
  const hdoc = hourlyStubPdfDoc(hourlyMixed);
  const ht = (hdoc.content[2] as { table: { body: unknown[][]; widths: unknown[] } }).table;
  eq(ht.widths.length, 5, "hourly: a Rate column appears when rates vary");
  eq(
    ht.body.length,
    1 + 2 + 1 + 1 + 1 + 1,
    "hourly rows = head + 2 lines + piece head + piece + adj + TOTAL",
  );
  const hTotal = ht.body[ht.body.length - 1] as { text?: string }[];
  eq(hTotal[4]?.text, pdfUsd(hourlyMixed.total), "hourly PDF TOTAL = the model's total");
  const hplain = hourlyStubPdfDoc(
    buildHourlyStubModel({
      staffName: "Ruth Beiler",
      ym: "2026-06",
      rate: 20,
      entries: [{ date: "2026-06-02", label: "Books", hours: 10, rate: null }],
      status: "approved",
      generatedOn: "2026-07-17",
    }),
  );
  eq(
    (hplain.content[2] as { table: { widths: unknown[] } }).table.widths.length,
    4,
    "hourly: no Rate column on a single-rate sheet",
  );

  // --- real bytes: pdfmake renders both layouts, incl. a long multi-page stub ---
  const fontDir = fileURLToPath(new URL("../node_modules/pdfmake/fonts/Roboto/", import.meta.url));
  pdfmake.setFonts({
    Roboto: {
      normal: fontDir + "Roboto-Regular.ttf",
      bold: fontDir + "Roboto-Medium.ttf",
      italics: fontDir + "Roboto-Italic.ttf",
      bolditalics: fontDir + "Roboto-MediumItalic.ttf",
    },
  });
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy((path) => path.startsWith(fontDir));
  const pages = (b: Buffer) => (b.toString("latin1").match(/\/Type \/Page[^s]/g) ?? []).length;
  const mBytes = await pdfmake.createPdf(doc).getBuffer();
  assert(mBytes.subarray(0, 5).toString() === "%PDF-", "mentor stub renders to a real PDF");
  eq(pages(mBytes), 2, "mentor stub = summary page + breakdown page");
  const hBytes = await pdfmake.createPdf(hdoc).getBuffer();
  assert(hBytes.subarray(0, 5).toString() === "%PDF-", "hourly stub renders to a real PDF");
  eq(pages(hBytes), 1, "hourly stub fits one page");
  const big = buildPayStubModel({
    coachName: "Big Roster",
    ym: "2026-06",
    splitPct: 0.6,
    status: "approved",
    lines: Array.from({ length: 40 }, (_, i) => mkMentee(i + 1)),
    states: new Map(),
    generatedOn: "2026-07-17",
  });
  const bBytes = await pdfmake.createPdf(mentorStubPdfDoc(big)).getBuffer();
  assert(pages(bBytes) >= 4, `40-mentee stub flows across pages (got ${pages(bBytes)})`);
  assert(bBytes.length < 400_000, `40-mentee PDF stays small for email (${bBytes.length} bytes)`);
}

console.log("[31] Build payout save on an unmigrated database (lib/schemaFallback)");
{
  // The exact PostgREST message the user hit (piece work + approve, 9971 unapplied).
  const userMsg =
    "Could not find the 'split_override' column of 'payout_builds' in the schema cache";
  eq(missingColumnFromError(userMsg), "split_override", "PGRST204 names the missing column");
  eq(
    missingColumnFromError('column "piece_items" of relation "payout_builds" does not exist'),
    "piece_items",
    "Postgres 42703 (write) names the column",
  );
  eq(
    missingColumnFromError("column payout_builds.payment_ref does not exist"),
    "payment_ref",
    "Postgres 42703 (read) names the column",
  );
  eq(
    missingColumnFromError('new row violates row-level security policy for table "payout_builds"'),
    null,
    "an RLS failure is not a missing column",
  );

  const row = { coach_id: 7, service_month: "2026-08", split_override: null, piece_items: [] };
  // The user's case: piece work, no split override → drop the empty column, retry.
  const dropSplit = saveFallback(
    userMsg,
    row,
    PAYOUT_BUILD_COLUMN_MIGRATIONS,
    new Set(["split_override"]),
  );
  eq("drop" in dropSplit ? dropSplit.drop : "error", "split_override", "null split → dropped");
  // A split override set → the hint names 9971, never 9964 (the original bug).
  const needSplit = saveFallback(userMsg, row, PAYOUT_BUILD_COLUMN_MIGRATIONS, new Set());
  const needSplitMsg = "error" in needSplit ? needSplit.error : "";
  assert(needSplitMsg.includes("9971_payout_build_split.sql"), "split set → names 9971");
  assert(!needSplitMsg.includes("9964"), "split set → does not blame 9964");
  assert(needSplitMsg.startsWith(userMsg), "the database's own message is kept first");
  // Piece work on a pre-9964 database → names 9964.
  const piecesMsg =
    "Could not find the 'piece_items' column of 'payout_builds' in the schema cache";
  const needPieces = saveFallback(piecesMsg, row, PAYOUT_BUILD_COLUMN_MIGRATIONS, new Set());
  assert(
    "error" in needPieces && needPieces.error.includes("9964_pay_piece_work.sql"),
    "piece work on a pre-9964 database → names 9964",
  );
  // Anything the map doesn't own, or a column already dropped, passes through.
  const rls = 'new row violates row-level security policy for table "payout_builds"';
  const other = saveFallback(rls, row, PAYOUT_BUILD_COLUMN_MIGRATIONS, new Set(["split_override"]));
  eq("error" in other ? other.error : "", rls, "non-schema error passes through unchanged");
  const unowned = saveFallback(
    "Could not find the 'notes' column of 'payout_builds' in the schema cache",
    row,
    PAYOUT_BUILD_COLUMN_MIGRATIONS,
    new Set(["notes"]),
  );
  assert("error" in unowned, "a column no migration here owns is never dropped");
  const gone = saveFallback(
    userMsg,
    { coach_id: 7 },
    PAYOUT_BUILD_COLUMN_MIGRATIONS,
    new Set(["split_override"]),
  );
  assert("error" in gone, "a column already dropped stops the loop (termination)");
  const inherited = saveFallback(
    "Could not find the 'constructor' column of 'payout_builds' in the schema cache",
    row,
    PAYOUT_BUILD_COLUMN_MIGRATIONS,
    new Set(["constructor"]),
  );
  assert("error" in inherited, "an inherited object key is never treated as an owned column");

  // Every mix of applied migrations × what the build carries, through the real
  // retry loop against a fake PostgREST that — like Plan.hs (S.toList over a Set
  // of payload keys) — rejects the ALPHABETICALLY-FIRST missing column.
  const BASE = ["coach_id", "service_month", "status", "built_total", "computed_total"];
  const fakeSave = (cols: Set<string>, saved: Record<string, unknown>[]) => {
    return (r: Record<string, unknown>) => {
      const missing = Object.keys(r)
        .sort()
        .find((k) => !cols.has(k));
      if (missing) {
        return Promise.resolve({
          error: {
            message: `Could not find the '${missing}' column of 'payout_builds' in the schema cache`,
          },
        });
      }
      saved.push({ ...r });
      return Promise.resolve({ error: null });
    };
  };
  for (const has9964 of [false, true]) {
    for (const has9971 of [false, true]) {
      for (const withPieces of [false, true]) {
        for (const withSplit of [false, true]) {
          const cols = new Set(BASE);
          if (has9964) cols.add("piece_items").add("pieces_total");
          if (has9971) cols.add("split_override");
          const pieces = withPieces
            ? [{ date: null, label: "New mentee", qty: 8, unitRate: 25 }]
            : [];
          const build = {
            coach_id: 7,
            service_month: "2026-08",
            status: "approved",
            built_total: 1200,
            computed_total: 1000,
            split_override: withSplit ? 0.5 : null,
            piece_items: pieces,
            pieces_total: withPieces ? 200 : 0,
          };
          const droppable = new Set<string>();
          if (!withSplit) droppable.add("split_override");
          if (!withPieces) droppable.add("piece_items").add("pieces_total");
          const saved: Record<string, unknown>[] = [];
          let err = "";
          try {
            await saveWithFallback(
              build,
              fakeSave(cols, saved),
              PAYOUT_BUILD_COLUMN_MIGRATIONS,
              droppable,
            );
          } catch (e) {
            err = (e as Error).message;
          }
          const tag = `9964 ${has9964 ? "on" : "off"}, 9971 ${has9971 ? "on" : "off"}, pieces ${withPieces ? "yes" : "no"}, split ${withSplit ? "yes" : "no"}`;
          const blocked9964 = withPieces && !has9964;
          const blocked9971 = withSplit && !has9971;
          if (!blocked9964 && !blocked9971) {
            eq(saved.length, 1, `${tag}: saves`);
            const s = saved[0] ?? {};
            if (withPieces) eq(s.pieces_total, 200, `${tag}: piece work persisted`);
            if (withSplit) eq(s.split_override, 0.5, `${tag}: split override persisted`);
          } else {
            eq(saved.length, 0, `${tag}: refuses to save without the data`);
            // PostgREST reports piece_items before split_override, so 9964 first.
            const want = blocked9964 ? "9964_pay_piece_work.sql" : "9971_payout_build_split.sql";
            assert(err.includes(want), `${tag}: error names ${want}`);
          }
        }
      }
    }
  }
  // saveWithFallback retries on a copy: the caller's row keeps every column.
  const mine = { coach_id: 7, service_month: "2026-08", split_override: null };
  await saveWithFallback(
    mine,
    fakeSave(new Set(["coach_id", "service_month"]), []),
    PAYOUT_BUILD_COLUMN_MIGRATIONS,
    new Set(["split_override"]),
  );
  assert("split_override" in mine, "caller's row is not mutated by the retries");
}

console.log("[32] Hourly work on a mentor build (summary, stub, CSV, standing rate, 9961)");
{
  // The line model moved to lib/hourlyLines; lib/hourlyPay re-exports the SAME
  // functions, so the Hourly staff path is untouched.
  eq(laborTotal === hourlyLines.laborTotal, true, "hourlyPay re-exports hourlyLines.laborTotal");
  eq(parseEntries === hourlyLines.parseEntries, true, "hourlyPay re-exports parseEntries");

  // Two engine lines ($300 + $200), 8 new-mentee pieces ($200), and hourly work:
  // 10 h at the $30 default + 2 h of training at a $45 per-line rate = $390.
  const lines: BuildLineInput[] = [
    { clientId: 1, payout: 300, splitPct: 0.6 },
    { clientId: 2, payout: 200, splitPct: 0.6 },
  ];
  const pieces = [{ date: null, label: "New mentee", qty: 8, unitRate: 25 }];
  const hrs = [
    { date: "2026-08-04", label: "Admin", hours: 10, rate: null },
    { date: "2026-08-12", label: "Training delivery", hours: 2, rate: 45 },
    { date: null, label: "", hours: 0, rate: null }, // blank editor row — ignored
  ];
  const sum = summarizeBuild(lines, new Map(), null, pieces, hrs, 30);
  eq(sum.hourlyPay, 390, "hourly pay = 10 × $30 + 2 × $45");
  eq(sum.hours, 12, "hours total (blank row ignored)");
  eq(sum.computedTotal, 500, "engine total never includes hourly (or piece work)");
  eq(sum.builtTotal, 1090, "built total = 500 lines + 200 pieces + 390 hourly");
  eq(sum.delta, 590, "review delta = the extras (the engine knows nothing about them)");
  // The Split % is a REVENUE share — hourly is paid in full whatever it says.
  const split = summarizeBuild(lines, new Map(), 0.3, pieces, hrs, 30);
  eq(split.hourlyPay, 390, "a 30% split override leaves hourly pay untouched");
  const none = summarizeBuild(lines, new Map());
  eq(none.hourlyPay, 0, "no hourly work by default");
  eq(none.builtTotal, 500, "no extras → built = engine");

  // Stub model: revenue share + piece work + hourly, each on its own line.
  const mkSrc = (): import("../lib/pay.js").PayLineSource => ({
    invoiceId: 1,
    invoiceNumber: "1",
    serviceDate: "2026-08-10",
    serviceMonth: "2026-08",
    invoiceDay: 10,
    slice: "this-month",
    billed: 425,
    eligibleBilled: 425,
    collected: 425,
    elapsedFraction: 1 / 3,
    recognized: 425 * (2 / 3),
    tier: "4x",
    payments: [],
    lineItems: [
      {
        item: "MN Subscription | (4x Month) Zoom Meetings (X) ($425)",
        amount: 425,
        status: "included",
      },
    ],
  });
  const line = {
    clientId: 1,
    clientName: "A",
    coachId: 9,
    billed: 425,
    collected: 425,
    invoiceDay: 10,
    recognizedThis: round2(425 * (2 / 3)),
    rolloverPrev: 0,
    earned: round2(425 * (2 / 3)),
    splitPct: 0.6,
    payout: round2(round2(425 * (2 / 3)) * 0.6),
    tier: "4x",
    sources: [mkSrc()],
  } as import("../lib/pay.js").PayMenteeLine;
  const stub = buildPayStubModel({
    coachName: "Caleb",
    ym: "2026-08",
    splitPct: 0.6,
    status: "approved",
    lines: [line],
    states: new Map(),
    pieces,
    hours: hrs,
    hourlyRate: 30,
    generatedOn: "2026-09-25",
  });
  eq(stub.hourlyPay, 390, "stub carries the hourly total");
  eq(stub.hoursTotal, 12, "stub carries the hours");
  eq(stub.hours.length, 2, "stub drops the blank hourly row");
  eq(stub.hourlyMixedRates, true, "a $45 line on a $30 default → rates vary");
  eq(
    stub.totals.payout,
    round2(stub.totals.linePayout + 200 + 390),
    "check = revenue share + piece work + hourly",
  );
  eq(stub.totals.delta, 0, "delta covers review changes only — extras are not 'adjustments'");
  // With invoice sources the split DOES reprice the revenue share — hourly stays.
  const splitStub = buildPayStubModel({
    coachName: "Caleb",
    ym: "2026-08",
    splitPct: 0.6,
    splitOverride: 0.3,
    status: "approved",
    lines: [line],
    states: new Map(),
    hours: hrs,
    hourlyRate: 30,
    generatedOn: "2026-09-25",
  });
  eq(splitStub.hourlyPay, 390, "split override: hourly pay unchanged on the stub");
  eq(
    splitStub.totals.linePayout,
    round2(round2(425 * (2 / 3)) * 0.3),
    "split override: revenue share repriced at 30%",
  );
  const stubHtml = payStubHtml(stub);
  eq(stubHtml.includes("Training delivery"), true, "hourly line printed on the stub");
  eq(stubHtml.includes(">hourly</span>"), true, "hourly rows tagged");
  eq(stubHtml.includes("<span>Hourly work</span>"), true, "hero card lists hourly work");
  eq(stubHtml.includes("<span>Revenue share</span>"), true, "hero card lists the revenue share");
  eq(stubHtml.includes("Review adjustments"), false, "no review row when review changed nothing");
  eq(stubHtml.includes("Hourly work is paid in full"), true, "fine print explains hourly pay");
  eq(stubHtml.includes("2 h × $45.00/h"), true, "per-line rate shown on its row");
  eq(stubHtml.includes("<script"), false, "no scripts in the hourly mentor stub");
  // The emailed PDF (lib/payStubPdf) carries the same hourly lines and total.
  const pdfDoc = mentorStubPdfDoc(stub);
  const pdfTable = (pdfDoc.content[2] as { table: { body: unknown[][] } }).table;
  eq(
    pdfTable.body.length,
    1 + 1 + 1 + 2 + 1,
    "PDF rows = header + mentee + piece + 2 hourly + TOTAL",
  );
  const pdfTotal = pdfTable.body[pdfTable.body.length - 1] as { text?: string }[];
  eq(pdfTotal[5]?.text, pdfUsd(stub.totals.payout), "PDF TOTAL = revenue share + piece + hourly");
  const pdfJson = JSON.stringify(pdfDoc.content);
  eq(pdfJson.includes("Training delivery"), true, "hourly line printed in the PDF");
  eq(pdfJson.includes("PIECE WORK + HOURLY"), true, "PDF shares one card for both extras");
  eq(pdfJson.includes("HJG adjustments"), false, "PDF: extras are never 'adjustments'");
  eq(pdfJson.includes("Hourly work is paid in full"), true, "PDF fine print explains hourly");
  const hourlyPdf = await pdfmake.createPdf(pdfDoc).getBuffer();
  assert(hourlyPdf.length > 1000, `hourly mentor PDF renders (${hourlyPdf.length} bytes)`);
  // A plain stub (no extras) reads exactly as before; with an override it shows
  // the classic two review rows and no component rows.
  const plainStub = payStubHtml(
    buildPayStubModel({
      coachName: "Caleb",
      ym: "2026-08",
      splitPct: 0.6,
      status: "approved",
      lines: [line],
      states: new Map([[1, { included: true, override: 100, note: "agreed" }]]),
      generatedOn: "2026-09-25",
    }),
  );
  eq(plainStub.includes("Calculated before HJG review"), true, "plain stub keeps its review rows");
  eq(plainStub.includes("<span>Revenue share</span>"), false, "plain stub has no component rows");
  eq(plainStub.includes("Hourly work"), false, "plain stub never mentions hourly work");
  // Extras + a review override: the revenue-share review rows are relabeled.
  const both = buildPayStubModel({
    coachName: "Caleb",
    ym: "2026-08",
    splitPct: 0.6,
    status: "approved",
    lines: [line],
    states: new Map([[1, { included: true, override: 100, note: "agreed" }]]),
    hours: hrs,
    hourlyRate: 30,
    generatedOn: "2026-09-25",
  });
  eq(both.totals.delta, round2(100 - line.payout), "delta = the override's change only");
  eq(
    payStubHtml(both).includes("Revenue share before HJG review"),
    true,
    "with extras, the engine row names the revenue share",
  );

  // CSV: piece + hourly rows sit in the payout CSV and foot to the TOTAL.
  const extra = extraPayCsvRows(pieces, hrs, 30);
  eq(extra.length, 3, "one CSV row per piece line + per hourly line");
  eq(
    extra.every((r) => r.length === PAYOUT_DETAIL_CSV_COLUMNS.length),
    true,
    "extra rows align to the CSV columns",
  );
  const effIdx = PAYOUT_DETAIL_CSV_COLUMNS.indexOf("Effective payout");
  eq(
    round2(extra.reduce((t, r) => t + Number(r[effIdx] || 0), 0)),
    590,
    "extra rows sum to piece work + hourly",
  );
  eq(String(extra[2][0]).startsWith("Hourly work: Training delivery"), true, "hourly row named");
  eq(extraPayCsvRows([], [], 0).length, 0, "no extras → no extra rows");

  // Standing rate: the latest OTHER month before ym, else the latest after it.
  const bs = [
    { coachId: 9, serviceMonth: "2026-06", hourlyRate: 25 },
    { coachId: 9, serviceMonth: "2026-07", hourlyRate: 30 },
    { coachId: 9, serviceMonth: "2026-08", hourlyRate: 99 }, // the month being built
    { coachId: 9, serviceMonth: "2026-10", hourlyRate: 35 },
    { coachId: 9, serviceMonth: "2026-11", hourlyRate: null },
    { coachId: 4, serviceMonth: "2026-07", hourlyRate: 50 }, // another mentor
  ];
  eq(standingHourlyRate(bs, 9, "2026-08"), 30, "pre-fill = latest earlier month's rate");
  eq(standingHourlyRate(bs, 9, "2026-05"), 35, "editing an old month → latest later rate");
  eq(standingHourlyRate(bs, 7, "2026-08"), 0, "a mentor with no rate yet → 0");

  // Saving on a pre-9961 database: hours carry data → names 9961; none → saves.
  const BASE = ["coach_id", "service_month", "piece_items", "pieces_total", "split_override"];
  for (const withHours of [false, true]) {
    const saved: Record<string, unknown>[] = [];
    let err = "";
    const droppable = new Set<string>();
    if (!withHours) droppable.add("hour_items").add("hourly_rate").add("hours_pay_total");
    try {
      await saveWithFallback(
        {
          coach_id: 9,
          service_month: "2026-08",
          piece_items: [],
          pieces_total: 0,
          split_override: null,
          hour_items: withHours ? hrs.slice(0, 2) : [],
          hourly_rate: 30,
          hours_pay_total: withHours ? 390 : 0,
        },
        (r) => {
          const missing = Object.keys(r)
            .sort()
            .find((k) => !BASE.includes(k));
          if (missing)
            return Promise.resolve({
              error: {
                message: `Could not find the '${missing}' column of 'payout_builds' in the schema cache`,
              },
            });
          saved.push(r);
          return Promise.resolve({ error: null });
        },
        PAYOUT_BUILD_COLUMN_MIGRATIONS,
        droppable,
      );
    } catch (e) {
      err = (e as Error).message;
    }
    if (withHours) {
      eq(saved.length, 0, "pre-9961 + hourly work → refuses to save without it");
      eq(err.includes("9961_payout_build_hours.sql"), true, "…and names 9961");
    } else {
      eq(saved.length, 1, "pre-9961 + no hourly work → saves");
      eq("hour_items" in (saved[0] ?? {}), false, "…without the hourly columns");
    }
  }
}

console.log("[33] Mentor pay cost by month — piece work + hourly as a cost (computeMentorPayCost)");
{
  const today = "2026-09-25";
  const now = "2026-09-25 12:00:00";
  const FOUR = "MN Subscription | (4x Month) weekly";
  const TWO = "MN Subscription | (2x Month)";
  const inv = (id: number, serviceDate: string, amount: number, collected: number, item: string) =>
    ({
      id,
      invoiceNumber: `#${id}`,
      serviceDate,
      issuedDate: serviceDate,
      dueDate: serviceDate,
      amount,
      collected,
      lineItems: [{ item, amount }],
      payments: collected > 0 ? [{ datePaid: serviceDate, amount: collected, method: "Card" }] : [],
    }) as MarginInvoiceInput;
  const mtg = (id: number, startRaw: string, engagementId: number | null) =>
    ({
      id,
      name: "Mentoring Call",
      isGroup: false,
      coachName: "Harry",
      engagementId,
      startDate: startRaw.slice(0, 10),
      startRaw,
      countsInEngagement: 1,
    }) as MarginMeetingInput;
  const eng = (id: number, name: string, startDate: string, isComplete = false) =>
    ({
      id,
      name,
      startDate,
      endDate: null,
      isComplete,
      isCanceled: false,
      nextInvoiceDate: null,
    }) as MarginEngagementInput;
  const members = [
    {
      // A: 4x — Jun $425, Aug $425 (Jul unpaid: $0 collected), 4 meetings a month.
      invoices: [
        inv(1, "2026-06-01", 425, 425, FOUR),
        inv(2, "2026-07-01", 425, 0, FOUR),
        inv(3, "2026-08-01", 425, 425, FOUR),
      ],
      meetings: ["06", "07", "08"].flatMap((m, k) =>
        ["03", "10", "17", "24"].map((d, i) => mtg(100 + k * 10 + i, `2026-${m}-${d} 10:00:00`, 1)),
      ),
      engagements: [eng(1, FOUR, "2026-06-01")],
    },
    {
      // B: graduated 2x — Jun + Jul $265 each, 2 meetings a month; still counts.
      invoices: [inv(10, "2026-06-05", 265, 265, TWO), inv(11, "2026-07-05", 265, 265, TWO)],
      meetings: [
        mtg(200, "2026-06-08 10:00:00", 2),
        mtg(201, "2026-06-22 10:00:00", 2),
        mtg(202, "2026-07-08 10:00:00", 2),
        mtg(203, "2026-07-22 10:00:00", 2),
      ],
      engagements: [eng(2, TWO, "2026-06-05", true)],
    },
  ];
  const builds = [
    // Harry, Jun: piece work $200 + 10 h hourly $300 — approved.
    {
      coachId: 7,
      coachName: "Harry",
      serviceMonth: "2026-06",
      approved: true,
      piecesTotal: 200,
      hourlyPay: 300,
      hours: 10,
    },
    // Harry, Aug: hourly only — still a DRAFT → reported, not counted.
    {
      coachId: 7,
      coachName: "Harry",
      serviceMonth: "2026-08",
      approved: false,
      piecesTotal: 0,
      hourlyPay: 150,
      hours: 5,
    },
    // Caleb, Aug: hourly $90 (3 h) — approved.
    {
      coachId: 8,
      coachName: "Caleb",
      serviceMonth: "2026-08",
      approved: true,
      piecesTotal: 0,
      hourlyPay: 90,
      hours: 3,
    },
    // A build with no extras never shows up; one before the range is filtered.
    {
      coachId: 8,
      coachName: "Caleb",
      serviceMonth: "2026-07",
      approved: true,
      piecesTotal: 0,
      hourlyPay: 0,
      hours: 0,
    },
    {
      coachId: 8,
      coachName: "Caleb",
      serviceMonth: "2026-02",
      approved: true,
      piecesTotal: 25,
      hourlyPay: 0,
      hours: 0,
    },
  ];
  const rep = computeMentorPayCost({
    members,
    builds,
    today,
    now,
    mentorShare: 0.6,
    fromYm: "2026-05",
    toYm: "2026-09",
  });
  eq(
    rep.months.map((m) => m.month).join(","),
    "2026-05,2026-06,2026-07,2026-08,2026-09",
    "every month in range",
  );
  const [may, jun, jul, aug, sep] = rep.months;
  eq(may.collected + may.meetings + may.extraPay, 0, "an empty month shows as zeros");
  eq(jun.collected, 690, "Jun collected = 425 + 265 (graduated mentee still counts)");
  eq(jun.hjgShare, 276, "Jun HJG share = 690 × 40%");
  eq(jun.pieceWork, 200, "Jun piece work (approved)");
  eq(jun.hourlyPay, 300, "Jun hourly (approved)");
  eq(jun.extraPay, 500, "Jun extras = 200 + 300");
  eq(jun.hjgNet, -224, "Jun HJG net = 276 − 500 (the extras can outrun the share)");
  eq(jun.meetings, 6, "Jun meetings delivered = 4 + 2");
  eq(jun.marginPerMeeting, 46, "Jun $/mtg before = 276 ÷ 6");
  eq(jun.netMarginPerMeeting, -37.33, "Jun $/mtg after = −224 ÷ 6");
  eq(jul.collected, 265, "Jul collected = the unpaid 4x counts $0 + 265");
  eq(jul.extraPay, 0, "a build with no extras adds nothing");
  eq(aug.hourlyPay, 90, "Aug hourly = Caleb's approved 90 only");
  eq(aug.draftBuilds, 1, "Aug: Harry's draft is reported…");
  eq(aug.draftExtraPay, 150, "…with its amount…");
  eq(aug.hjgNet, round2(425 * 0.4 - 90), "…but not taken off HJG's share");
  eq(sep.inProgress, true, "today's month is flagged in progress");
  eq(aug.inProgress, false, "earlier months are not");
  eq(rep.total.pieceWork, 200, "the Feb build is outside the range");
  eq(
    rep.total.hjgShare,
    round2(rep.months.reduce((t, m) => t + m.hjgShare, 0)),
    "total HJG share foots to the monthly column",
  );
  eq(
    rep.total.hjgNet,
    round2(rep.months.reduce((t, m) => t + m.hjgNet, 0)),
    "total HJG net foots to the monthly column",
  );
  eq(rep.total.extraPay, 590, "total extras = 500 + 90");
  eq(rep.total.hours, 13, "total hourly hours = 10 + 3");
  eq(rep.total.extraShareOfHjg, round2(590 / rep.total.hjgShare), "extras as a share of HJG's");
  eq(rep.mentors.map((m) => m.coachName).join(","), "Harry,Caleb", "mentors, most extra pay first");
  eq(rep.mentors[0].months, 1, "Harry: one approved month with extras (the draft is not one)");
  eq(rep.mentors[1].hourlyPay, 90, "Caleb's hourly");
  // The share assumption moves HJG's share, never the actual extras.
  const half = computeMentorPayCost({
    members,
    builds,
    today,
    now,
    mentorShare: 0.5,
    fromYm: "2026-05",
  });
  eq(half.months[1].hjgShare, 345, "at 50%: Jun HJG share = 690 × 50%");
  eq(half.total.extraPay, 590, "…and the extras are unchanged");
  // "All" starts at the earliest month with any data (the Feb build).
  const all = computeMentorPayCost({ members, builds, today, now });
  eq(all.months[0].month, "2026-02", "All starts at the earliest data month");
  eq(all.total.pieceWork, 225, "All includes the Feb piece work");
  const empty = computeMentorPayCost({ members: [], builds: [], today, now, fromYm: "2026-09" });
  eq(empty.months.length, 1, "no data → just the months asked for");
  eq(empty.total.netMarginPerMeeting, null, "no meetings → no per-meeting figure");
}

console.log("[34] Pipeline timing legs with members (computePipelineLegs, Metrics 011)");
{
  const today = "2026-12-02";
  const mk = (o: Partial<EffectiveMentee> & { id: string }): EffectiveMentee =>
    ({
      clientId: null,
      name: o.id,
      ownerCoachName: null,
      discoveryDate: null,
      jumpstartDate: null,
      tier4xDate: null,
      tier2xDate: null,
      tier1xDate: null,
      graduationDate: null,
      startDate: o.discoveryDate ?? null,
      isTest: false,
      ...o,
    }) as EffectiveMentee;
  const mentees = [
    // Meeting comes before the 4x engagement is created → ends by meeting.
    mk({ id: "Ann", clientId: 1, discoveryDate: "2026-02-01", jumpstartDate: "2026-03-01" }),
    // 4x engagement created before any 1-on-1 → ends by engagement.
    mk({ id: "Ben", clientId: 2, discoveryDate: "2026-03-01", ownerCoachName: "Harry" }),
    // Started before the floor → out of both JYF legs, still in the later ones.
    mk({
      id: "Old",
      clientId: 3,
      discoveryDate: "2025-06-01",
      tier4xDate: "2025-08-01",
      tier2xDate: "2025-12-01",
    }),
    // Started in 2026 but has no JYF course record → not measurable.
    mk({ id: "NoCourse", clientId: 4, discoveryDate: "2026-04-01", jumpstartDate: "2026-04-10" }),
    // In JYF, no meeting or 4x engagement yet → in dc_js only.
    mk({ id: "Waiting", clientId: 5, discoveryDate: "2026-10-01" }),
    mk({ id: "Test", clientId: 6, discoveryDate: "2026-02-01", isTest: true }),
  ];
  const inputs: PipelineLegInputs = {
    hasCourseData: true,
    jyfStartByClient: new Map([
      [1, "2026-02-11"],
      [2, "2026-03-21"],
      [3, "2025-06-15"],
      [5, "2026-10-08"],
      [6, "2026-02-02"],
    ]),
    meetingsByClient: new Map([
      // One before the JYF date (ignored), then the one that counts.
      [1, ["2026-02-05", "2026-03-13", "2026-04-01"]],
      [2, ["2026-05-01"]],
      // A booked future meeting has not happened yet.
      [5, ["2026-12-20"]],
    ]),
    tier4xCreatedByClient: new Map([
      [1, ["2026-03-20"]],
      [2, ["2026-04-10"]],
    ]),
  };
  const legs = computePipelineLegs(mentees, inputs, today);
  const by = new Map(legs.map((l) => [l.key, l]));
  const dc = by.get("dc_js")!;
  eq(dc.members.map((m) => m.name).join(","), "Ben,Ann,Waiting", "dc_js members, longest first");
  eq(dc.n, 3, "dc_js n (pre-2026, no-course and test mentees left out)");
  eq(dc.members[1].from, "2026-02-01", "Ann: from = discovery call");
  eq(dc.members[1].to, "2026-02-11", "Ann: to = JYF course start, not the JumpStart stage date");
  eq(dc.members[1].days, 10, "Ann: 10 days");
  eq(dc.avgDays, 12, "dc_js avg = (20+10+7)/3");
  eq(dc.medianDays, 10, "dc_js median");
  eq(dc.startedSince, "2026-01-01", "dc_js carries the start-date floor");
  eq(dc.jyfFallback, false, "course data present → no fallback");
  eq(dc.members[0].ownerCoachName, "Harry", "member carries the mentor");

  const js = by.get("js_4x")!;
  eq(js.n, 2, "js_4x n (Waiting has no end point yet)");
  const ann = js.members.find((m) => m.name === "Ann")!;
  eq(ann.from, "2026-02-11", "Ann: js_4x starts at the JYF date");
  eq(ann.to, "2026-03-13", "Ann: first 1-on-1 on/after JYF beats the 4x creation");
  eq(ann.toBasis, "meeting", "Ann: ended by meeting");
  eq(ann.days, 30, "Ann: 30 days");
  const ben = js.members.find((m) => m.name === "Ben")!;
  eq(ben.to, "2026-04-10", "Ben: 4x engagement created before the first meeting");
  eq(ben.toBasis, "engagement", "Ben: ended by engagement");
  eq(ben.days, 20, "Ben: 20 days");
  eq(js.avgDays, 25, "js_4x avg");

  // Later legs: unchanged rule, all-time, and they list members too.
  const l42 = by.get("4x_2x")!;
  eq(l42.n, 1, "4x_2x still counts the pre-2026 mentee");
  eq(l42.members[0].days, 122, "Old: Aug 1 → Dec 1");
  eq(l42.startedSince, null, "later legs have no start-date floor");
  eq(l42.members[0].toBasis, null, "no end basis outside js_4x");

  // A custom floor moves who counts.
  const all = computePipelineLegs(mentees, inputs, today, "2025-01-01");
  eq(all.find((l) => l.key === "dc_js")!.n, 4, "floor 2025 → Old counts in dc_js");

  // No course data → the JumpStart stage date stands in, and the leg says so.
  const fb = computePipelineLegs(mentees, { ...inputs, hasCourseData: false }, today);
  const fbDc = fb.find((l) => l.key === "dc_js")!;
  eq(fbDc.jyfFallback, true, "fallback flagged");
  eq(fbDc.members.map((m) => m.name).join(","), "Ann,NoCourse", "fallback uses stage dates");
  eq(fbDc.members[0].to, "2026-03-01", "fallback: Ann's JumpStart stage date");
  eq(fb.find((l) => l.key === "4x_2x")!.jyfFallback, false, "later legs never flag");

  // With no floor and stage-date inputs only, the later legs match aggregateLegDurations.
  const agg = new Map(aggregateLegDurations(mentees).map((l) => [l.key, l]));
  for (const k of ["4x_2x", "2x_1x", "1x_grad", "dc_grad"]) {
    eq(by.get(k)!.n, agg.get(k)!.n, `${k}: n matches aggregateLegDurations`);
    eq(by.get(k)!.avgDays, agg.get(k)!.avgDays, `${k}: avg matches aggregateLegDurations`);
  }

  eq(isJyfCourseName("JumpStart Your Freedom"), true, "JYF course by name");
  eq(isJyfCourseName("2. Jump Start your freedom (Waiting List)"), true, "spacing tolerated");
  eq(isJyfCourseName("Mentor Training"), false, "other courses ignored");
}

// ============================================================================
// §35 Emailed discovery report (lib/discoveryReport.ts)
// ============================================================================
{
  console.log("\n§35 Emailed discovery report");
  const {
    buildDiscoveryReport,
    decideInbound,
    discoveryReportEmail,
    isDiscoveryReportRequest,
    isValidReportRange,
    monthBuckets,
    parseFromAddress,
    parseReportRange,
    parseReportRecipients,
    segmentHeights,
    serializeReportRecipients,
    todayInZone,
  } = await import("../lib/discoveryReport");

  eq(
    monthBuckets("2026-01-15", "2026-03-02")
      .map((b) => b.key)
      .join(","),
    "2026-01,2026-02,2026-03",
    "month buckets span the range",
  );
  eq(
    monthBuckets("2025-12-01", "2026-01-31")[0].label,
    "Dec ’25",
    "multi-year labels carry the year",
  );

  const res = (outcome: string, source = "auto") => ({ outcome, source, reason: "" }) as never;
  const calls = [
    { id: 1, category: "discoveryPhone", date: "2026-01-05" },
    { id: 2, category: "discoveryZoom", date: "2026-01-20" },
    { id: 3, category: "discoveryZoom", date: "2026-02-03" },
    { id: 4, category: "discoveryZoom", date: "2026-02-10" },
    { id: 5, category: "discoveryPhone", date: "2026-03-01" },
    { id: 6, category: "discoveryZoom", date: null },
  ];
  const outcomes = new Map([
    [1, res("converted")],
    [2, res("not_converted")],
    [3, res("converted", "manual")],
    [4, res("no_show")],
    [5, res("pending")],
    [6, res("pending")],
  ]);
  const rep = buildDiscoveryReport({
    calls,
    outcomes,
    from: "2026-01-01",
    to: "2026-03-31",
    trendWindow: { n: 2, unit: "months" },
  });
  eq(rep.total, 6, "every call counts in the total, dated or not");
  eq(rep.phone, 2, "phone");
  eq(rep.zoom, 4, "zoom");
  eq(rep.counts.converted, 2, "converted");
  eq(rep.counts.pending, 2, "pending");
  eq(rep.manualCount, 1, "manual overrides counted");
  eq(Math.round((rep.rate ?? 0) * 100), 33, "rate = converted ÷ total");
  eq(rep.months.map((m) => m.total).join(","), "2,2,1", "month totals (undated call in no month)");
  eq(rep.months.map((m) => m.rate).join(","), "50,50,0", "per-month rate");
  eq(rep.months.map((m) => m.trend).join(","), "50,50,33", "2-month trailing trend");
  eq(rep.trendLabel, "2-month", "trend label");
  eq(rep.rangeLabel, "Jan 1, 2026 – Mar 31, 2026", "range label");

  eq(segmentHeights(rep.months[0], 2).join(","), "85,0,85,0", "segment heights are proportional");
  eq(
    segmentHeights({ ...rep.months[0], converted: 1, total: 200 }, 200)[0],
    3,
    "1 call still shows",
  );

  const mail = discoveryReportEmail(rep, {
    note: "For the <board>",
    sentBy: "a@b.org",
    generatedOn: "2026-04-01",
  });
  eq(mail.subject, "Discovery call metrics: Jan 1, 2026 – Mar 31, 2026", "subject");
  eq(mail.html.includes("For the &lt;board&gt;"), true, "note is escaped");
  eq(mail.html.includes("<img"), false, "no images: the graph is drawn in the body");
  eq(mail.html.includes("<script"), false, "no script");
  eq(mail.text.includes("Jan | 1 | 0 | 1 | 0 | 2 | 50% | 50%"), true, "plain-text table row");
  const empty = buildDiscoveryReport({
    calls: [],
    outcomes: new Map(),
    from: "2026-01-01",
    to: "2026-01-31",
    trendWindow: { n: 3, unit: "months" },
  });
  eq(empty.rate, null, "no calls → no rate");
  eq(
    discoveryReportEmail(empty, { generatedOn: "2026-02-01" }).html.includes("No discovery calls"),
    true,
    "empty range says so",
  );

  eq(isValidReportRange("2026-01-01", "2026-12-03"), true, "valid range");
  eq(isValidReportRange("2026-02-30", "2026-12-03"), false, "impossible date refused");
  eq(isValidReportRange("2026-12-03", "2026-01-01"), false, "reversed range refused");
  eq(isValidReportRange("2020-01-01", "2026-12-03"), false, "over 60 months refused");
  eq(isValidReportRange("2026-01-01'; drop", "2026-12-03"), false, "junk refused");

  const T = "2026-12-03";
  const rng = (s: string) => {
    const r = parseReportRange(s, T);
    return `${r.from}..${r.to}`;
  };
  eq(rng("Discovery graph please"), "2026-01-01..2026-12-03", "default = this year to date");
  eq(rng("Fwd: discovery graph last 6 months"), "2026-07-01..2026-12-03", "last 6 months");
  eq(rng("discovery last 12 mo"), "2026-01-01..2026-12-03", "last 12 mo");
  eq(rng("discovery last month"), "2026-11-01..2026-11-30", "last month");
  eq(rng("discovery this month"), "2026-12-01..2026-12-03", "this month");
  eq(rng("discovery last quarter"), "2026-07-01..2026-09-30", "last quarter");
  eq(rng("discovery this quarter"), "2026-10-01..2026-12-03", "this quarter");
  eq(rng("discovery last year"), "2025-01-01..2025-12-31", "last year");
  eq(rng("discovery graph 2025"), "2025-01-01..2025-12-31", "a named year");
  eq(rng("discovery graph 2026"), "2026-01-01..2026-12-03", "the current year = to date");
  eq(rng("discovery all time"), "2024-01-01..2026-12-03", "all time = the synced three years");
  eq(
    parseReportRange("discovery last month", "2026-01-15").from,
    "2025-12-01",
    "last month across a year",
  );
  eq(isDiscoveryReportRequest("RE: Discovery graph"), true, "request recognised");
  eq(
    isDiscoveryReportRequest("(#123) Gmail Forwarding Confirmation"),
    false,
    "other mail is not a request",
  );

  eq(parseFromAddress("Ann Lee <Ann@X.org>"), "ann@x.org", "address out of a From header");
  eq(parseFromAddress("ann@x.org"), "ann@x.org", "bare address");
  eq(parseFromAddress("Ann Lee"), null, "no address");
  const rec = parseReportRecipients(
    JSON.stringify(["A@x.org", "a@x.org", " b@y.org ", "nope", ""]),
  );
  eq(rec.valid.join(","), "a@x.org,b@y.org", "recipients lower-cased and de-duplicated");
  eq(rec.invalid.join(","), "nope", "bad entries reported");
  eq(parseReportRecipients("garbage").valid.length, 0, "junk list reads empty");
  eq(
    serializeReportRecipients([" a@x.org ", "", "a@x.org"]),
    '["a@x.org"]',
    "serialize trims + dedupes",
  );

  const base = {
    subject: "discovery graph",
    recipients: ["ann@x.org"],
    ownAddresses: ["pay@send.hjg.org"],
    recentSentAt: [] as string[],
    today: T,
    nowMs: Date.parse("2026-12-03T15:00:00Z"),
  };
  const ok = decideInbound({ ...base, from: "Ann <ann@x.org>" });
  eq(ok.action === "reply" && ok.to, "ann@x.org", "listed sender gets a reply, to themselves");
  const why = (d: ReturnType<typeof decideInbound>) => (d.action === "ignore" ? d.reason : "reply");
  eq(
    why(decideInbound({ ...base, from: "eve@evil.org" })).includes("isn't on"),
    true,
    "stranger ignored",
  );
  eq(
    why(decideInbound({ ...base, from: "ann@x.org", subject: "lunch?" })).includes("Subject"),
    true,
    "other subjects ignored",
  );
  eq(
    why(decideInbound({ ...base, from: "HJG <pay@send.hjg.org>" })).includes("loop"),
    true,
    "own address ignored",
  );
  eq(why(decideInbound({ ...base, from: "" })).includes("sender"), true, "no sender ignored");
  eq(
    why(
      decideInbound({ ...base, from: "ann@x.org", recentSentAt: ["2026-12-03T14:59:30Z"] }),
    ).includes("moments"),
    true,
    "second request inside 2 minutes ignored",
  );
  eq(
    why(
      decideInbound({
        ...base,
        from: "ann@x.org",
        recentSentAt: Array.from({ length: 10 }, () => "2026-12-03T01:00:00Z"),
      }),
    ).includes("Daily"),
    true,
    "daily limit",
  );
  eq(
    todayInZone("America/New_York", new Date("2026-12-04T03:00:00Z")),
    "2026-12-03",
    "today follows the org's timezone",
  );
}

console.log("");
if (failures === 0) {
  console.log("All checks passed.");
} else {
  console.error(`${failures} check(s) failed.`);
  process.exit(1);
}
