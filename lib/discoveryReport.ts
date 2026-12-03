// The emailed "Discovery calls → conversion" report: the pure model, the request
// parsing for the email auto-reply, the recipient list, and the email itself.
// No I/O — the server endpoints (api/send-report, api/report-inbound) feed it rows
// loaded through lib/discoveryData.ts. Unit-tested in scripts/verify-metrics.ts §35.
//
// The graph is drawn in the email BODY with plain table cells (no image, nothing
// to download or unblock), so it shows in every mail client and survives a forward.

import type { DiscoveryOutcomeValue, ResolvedOutcome } from "./conversion.js";
import { rollingConversionTrend, trendWindowLabel, type TrendWindow } from "./conversionTrend.js";
import { isValidEmail } from "./paystubEmail.js";

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (n: number): string => String(n).padStart(2, "0");
const YMD = /^\d{4}-\d{2}-\d{2}$/;

// One bucket per calendar month in [from, to] (YYYY-MM-DD). Labels carry the year
// only when the range spans more than one. Shared with the Metrics tab.
export function monthBuckets(from: string, to: string): { key: string; label: string }[] {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  if (!fy || !ty || fy > ty || (fy === ty && fm > tm)) return [];
  const multiYear = fy !== ty;
  const out: { key: string; label: string }[] = [];
  let y = fy;
  let mo = fm;
  while (y < ty || (y === ty && mo <= tm)) {
    const label = SHORT[mo - 1] + (multiYear ? ` ’${String(y).slice(2)}` : "");
    out.push({ key: `${y}-${pad2(mo)}`, label });
    mo++;
    if (mo > 12) {
      mo = 1;
      y++;
    }
    if (out.length > 60) break; // safety
  }
  return out;
}

