// Pure "Meetings to Freedom!" metric (src/views/MetricsView.tsx, §004).
//
// For each mentee, count EVERY 1-on-1 mentoring meeting they have had with a
// mentor. There is no date window: JumpStart dates and graduation dates play no
// part, so nobody is left out for a missing date. Group sessions don't count.
//
// Each measured mentee lands in one outcome group:
//   graduated — got freedom
//   quit      — quit, fired, no mentoring or declined (every non-graduation exit)
//   active    — still being mentored
//   review    — nobody has said how it ended, and CoachAccountable shows them
//               as no longer active. Needs a status.
//
// The outcome comes from the mentee's status: the hand-set status wins, else the
// Notion import, else CoachAccountable's guess. Only a hand-set status counts as
// CONFIRMED; the review dialog (§911) confirms or changes it.
//
// Measured = at least one 1-on-1 meeting. Mentees with none are counted in
// `noMeetings` (not silently dropped). IMN mentees sit outside the funnel and
// are left out. No I/O, no React — unit-tested in scripts/verify-metrics.ts §14.

export type FreedomOutcome = "graduated" | "quit" | "active" | "review";
export const FREEDOM_OUTCOMES: readonly FreedomOutcome[] = [
  "graduated",
  "quit",
  "active",
  "review",
];
export const FREEDOM_OUTCOME_LABELS: Record<FreedomOutcome, string> = {
  graduated: "Graduated",
  quit: "Quit",
  active: "Still active",
  review: "Needs a status",
};

// Where the outcome came from. Only "hand" is confirmed.
export type FreedomStatusSource = "hand" | "notion" | "ca" | "none";

export interface FreedomMenteeInput {
  id: string; // mentees row id (what the review dialog saves against)
  clientId: number | null;
  name: string;
  mentor: string | null;
  handStatus: string | null; // mentees.status (staff-set)
  effectiveStatus: string | null; // hand ?? Notion-derived
  caStatus: string | null; // CoachAccountable's guess: active | graduated | inactive
  meetings: { date: string; isGroup: boolean }[];
}

export interface FreedomRow {
  id: string;
  clientId: number | null;
  name: string;
  mentor: string | null;
  outcome: FreedomOutcome;
  status: string | null; // the exact status behind the outcome (e.g. "fired")
  source: FreedomStatusSource;
  confirmed: boolean; // a person set the status by hand
  meetings: number; // 1-on-1 mentoring meetings, all-time
  firstMeeting: string; // YYYY-MM-DD
  lastMeeting: string;
}

export interface FreedomStats {
  n: number;
  total: number;
  avg: number | null; // mean meetings (1 decimal)
  median: number | null;
  min: number | null;
  max: number | null;
}

export interface FreedomReport {
  rows: FreedomRow[]; // every measured mentee, most meetings first
  byOutcome: Record<FreedomOutcome, FreedomStats>;
  n: number; // measured mentees
  unconfirmed: number; // measured mentees whose status no one has set by hand
  noMeetings: number; // mentees with no 1-on-1 meeting (not measured)
}

const QUIT_STATUSES = ["quit", "fired", "no_mentoring", "declined"];
const round1 = (n: number) => Math.round(n * 10) / 10;

// The outcome group for a status. Null status → no group yet.
export function freedomOutcomeOf(status: string | null): FreedomOutcome | null {
  if (status === "graduated") return "graduated";
  if (status === "active") return "active";
  if (status && QUIT_STATUSES.includes(status)) return "quit";
  return null;
}

// Resolve one mentee's outcome and where it came from.
export function resolveFreedomOutcome(m: {
  handStatus: string | null;
  effectiveStatus: string | null;
  caStatus: string | null;
}): { outcome: FreedomOutcome; status: string | null; source: FreedomStatusSource } {
  const hand = freedomOutcomeOf(m.handStatus);
  if (hand) return { outcome: hand, status: m.handStatus, source: "hand" };
  const eff = freedomOutcomeOf(m.effectiveStatus);
  if (eff) return { outcome: eff, status: m.effectiveStatus, source: "notion" };
  if (m.caStatus === "graduated" || m.caStatus === "active")
    return { outcome: m.caStatus, status: m.caStatus, source: "ca" };
  return { outcome: "review", status: null, source: "none" };
}

