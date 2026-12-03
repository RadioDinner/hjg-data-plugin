// Server-only plumbing for the emailed discovery report, shared by the button
// (api/send-report) and the email auto-reply (api/report-inbound): settings,
// the report itself, the Resend call, and the report_emails log (migration 9958).

import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_TREND_WINDOW, parseTrendWindow } from "./conversionTrend.js";
import { loadCountedDiscoveryCalls, loadResolvedOutcomes } from "./discoveryData.js";
import {
  REPORT_RECIPIENTS_KEY,
  buildDiscoveryReport,
  parseFromAddress,
  parseReportRecipients,
  todayInZone,
  type DiscoveryReport,
  type ReportRecipients,
} from "./discoveryReport.js";
import { resolveAllowedTabs } from "./permissions.js";

const RESEND_URL = "https://api.resend.com/emails";
const TREND_KEY = "metrics_conversion_trend_window";

export interface ReportMailConfig {
  apiKey: string;
  from: string;
  replyTo: string | null;
}

// REPORT_FROM / REPORT_REPLY_TO are optional; the pay-stub sender is the fallback
// so the feature works on the env the app already has.
export function reportMailConfig(): ReportMailConfig | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = (process.env.REPORT_FROM || process.env.PAYSTUB_FROM || "").trim();
  const replyTo = (process.env.REPORT_REPLY_TO || process.env.PAYSTUB_REPLY_TO || "").trim();
  if (!apiKey || !from) return null;
  return { apiKey, from, replyTo: replyTo || null };
}

// Every address this app sends from — an inbound email from one of them is a loop.
export function ownSendingAddresses(): string[] {
  return [process.env.REPORT_FROM, process.env.PAYSTUB_FROM]
    .map((v) => parseFromAddress(v))
    .filter((x): x is string => !!x);
}

export function reportToday(): string {
  return todayInZone(process.env.REPORT_TZ?.trim() || "America/New_York");
}

// Mirrors the browser: no app_users row (or no table yet) => every tab.
export async function mayUseTab(
  admin: SupabaseClient,
  email: string | null,
  tab: string,
): Promise<boolean> {
  const want = (email ?? "").trim().toLowerCase();
  const { data, error } = await admin
    .from("app_users")
    .select("email,role,allowed_tabs,is_active")
    .limit(500);
  if (error || !data) return true;
  const hit = (data as Record<string, unknown>[]).find(
    (r) =>
      String(r.email ?? "")
        .trim()
        .toLowerCase() === want,
  );
  if (!hit) return true;
  return resolveAllowedTabs({
    role: (hit.role as string | null) ?? null,
    allowedTabs: Array.isArray(hit.allowed_tabs) ? (hit.allowed_tabs as string[]) : null,
    isActive: hit.is_active !== false,
  }).has(tab);
}

export interface ReportSettings {
  recipients: ReportRecipients;
  seeded: boolean; // false until migration 9958 has seeded the list
  trendRaw: string | null;
}

export async function loadReportSettings(admin: SupabaseClient): Promise<ReportSettings> {
  const { data, error } = await admin
    .from("app_settings")
    .select("key,value")
    .in("key", [REPORT_RECIPIENTS_KEY, TREND_KEY]);
  if (error) throw new Error(error.message);
  const byKey = new Map<string, unknown>();
  for (const r of (data ?? []) as { key: string; value: unknown }[]) byKey.set(r.key, r.value);
  const rec = byKey.get(REPORT_RECIPIENTS_KEY);
  const trend = byKey.get(TREND_KEY);
  return {
    recipients: parseReportRecipients(typeof rec === "string" ? rec : null),
    seeded: byKey.has(REPORT_RECIPIENTS_KEY),
    trendRaw: typeof trend === "string" ? trend : null,
  };
}

export async function loadDiscoveryReport(
  admin: SupabaseClient,
  range: { from: string; to: string },
  today: string,
  trendRaw: string | null,
): Promise<DiscoveryReport> {
  const calls = await loadCountedDiscoveryCalls(admin, range.from, range.to);
  const outcomes = await loadResolvedOutcomes(
    admin,
    calls.map((c) => ({ id: c.id, clientId: c.client_id, date: c.date })),
    today,
  );
  return buildDiscoveryReport({
    calls,
    outcomes,
    from: range.from,
    to: range.to,
    trendWindow: trendRaw ? parseTrendWindow(trendRaw) : { ...DEFAULT_TREND_WINDOW },
  });
}

export interface ResendOutcome {
  providerId: string | null;
  failure: string | null;
}

export async function sendViaResend(
  cfg: ReportMailConfig,
  mail: {
    to: string[];
    subject: string;
    html: string;
    text: string;
    headers?: Record<string, string>;
  },
): Promise<ResendOutcome> {
  const payload: Record<string, unknown> = {
    from: cfg.from,
    to: mail.to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  };
  if (cfg.replyTo) payload.reply_to = cfg.replyTo;
  if (mail.headers && Object.keys(mail.headers).length) payload.headers = mail.headers;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const r = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    const out = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
    if (r.ok && out.id) return { providerId: out.id, failure: null };
    return {
      providerId: null,
      failure: `Resend ${r.status}: ${out.message ?? r.statusText ?? "unknown error"}`,
    };
  } catch (e) {
    return {
      providerId: null,
      failure:
        (e as Error)?.name === "AbortError"
          ? "The email service didn't answer within 20 seconds"
          : `Couldn't reach the email service: ${String(e)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
