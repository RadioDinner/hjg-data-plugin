// Pipeline-timing legs WITH the people behind them (Metrics §011).
//
// lib/menteeView.ts `aggregateLegDurations` gives one n / average / median per
// leg. This module returns the same legs plus, for each, the mentees that make
// up the number and the two dates each span was measured between, so a leg row
// can be opened in the card.
//
// The first two legs use the user's own definitions (2026-12-02, session 024):
//
//   Discovery → JumpStart   discovery call date → first "JumpStart Your Freedom"
//                           lesson. CoachAccountable does not expose single
//                           lesson dispenses; the day a client STARTS the JYF
//                           Course (Course.getAllClientParticipants `startDate`,
//                           day 1 = the first lesson going out) is that date.
//   JumpStart → 4x          that JYF date → the EARLIER of
//                             a) the first 1-on-1 mentoring meeting on or after
//                                it (any engagement, group sessions excluded,
//                                not in the future), and
//                             b) the day a 4x engagement was created for them
//                                in CoachAccountable (on or after it).
//
// Both of those legs count only mentees who STARTED on or after
// `JYF_LEGS_STARTED_SINCE` (system start: discovery → JumpStart → JYF → first
// meeting), because earlier mentees mostly have no JYF Course record.
//
// The later legs (4x → 2x → 1x → graduation, and Discovery → graduation) are
// unchanged: effective stage dates from the Mentees source of truth, all-time.
//
// No I/O, no React. Unit-tested in scripts/verify-metrics.ts §34.

import type { EffectiveMentee, LegStat } from "./menteeView.js";

// Only mentees who started on or after this day count in the two JYF legs.
export const JYF_LEGS_STARTED_SINCE = "2026-01-01";

// A CoachAccountable Course counts as "JumpStart Your Freedom" by its name.
export function isJyfCourseName(name: string | null | undefined): boolean {
  const s = (name ?? "").toLowerCase().replace(/\s+/g, "");
  return s.includes("jumpstart") || s.includes("jyf");
}

export interface PipelineLegInputs {
  // Earliest JYF Course start per CA client id.
  jyfStartByClient: Map<number, string>;
  // False until the course mirror holds data (migration 9959 not applied, or no
  // sync since). The JYF point then falls back to the mentee's JumpStart stage
  // date so the card keeps working; `LegDetail.jyfFallback` says so.
  hasCourseData: boolean;
  // 1-on-1 mentoring meeting dates per client (any order; group excluded).
  meetingsByClient: Map<number, string[]>;
  // Creation dates of each client's 4x engagements (any order).
  tier4xCreatedByClient: Map<number, string[]>;
}

export const EMPTY_LEG_INPUTS: PipelineLegInputs = {
  jyfStartByClient: new Map(),
  hasCourseData: false,
  meetingsByClient: new Map(),
  tier4xCreatedByClient: new Map(),
};

export type LegEndBasis = "meeting" | "engagement";

export interface LegMember {
  id: string;
  clientId: number | null;
  name: string;
  ownerCoachName: string | null;
  from: string; // YYYY-MM-DD the leg starts
  to: string; // YYYY-MM-DD the leg ends
  days: number;
  // JumpStart → 4x only: which of the two end points came first.
  toBasis: LegEndBasis | null;
}

export interface LegDetail extends LegStat {
  fromLabel: string; // column heading for `from`
  toLabel: string; // column heading for `to`
  members: LegMember[]; // longest span first
  startedSince: string | null; // the start-date floor applied to this leg, if any
  jyfFallback: boolean; // this leg's JYF point is the JumpStart stage date (no course data)
}