export function freedomStats(counts: number[]): FreedomStats {
  const n = counts.length;
  const total = counts.reduce((s, c) => s + c, 0);
  if (!n) return { n: 0, total: 0, avg: null, median: null, min: null, max: null };
  const sorted = [...counts].sort((a, b) => a - b);
  const median = n % 2 ? sorted[(n - 1) / 2] : round1((sorted[n / 2 - 1] + sorted[n / 2]) / 2);
  return { n, total, avg: round1(total / n), median, min: sorted[0], max: sorted[n - 1] };
}

function summarize(rows: FreedomRow[], noMeetings: number): FreedomReport {
  const sorted = [...rows].sort((a, b) => b.meetings - a.meetings || a.name.localeCompare(b.name));
  const byOutcome = {} as Record<FreedomOutcome, FreedomStats>;
  for (const o of FREEDOM_OUTCOMES)
    byOutcome[o] = freedomStats(sorted.filter((r) => r.outcome === o).map((r) => r.meetings));
  return {
    rows: sorted,
    byOutcome,
    n: sorted.length,
    unconfirmed: sorted.filter((r) => !r.confirmed).length,
    noMeetings,
  };
}

export function computeMeetingsToFreedom(mentees: FreedomMenteeInput[]): FreedomReport {
  const rows: FreedomRow[] = [];
  let noMeetings = 0;
  for (const m of mentees) {
    if (m.handStatus === "imn" || m.effectiveStatus === "imn") continue;
    const dates = m.meetings
      .filter((mt) => !mt.isGroup && mt.date)
      .map((mt) => mt.date)
      .sort();
    if (!dates.length) {
      noMeetings++;
      continue;
    }
    const { outcome, status, source } = resolveFreedomOutcome(m);
    rows.push({
      id: m.id,
      clientId: m.clientId,
      name: m.name,
      mentor: m.mentor,
      outcome,
      status,
      source,
      confirmed: source === "hand",
      meetings: dates.length,
      firstMeeting: dates[0],
      lastMeeting: dates[dates.length - 1],
    });
  }
  return summarize(rows, noMeetings);
}

// The report after a person sets one mentee's status by hand (the review dialog
// applies this at once, then saves). Setting "imn" takes the mentee off the card.
export function applyFreedomStatus(
  report: FreedomReport,
  id: string,
  status: string,
): FreedomReport {
  const outcome = freedomOutcomeOf(status);
  const rows = report.rows
    .filter((r) => r.id !== id || outcome)
    .map((r) =>
      r.id === id && outcome
        ? { ...r, outcome, status, source: "hand" as const, confirmed: true }
        : r,
    );
  return summarize(rows, report.noMeetings);
}

// Meeting-count buckets for the distribution chart.
export const FREEDOM_BUCKETS: readonly { label: string; min: number; max: number }[] = [
  { label: "1–5", min: 1, max: 5 },
  { label: "6–10", min: 6, max: 10 },
  { label: "11–15", min: 11, max: 15 },
  { label: "16–20", min: 16, max: 20 },
  { label: "21–30", min: 21, max: 30 },
  { label: "31–40", min: 31, max: 40 },
  { label: "41–60", min: 41, max: 60 },
  { label: "61+", min: 61, max: Infinity },
];

export interface FreedomBucketRow {
  label: string;
  graduated: number;
  quit: number;
  active: number;
  review: number;
}

// How many mentees of each outcome fall in each meeting-count bucket.
export function freedomDistribution(rows: FreedomRow[]): FreedomBucketRow[] {
  const out = FREEDOM_BUCKETS.map((b) => ({
    label: b.label,
    graduated: 0,
    quit: 0,
    active: 0,
    review: 0,
  }));
  for (const r of rows) {
    const i = FREEDOM_BUCKETS.findIndex((b) => r.meetings >= b.min && r.meetings <= b.max);
    if (i >= 0) out[i][r.outcome]++;
  }
  return out;
}
