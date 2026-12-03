import { timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { withApi, sendError } from "../lib/http.js";
import { getAdminClient } from "../lib/supabase-admin.js";
import { decideInbound, discoveryReportEmail, parseFromAddress } from "../lib/discoveryReport.js";
import {
  loadDiscoveryReport,
  loadReportSettings,
  ownSendingAddresses,
  reportMailConfig,
  reportToday,
  sendViaResend,
} from "../lib/reportSend.js";

// POST /api/report-inbound?key=<REPORT_INBOUND_SECRET> — Resend's `email.received`
// webhook: the email auto-reply for the discovery report.
//
// Someone emails a request ("discovery graph", optionally "last 6 months" /
// "2025" …) to the user's own mailbox; a mailbox rule passes it on to the app's
// Resend receiving address; Resend calls this endpoint with the message's
// sender + subject (never its body); the app replies with the report.
//
// What keeps it safe:
//   • the caller must present the shared secret in the URL (Vercel hands a
//     function the parsed body only, so a signature over the raw bytes can't be
//     checked here);
//   • a reply goes ONLY to the sender, and ONLY when that address is already on
//     the saved recipient list — nothing in the request can add an address;
//   • the app's own sending addresses are ignored (no mail loops), each message
//     id is handled once, and a requester gets at most one reply per 2 minutes
//     and 10 per day.
// Every message lands in report_emails (migration 9958), replied to or not, so
// staff can see what arrived and why it was ignored.

function secretOk(provided: unknown): boolean {
  const want = process.env.REPORT_INBOUND_SECRET?.trim() ?? "";
  const got = typeof provided === "string" ? provided : "";
  if (want.length < 16 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export default withApi(
  async (req: VercelRequest, res: VercelResponse) => {
    if (!process.env.REPORT_INBOUND_SECRET?.trim())
      return sendError(res, 503, "REPORT_INBOUND_SECRET isn't set in Vercel");
    if (!secretOk(req.query.key)) return sendError(res, 401, "Bad or missing key");

    const body = (typeof req.body === "string" ? safeJson(req.body) : req.body) as {
      type?: unknown;
      data?: Record<string, unknown>;
    } | null;
    if (body?.type !== "email.received" || !body.data) {
      res.status(200).json({ ok: true, handled: false });
      return;
    }
    const d = body.data;
    const emailId = typeof d.email_id === "string" ? d.email_id.slice(0, 200) : "";
    const fromRaw = typeof d.from === "string" ? d.from : "";
    const subject = typeof d.subject === "string" ? d.subject.slice(0, 500) : "";
    const messageId = typeof d.message_id === "string" ? d.message_id.slice(0, 500) : "";
    if (!emailId) return sendError(res, 400, "email_id is missing");

    const admin = getAdminClient();
    const requester = parseFromAddress(fromRaw);

    // Claim the message first: Resend retries deliveries, and the unique
    // inbound_email_id makes every retry after the first a no-op.
    const claim = await admin
      .from("report_emails")
      .insert({
        source: "inbound",
        report: "discovery",
        status: "received",
        requested_by: requester ?? fromRaw.slice(0, 320),
        subject,
        inbound_email_id: emailId,
      })
      .select("id")
      .maybeSingle();
    if (claim.error) {
      if (claim.error.code === "23505") {
        res.status(200).json({ ok: true, handled: false, duplicate: true });
        return;
      }
      return sendError(
        res,
        500,
        `Couldn't write the report log (${claim.error.message}) — is migration 9958_report_emails.sql applied?`,
      );
    }
    const rowId = (claim.data as { id: string } | null)?.id ?? null;
    const finish = async (patch: Record<string, unknown>) => {
      if (rowId) await admin.from("report_emails").update(patch).eq("id", rowId);
    };

    const settings = await loadReportSettings(admin);
    let recentSentAt: string[] = [];
    if (requester) {
      const since = new Date(Date.now() - 86_400_000).toISOString();
      const recent = await admin
        .from("report_emails")
        .select("created_at")
        .eq("source", "inbound")
        .eq("status", "sent")
        .eq("requested_by", requester)
        .gte("created_at", since);
      if (recent.error) throw new Error(recent.error.message);
      recentSentAt = ((recent.data ?? []) as { created_at: string }[]).map((r) => r.created_at);
    }
    const today = reportToday();
    const decision = decideInbound({
      from: fromRaw,
      subject,
      recipients: settings.recipients.valid,
      ownAddresses: ownSendingAddresses(),
      recentSentAt,
      today,
      nowMs: Date.now(),
    });
    if (decision.action === "ignore") {
      await finish({ status: "ignored", reason: decision.reason });
      res.status(200).json({ ok: true, handled: false });
      return;
    }

    const cfg = reportMailConfig();
    if (!cfg) {
      await finish({
        status: "failed",
        reason: "Email isn't set up (RESEND_API_KEY / REPORT_FROM)",
      });
      res.status(200).json({ ok: true, handled: false });
      return;
    }
    const report = await loadDiscoveryReport(admin, decision.range, today, settings.trendRaw);
    const content = discoveryReportEmail(report, { generatedOn: today });
    const sent = await sendViaResend(cfg, {
      to: [decision.to],
      subject: content.subject,
      html: content.html,
      text: content.text,
      headers: messageId ? { "In-Reply-To": messageId, References: messageId } : undefined,
    });
    await finish({
      status: sent.failure ? "failed" : "sent",
      to_emails: [decision.to],
      range_from: decision.range.from,
      range_to: decision.range.to,
      reason: sent.failure,
      provider_id: sent.providerId,
    });
    res.status(200).json({ ok: true, handled: !sent.failure });
  },
  { methods: ["POST"], auth: "none", cacheTtl: 0 },
);

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