// "Jan 1, 2026" from YYYY-MM-DD (no Date parsing, so no timezone shift).
export function longDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${SHORT[(m || 1) - 1]} ${d}, ${y}`;
}
export function reportRangeLabel(from: string, to: string): string {
  return `${longDate(from)} – ${longDate(to)}`;
}

// ---------------------------------------------------------------- the model --

export interface ReportCall {
  id: number;
  category: string; // "discoveryPhone" | "discoveryZoom"
  date: string | null; // YYYY-MM-DD the call is counted by
}

export interface DiscoveryReportMonth {
  key: string; // YYYY-MM
  label: string;
  converted: number;
  pending: number;
  notConverted: number;
  noShow: number;
  total: number;
  rate: number; // integer percent of that month's calls (0 when none) — the card's table
  trend: number | null; // trailing-window percent — the card's line
}

export interface DiscoveryReport {
  from: string;
  to: string;
  rangeLabel: string;
  total: number;
  phone: number;
  zoom: number;
  counts: Record<DiscoveryOutcomeValue, number>;
  manualCount: number;
  rate: number | null; // converted ÷ total, as a fraction
  trendLabel: string; // e.g. "3-month"
  months: DiscoveryReportMonth[];
}

const zeroCounts = (): Record<DiscoveryOutcomeValue, number> => ({
  converted: 0,
  not_converted: 0,
  pending: 0,
  no_show: 0,
});

// Same reductions as the Metrics card (MetricsView `conv` / `convData` /
// `convTrend`): tiles count every call; months bucket by the counted date.
export function buildDiscoveryReport(input: {
  calls: ReportCall[];
  outcomes: Map<number, ResolvedOutcome>;
  from: string;
  to: string;
  trendWindow: TrendWindow;
}): DiscoveryReport {
  const { calls, outcomes, from, to, trendWindow } = input;
  const counts = zeroCounts();
  let manualCount = 0;
  let phone = 0;
  let zoom = 0;
  const byMonth = new Map<string, ReportCall[]>();
  for (const c of calls) {
    if (c.category === "discoveryPhone") phone++;
    else if (c.category === "discoveryZoom") zoom++;
    const o = outcomes.get(c.id);
    if (o) {
      counts[o.outcome]++;
      if (o.source === "manual") manualCount++;
    }
    if (c.date) {
      const k = c.date.slice(0, 7);
      const arr = byMonth.get(k);
      if (arr) arr.push(c);
      else byMonth.set(k, [c]);
    }
  }
  const buckets = monthBuckets(from, to);
  const trend = rollingConversionTrend(
    calls
      .filter((c) => c.date)
      .map((c) => ({ date: c.date!, converted: outcomes.get(c.id)?.outcome === "converted" })),
    buckets,
    trendWindow,
  );
  const months = buckets.map((b, i) => {
    const items = byMonth.get(b.key) ?? [];
    const mc = zeroCounts();
    for (const c of items) {
      const o = outcomes.get(c.id);
      if (o) mc[o.outcome]++;
    }
    const total = items.length;
    return {
      key: b.key,
      label: b.label,
      converted: mc.converted,
      pending: mc.pending,
      notConverted: mc.not_converted,
      noShow: mc.no_show,
      total,
      rate: total > 0 ? Math.round((mc.converted / total) * 100) : 0,
      trend: trend[i]?.rate ?? null,
    };
  });
  const total = calls.length;
  return {
    from,
    to,
    rangeLabel: reportRangeLabel(from, to),
    total,
    phone,
    zoom,
    counts,
    manualCount,
    rate: total > 0 ? counts.converted / total : null,
    trendLabel: trendWindowLabel(trendWindow),
    months,
  };
}

// ------------------------------------------------------------------ ranges --

export interface ReportRange {
  from: string;
  to: string;
}

function validYmd(s: string): boolean {
  if (!YMD.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

// A range the report will accept: real dates, from <= to, at most 60 months.
export function isValidReportRange(from: unknown, to: unknown): boolean {
  if (typeof from !== "string" || typeof to !== "string") return false;
  if (!validYmd(from) || !validYmd(to) || from > to) return false;
  const months =
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    Number(to.slice(5, 7)) -
    Number(from.slice(5, 7)) +
    1;
  return months <= 60;
}

// Today (YYYY-MM-DD) in a named timezone — the server runs in UTC, the org doesn't.
export function todayInZone(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function lastDay(y: number, m1: number): string {
  return `${y}-${pad2(m1)}-${pad2(new Date(Date.UTC(y, m1, 0)).getUTCDate())}`;
}
// First day of the month `back` months before the month of (y, m1).
function monthStart(y: number, m1: number, back: number): { y: number; m: number; ymd: string } {
  const idx = y * 12 + (m1 - 1) - back;
  const yy = Math.floor(idx / 12);
  const mm = (idx % 12) + 1;
  return { y: yy, m: mm, ymd: `${yy}-${pad2(mm)}-01` };
}

// The words that make an inbound email a request for THIS report.
export function isDiscoveryReportRequest(subject: string | null | undefined): boolean {
  return /\bdiscovery\b/i.test(subject ?? "");
}

// The date range an emailed request asks for, read from its subject line.
// Recognised: "last 6 months", "last month", "this month", "this/last quarter",
// "last year", "this year" / "ytd", "all time", or a year like "2025". Anything else
// gets the Metrics tab's default: this year to date.
export function parseReportRange(subject: string | null | undefined, today: string): ReportRange {
  const s = (subject ?? "").toLowerCase();
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const n = s.match(/\b(?:last|past)\s+(\d{1,2})\s*(?:months?|mos?)\b/);
  if (n) {
    const k = Math.min(Math.max(Number(n[1]), 1), 60);
    return { from: monthStart(y, m, k - 1).ymd, to: today };
  }
  if (/\blast\s+month\b/.test(s)) {
    const p = monthStart(y, m, 1);
    return { from: p.ymd, to: lastDay(p.y, p.m) };
  }
  if (/\bthis\s+month\b/.test(s)) return { from: monthStart(y, m, 0).ymd, to: today };
  const qBack = (m - 1) % 3;
  if (/\blast\s+quarter\b/.test(s)) {
    const a = monthStart(y, m, qBack + 3);
    const b = monthStart(y, m, qBack + 1);
    return { from: a.ymd, to: lastDay(b.y, b.m) };
  }
  if (/\bthis\s+quarter\b/.test(s)) return { from: monthStart(y, m, qBack).ymd, to: today };
  if (/\blast\s+year\b/.test(s)) return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  if (/\ball[\s-]?time\b|\beverything\b/.test(s)) return { from: `${y - 2}-01-01`, to: today };
  const yr = s.match(/\b(20\d{2})\b/);
  if (yr) {
    const yy = Number(yr[1]);
    if (yy < y && yy >= y - 10) return { from: `${yy}-01-01`, to: `${yy}-12-31` };
  }
  return { from: `${y}-01-01`, to: today };
}

// -------------------------------------------------------------- recipients --

export const REPORT_RECIPIENTS_KEY = "report_recipients";
export const MAX_REPORT_RECIPIENTS = 40;

export interface ReportRecipients {
  valid: string[]; // lower-cased, de-duplicated, in list order
  invalid: string[]; // entries that aren't email addresses
}

// The saved list (a JSON string: array of addresses). Junk reads as an empty list.
export function parseReportRecipients(raw: string | null | undefined): ReportRecipients {
  const out: ReportRecipients = { valid: [], invalid: [] };
  if (!raw) return out;
  let arr: unknown;
  try {
    arr = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!Array.isArray(arr)) return out;
  for (const v of arr) {
    const s = String(v ?? "").trim();
    if (!s) continue;
    const e = s.toLowerCase();
    if (!isValidEmail(e)) {
      if (!out.invalid.includes(s)) out.invalid.push(s);
    } else if (!out.valid.includes(e)) out.valid.push(e);
  }
  return out;
}

export function serializeReportRecipients(list: string[]): string {
  const out: string[] = [];
  for (const v of list) {
    const s = String(v ?? "").trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return JSON.stringify(out);
}

// The bare address out of a From header: `Ann Lee <Ann@X.org>` -> `ann@x.org`.
// null when there isn't exactly one usable address.
export function parseFromAddress(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const m = s.match(/<([^<>]+)>\s*$/);
  const e = (m ? m[1] : s).trim().toLowerCase();
  return isValidEmail(e) ? e : null;
}

// How many auto-replies one requester may get per day, and the minimum gap.
export const INBOUND_MIN_GAP_MS = 2 * 60 * 1000;
export const INBOUND_DAILY_LIMIT = 10;

export type InboundDecision =
  { action: "reply"; to: string; range: ReportRange } | { action: "ignore"; reason: string };

// Decide what an inbound email gets. A reply only ever goes to an address that is
// ALREADY on the saved recipient list, so a stranger (or a forged sender) can't
// pull the numbers out to a new address.
export function decideInbound(input: {
  from: string | null | undefined;
  subject: string | null | undefined;
  recipients: string[]; // the valid saved list
  ownAddresses: string[]; // the app's own sending addresses (loop guard)
  recentSentAt: string[]; // ISO times of replies already sent to this requester in the last 24h
  today: string;
  nowMs: number;
}): InboundDecision {
  const from = parseFromAddress(input.from);
  if (!from) return { action: "ignore", reason: "No readable sender address" };
  if (input.ownAddresses.map((a) => a.toLowerCase()).includes(from))
    return { action: "ignore", reason: "Sent by this app (loop guard)" };
  if (!isDiscoveryReportRequest(input.subject))
    return { action: "ignore", reason: "Subject doesn't ask for the discovery report" };
  if (!input.recipients.includes(from))
    return { action: "ignore", reason: `${from} isn't on the report recipient list` };
  if (input.recentSentAt.length >= INBOUND_DAILY_LIMIT)
    return { action: "ignore", reason: `Daily limit reached (${INBOUND_DAILY_LIMIT} replies)` };
  if (input.recentSentAt.some((t) => input.nowMs - Date.parse(t) < INBOUND_MIN_GAP_MS))
    return { action: "ignore", reason: "A reply went to this address moments ago" };
  return { action: "reply", to: from, range: parseReportRange(input.subject, input.today) };
}

