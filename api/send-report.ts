import type { VercelRequest, VercelResponse } from "@vercel/node";
import { withApi, sendError, requestUser } from "../lib/http.js";
import { getAdminClient } from "../lib/supabase-admin.js";
import {
  MAX_REPORT_RECIPIENTS,
  discoveryReportEmail,
  isValidReportRange,
} from "../lib/discoveryReport.js";
import {
  loadDiscoveryReport,
  loadReportSettings,
  mayUseTab,
  reportMailConfig,
  reportToday,
  sendViaResend,
} from "../lib/reportSend.js";

// POST /api/send-report { from, to, today?, note?, preview? } — the "Email graph"
// button on the Metrics "Discovery calls → conversion" card.
//
// The browser names only the date range (and an optional note). The server
// rebuilds the numbers from the mirror itself and sends them to the SAVED
// recipient list (Company options → Reports) — never to an address in the request.
// `preview: true` returns the exact email without sending it.
// The caller must be signed in and allowed on the Metrics tab.
//
// Env: RESEND_API_KEY, and REPORT_FROM (falls back to PAYSTUB_FROM); optional
// REPORT_REPLY_TO (falls back to PAYSTUB_REPLY_TO) and REPORT_TZ.

export default withApi(
  async (req: VercelRequest, res: VercelResponse) => {
    const user = requestUser(req);
    const body = (typeof req.body === "string" ? safeJson(req.body) : req.body) as {
      from?: unknown;
      to?: unknown;
      today?: unknown;
      note?: unknown;
      preview?: unknown;
    } | null;
    if (!isValidReportRange(body?.from, body?.to))
      return sendError(res, 400, "A date range (from, to) of at most 60 months is required");
    const range = { from: body!.from as string, to: body!.to as string };
    const note = typeof body?.note === "string" ? body.note.slice(0, 1000) : "";
    const preview = body?.preview === true;

    const admin = getAdminClient();
    if (!(await mayUseTab(admin, user?.email ?? null, "metrics")))
      return sendError(res, 403, "Your account doesn't have access to Metrics");

    // The browser's own date keeps "pending vs not converted" identical to the
    // card on screen; anything more than a day from the server's clock is ignored.
    const serverToday = reportToday();
    const claimed = typeof body?.today === "string" ? body.today : "";
    const today =
      isValidReportRange(claimed, claimed) &&
      Math.abs(Date.parse(claimed) - Date.parse(serverToday)) <= 86_400_000
        ? claimed
        : serverToday;

    const settings = await loadReportSettings(admin);
    const report = await loadDiscoveryReport(admin, range, today, settings.trendRaw);
    const content = discoveryReportEmail(report, {
      note,
      sentBy: user?.email ?? null,
      generatedOn: today,
    });
    const cfg = reportMailConfig();
    const recipients = settings.recipients.valid;

    if (preview) {
      res.status(200).json({
        ok: true,
        subject: content.subject,
        html: content.html,
        recipients,
        invalid: settings.recipients.invalid,
        seeded: settings.seeded,
        configured: !!cfg,
      });
      return;
    }

    if (!cfg)
      return sendError(
        res,
        503,
        "Email isn't set up yet — add RESEND_API_KEY and REPORT_FROM (or PAYSTUB_FROM) in Vercel, then redeploy",
      );
    if (!recipients.length)
      return sendError(
        res,
        422,
        "The report recipient list is empty — add addresses in Company options → Reports",
      );
    if (recipients.length > MAX_REPORT_RECIPIENTS)
      return sendError(
        res,
        422,
        `The report recipient list has ${recipients.length} addresses; the limit is ${MAX_REPORT_RECIPIENTS}`,
      );

    const sent = await sendViaResend(cfg, {
      to: recipients,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
    const log = await admin.from("report_emails").insert({
      source: "button",
      report: "discovery",
      status: sent.failure ? "failed" : "sent",
      to_emails: recipients,
      requested_by: user?.email ?? null,
      range_from: range.from,
      range_to: range.to,
      reason: sent.failure,
      provider_id: sent.providerId,
    });
    if (sent.failure) return sendError(res, 502, `Email not sent — ${sent.failure}`);
    res.status(200).json({ ok: true, to: recipients, logged: !log.error });
  },
  { methods: ["POST"], auth: "user", cacheTtl: 0 },
);

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