function dayspan(a: string, b: string): number {
  return Math.floor((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

// Earliest date in `dates` within [from, to] (either bound optional).
function earliestWithin(dates: string[] | undefined, from: string, to?: string): string | null {
  let best: string | null = null;
  for (const d of dates ?? []) {
    if (!d || d < from) continue;
    if (to && d > to) continue;
    if (!best || d < best) best = d;
  }
  return best;
}

interface Span {
  from: string | null;
  to: string | null;
  toBasis?: LegEndBasis | null;
}

export function computePipelineLegs(
  mentees: EffectiveMentee[],
  inputs: PipelineLegInputs,
  today: string,
  startedSince: string = JYF_LEGS_STARTED_SINCE,
): LegDetail[] {
  const items = mentees.filter((m) => !m.isTest);
  const jyfFallback = !inputs.hasCourseData;

  const jyfDate = (m: EffectiveMentee): string | null =>
    jyfFallback
      ? m.jumpstartDate
      : m.clientId != null
        ? (inputs.jyfStartByClient.get(m.clientId) ?? null)
        : null;

  const first4xPoint = (m: EffectiveMentee, from: string): Span => {
    if (m.clientId == null) return { from, to: null };
    const meeting = earliestWithin(inputs.meetingsByClient.get(m.clientId), from, today);
    const created = earliestWithin(inputs.tier4xCreatedByClient.get(m.clientId), from);
    if (meeting && (!created || meeting <= created))
      return { from, to: meeting, toBasis: "meeting" };
    if (created) return { from, to: created, toBasis: "engagement" };
    return { from, to: null };
  };

  const sinceOk = (m: EffectiveMentee) => m.startDate != null && m.startDate >= startedSince;
  const jyfLabel = jyfFallback ? "JumpStart date" : "First JYF lesson";

  const legs: {
    key: string;
    label: string;
    fromLabel: string;
    toLabel: string;
    jyf: boolean; // uses the JYF point + the start-date floor
    pick: (m: EffectiveMentee) => Span;
  }[] = [
    {
      key: "dc_js",
      label: "Discovery → JumpStart",
      fromLabel: "Discovery call",
      toLabel: jyfLabel,
      jyf: true,
      pick: (m) => ({ from: m.discoveryDate, to: jyfDate(m) }),
    },
    {
      key: "js_4x",
      label: "JumpStart → 4x",
      fromLabel: jyfLabel,
      toLabel: "First 1-on-1 meeting or 4x engagement created",
      jyf: true,
      pick: (m) => {
        const from = jyfDate(m);
        return from ? first4xPoint(m, from) : { from: null, to: null };
      },
    },
    {
      key: "4x_2x",
      label: "4x → 2x",
      fromLabel: "4x start",
      toLabel: "2x start",
      jyf: false,
      pick: (m) => ({ from: m.tier4xDate, to: m.tier2xDate }),
    },
    {
      key: "2x_1x",
      label: "2x → 1x",
      fromLabel: "2x start",
      toLabel: "1x start",
      jyf: false,
      pick: (m) => ({ from: m.tier2xDate, to: m.tier1xDate }),
    },
    {
      key: "1x_grad",
      label: "1x → graduation",
      fromLabel: "1x start",
      toLabel: "Graduation",
      jyf: false,
      pick: (m) => ({ from: m.tier1xDate, to: m.graduationDate }),
    },
    {
      key: "dc_grad",
      label: "Discovery → graduation",
      fromLabel: "Discovery call",
      toLabel: "Graduation",
      jyf: false,
      pick: (m) => ({ from: m.discoveryDate, to: m.graduationDate }),
    },
  ];

  return legs.map((leg) => {
    const members: LegMember[] = [];
    for (const m of items) {
      if (leg.jyf && !sinceOk(m)) continue;
      const s = leg.pick(m);
      if (!s.from || !s.to) continue;
      const days = dayspan(s.from, s.to);
      if (days < 0) continue; // a data anomaly, same rule as aggregateLegDurations
      members.push({
        id: m.id,
        clientId: m.clientId,
        name: m.name,
        ownerCoachName: m.ownerCoachName,
        from: s.from,
        to: s.to,
        days,
        toBasis: s.toBasis ?? null,
      });
    }
    members.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
    const vals = members.map((x) => x.days).sort((a, b) => a - b);
    const n = vals.length;
    const avgDays = n ? Math.round(vals.reduce((sum, v) => sum + v, 0) / n) : null;
    const medianDays = n
      ? n % 2
        ? vals[(n - 1) / 2]
        : Math.round((vals[n / 2 - 1] + vals[n / 2]) / 2)
      : null;
    return {
      key: leg.key,
      label: leg.label,
      n,
      avgDays,
      medianDays,
      fromLabel: leg.fromLabel,
      toLabel: leg.toLabel,
      members,
      startedSince: leg.jyf ? startedSince : null,
      jyfFallback: leg.jyf && jyfFallback,
    };
  });
}