// --------------------------------------------------------------- the email --

// The dashboard's outcome colors (MetricsView OUTCOME_COLORS), best → inactive.
export const REPORT_SERIES: {
  key: "converted" | "pending" | "notConverted" | "noShow";
  outcome: DiscoveryOutcomeValue;
  label: string;
  color: string;
}[] = [
  { key: "converted", outcome: "converted", label: "Converted", color: "#6cc4a1" },
  { key: "pending", outcome: "pending", label: "Pending", color: "#e3c06a" },
  { key: "notConverted", outcome: "not_converted", label: "Not converted", color: "#dd9183" },
  { key: "noShow", outcome: "no_show", label: "No show", color: "#8a93b3" },
];

const PLOT_H = 170; // px, the tallest column
const INK = "#1f2933";
const MUTED = "#64707d";
const LINE = "#e2e6ea";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const pctText = (n: number | null): string => (n == null ? "—" : `${n}%`);

// Pixel heights for one month's stacked segments: proportional to the count,
// every non-zero segment at least 3px so a single call is still visible.
export function segmentHeights(month: DiscoveryReportMonth, max: number): number[] {
  return REPORT_SERIES.map((s) => {
    const v = month[s.key];
    if (v <= 0 || max <= 0) return 0;
    return Math.max(3, Math.round((v / max) * PLOT_H));
  });
}

function chartHtml(r: DiscoveryReport): string {
  const max = Math.max(0, ...r.months.map((m) => m.total));
  if (!r.months.length || max === 0)
    return `<p style="margin:16px 0;color:${MUTED};font-size:14px;">No discovery calls in this range.</p>`;
  const n = r.months.length;
  const every = n > 24 ? 3 : n > 14 ? 2 : 1; // thin the labels on long ranges
  const showCounts = n <= 18;
  const font = n > 24 ? 9 : 11;
  const cols = r.months
    .map((m) => {
      const hs = segmentHeights(m, max);
      // Stack top-down in reverse, so "Converted" sits on the baseline.
      const segs = REPORT_SERIES.map((s, i) => ({ s, h: hs[i] }))
        .filter((x) => x.h > 0)
        .reverse()
        .map(
          (x) =>
            `<tr><td height="${x.h}" bgcolor="${x.s.color}" style="height:${x.h}px;line-height:0;font-size:0;border-bottom:2px solid #ffffff;">&nbsp;</td></tr>`,
        )
        .join("");
      const count = showCounts && m.total > 0 ? String(m.total) : "&nbsp;";
      return `<td valign="bottom" align="center" style="padding:0 2px;vertical-align:bottom;"><div style="font:${font}px Arial,Helvetica,sans-serif;color:${MUTED};padding-bottom:3px;">${count}</div><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">${segs}</table></td>`;
    })
    .join("");
  const labelRow = (cell: (m: DiscoveryReportMonth, i: number) => string, color: string) =>
    r.months
      .map(
        (m, i) =>
          `<td align="center" style="padding:3px 0 0;font:${font}px Arial,Helvetica,sans-serif;color:${color};white-space:nowrap;">${cell(m, i)}</td>`,
      )
      .join("");
  const thin = (text: string, i: number) => (i % every === 0 ? text : "&nbsp;");
  const legend = REPORT_SERIES.map(
    (s) =>
      `<span style="white-space:nowrap;margin-right:14px;"><span style="display:inline-block;width:10px;height:10px;background:${s.color};border-radius:2px;"></span>&nbsp;${s.label}</span>`,
  ).join(" ");
  return `<div style="font:12px Arial,Helvetica,sans-serif;color:${INK};margin:14px 0 8px;">${legend}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;table-layout:fixed;">
<tr style="height:${PLOT_H + 20}px;">${cols}</tr>
<tr><td colspan="${n}" height="1" bgcolor="${LINE}" style="height:1px;line-height:0;font-size:0;">&nbsp;</td></tr>
<tr>${labelRow((m, i) => thin(escapeHtml(m.label), i), INK)}</tr>
<tr>${labelRow((m, i) => thin(pctText(m.trend), i), MUTED)}</tr>
</table>
<div style="font:11px Arial,Helvetica,sans-serif;color:${MUTED};margin-top:6px;">Column height = calls booked that month. The % under each month is the ${escapeHtml(r.trendLabel)} trailing conversion rate.</div>`;
}

function tilesHtml(r: DiscoveryReport): string {
  const tile = (value: string, label: string, color?: string) =>
    `<td align="left" style="padding:0 18px 10px 0;white-space:nowrap;"><div style="font:bold 22px Arial,Helvetica,sans-serif;color:${INK};">${color ? `<span style="display:inline-block;width:9px;height:9px;background:${color};border-radius:2px;margin-right:5px;"></span>` : ""}${value}</div><div style="font:11px Arial,Helvetica,sans-serif;color:${MUTED};">${label}</div></td>`;
  const row1 = [
    tile(String(r.total), "Discovery calls"),
    tile(r.rate == null ? "—" : `${Math.round(r.rate * 100)}%`, "Conversion rate"),
    tile(String(r.phone), "Phone"),
    tile(String(r.zoom), "Zoom"),
  ].join("");
  const row2 = REPORT_SERIES.map((s) => tile(String(r.counts[s.outcome]), s.label, s.color)).join(
    "",
  );
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>${row1}</tr><tr>${row2}</tr></table>`;
}

function tableHtml(r: DiscoveryReport): string {
  if (!r.months.length) return "";
  const th = (t: string, align = "right") =>
    `<th align="${align}" style="padding:5px 8px;font:bold 11px Arial,Helvetica,sans-serif;color:${MUTED};border-bottom:1px solid ${LINE};">${t}</th>`;
  const td = (t: string | number, align = "right") =>
    `<td align="${align}" style="padding:4px 8px;font:12px Arial,Helvetica,sans-serif;color:${INK};border-bottom:1px solid ${LINE};">${t}</td>`;
  const rows = r.months
    .map(
      (m) =>
        `<tr>${td(escapeHtml(m.label), "left")}${td(m.converted)}${td(m.pending)}${td(m.notConverted)}${td(m.noShow)}${td(m.total)}${td(`${m.rate}%`)}${td(pctText(m.trend))}</tr>`,
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;margin-top:18px;"><tr>${th("Month", "left")}${th("Converted")}${th("Pending")}${th("Not converted")}${th("No show")}${th("Total")}${th("Rate")}${th("Trend")}</tr>${rows}</table>`;
}

export interface ReportEmailContent {
  subject: string;
  html: string;
  text: string;
}

export function discoveryReportEmail(
  r: DiscoveryReport,
  opts: { note?: string | null; sentBy?: string | null; generatedOn: string } = {
    generatedOn: "",
  },
): ReportEmailContent {
  const note = (opts.note ?? "").trim().slice(0, 1000);
  const subject = `Discovery call metrics: ${r.rangeLabel}`;
  const footer = [
    opts.generatedOn ? `Numbers as of ${longDate(opts.generatedOn)}.` : "",
    opts.sentBy ? `Sent by ${opts.sentBy}.` : "",
    "A call converts when the prospect buys JumpStart Your Freedom on or after the call; with no purchase it stays pending for 30 days, then counts as not converted.",
  ]
    .filter(Boolean)
    .join(" ");
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f3f4f1;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#f3f4f1"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="640" style="width:640px;max-width:100%;background:#ffffff;border:1px solid ${LINE};border-radius:8px;"><tr><td style="padding:22px 24px;">
<div style="font:bold 18px Arial,Helvetica,sans-serif;color:${INK};">Discovery calls and conversion</div>
<div style="font:13px Arial,Helvetica,sans-serif;color:${MUTED};margin:2px 0 16px;">Hope Journey Guide · ${escapeHtml(r.rangeLabel)}</div>
${note ? `<div style="font:14px Arial,Helvetica,sans-serif;color:${INK};margin:0 0 16px;white-space:pre-wrap;">${escapeHtml(note)}</div>` : ""}
${tilesHtml(r)}
${chartHtml(r)}
${tableHtml(r)}
<div style="font:11px Arial,Helvetica,sans-serif;color:${MUTED};margin-top:16px;">${escapeHtml(footer)}</div>
</td></tr></table>
</td></tr></table></body></html>`;
  const lines = [
    `Discovery calls and conversion: ${r.rangeLabel}`,
    "",
    ...(note ? [note, ""] : []),
    `Discovery calls: ${r.total} (Phone ${r.phone}, Zoom ${r.zoom})`,
    `Conversion rate: ${r.rate == null ? "n/a" : `${Math.round(r.rate * 100)}%`}`,
    ...REPORT_SERIES.map((s) => `${s.label}: ${r.counts[s.outcome]}`),
    "",
    "Month | Converted | Pending | Not converted | No show | Total | Rate | Trend",
    ...r.months.map(
      (m) =>
        `${m.label} | ${m.converted} | ${m.pending} | ${m.notConverted} | ${m.noShow} | ${m.total} | ${m.rate}% | ${m.trend == null ? "n/a" : `${m.trend}%`}`,
    ),
    "",
    footer,
  ];
  return { subject, html, text: lines.join("\n") };
}
