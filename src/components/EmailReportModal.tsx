import { useEffect, useState } from "react";
import { previewDiscoveryReport, sendDiscoveryReport, type ReportPreview } from "../api";
import { fetchReportEmailLog, type ReportEmailRecord } from "../db";
import { fmtDate, fmtDateTime } from "../format";
import { todayYmd } from "../../lib/conversion";
import { HelpButton } from "./HelpDrawer";
import { SectionId } from "./SectionId";

// Email graph (§912) — the confirm step before the "Discovery calls → conversion"
// report goes out. It shows the EXACT email (built by the server from the same
// data as the card), who is on the saved recipient list, and the recent sends and
// emailed requests. The server sends only to the saved list (api/send-report).
export function EmailReportModal({
  from,
  to,
  onSent,
  onClose,
}: {
  from: string; // the Metrics range on screen (Period A)
  to: string;
  onSent: (recipients: string[]) => void;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [log, setLog] = useState<ReportEmailRecord[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    previewDiscoveryReport({ from, to, today: todayYmd(), note: "" })
      .then((p) => live && setPreview(p))
      .catch((e) => live && setLoadErr(e instanceof Error ? e.message : String(e)));
    fetchReportEmailLog().then((rows) => live && setLog(rows));
    return () => {
      live = false;
    };
  }, [from, to]);

  const ready = !!preview && preview.configured && preview.recipients.length > 0;

  async function send() {
    setBusy(true);
    setErr(null);
    try {
      const out = await sendDiscoveryReport({ from, to, today: todayYmd(), note });
      onSent(out.to);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal" onClick={() => !busy && onClose()}>
      <div className="modal__card" style={{ maxWidth: 780 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            Email graph — Discovery calls{" "}
            <HelpButton id="metrics.emailReport" label="Emailing the graph" />
            <SectionId id="metrics.emailReport" />
          </h2>
          <button className="btn btn--sm" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>
        <div className="modal__body" style={{ padding: "12px 20px 16px" }}>
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
            Sends the graph and its numbers for{" "}
            <strong>
              {fmtDate(from)} → {fmtDate(to)}
            </strong>{" "}
            (the range on screen). The bars are always colored by outcome.
          </p>

          {loadErr && (
            <div className="notice notice--warn" style={{ fontSize: 13 }}>
              Couldn&apos;t build the email: {loadErr}
            </div>
          )}
          {!preview && !loadErr && <p className="muted">Building the email…</p>}

          {preview && (
            <>
              <div style={{ fontSize: 13, marginBottom: 4 }}>
                <strong>To</strong> ({preview.recipients.length}):
              </div>
              {preview.recipients.length > 0 ? (
                <div style={{ fontSize: 13, wordBreak: "break-word" }}>
                  {preview.recipients.join(", ")}
                </div>
              ) : (
                <div className="notice notice--warn" style={{ fontSize: 13 }}>
                  {preview.seeded
                    ? "The recipient list is empty. Add addresses in Company options → Reports → Report recipients, then come back."
                    : "The recipient list isn't set up yet — apply migration 9958_report_emails.sql in the Supabase SQL Editor, then add addresses in Company options → Reports."}
                </div>
              )}
              {preview.invalid.length > 0 && (
                <div className="notice notice--warn" style={{ fontSize: 12, marginTop: 6 }}>
                  Skipped, not an email address: {preview.invalid.join(", ")}
                </div>
              )}
              {!preview.configured && (
                <div className="notice notice--warn" style={{ fontSize: 12, marginTop: 6 }}>
                  Email isn&apos;t set up yet — RESEND_API_KEY and a sender (REPORT_FROM or
                  PAYSTUB_FROM) must be set in Vercel.
                </div>
              )}
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                Everyone on the list sees the other addresses. Change the list in Company options →
                Reports.
              </div>

              <label style={{ display: "block", fontSize: 13, marginTop: 12 }}>
                <strong>Note</strong>{" "}
                <span className="muted">(optional, shown above the graph)</span>
                <textarea
                  rows={2}
                  value={note}
                  maxLength={1000}
                  onChange={(e) => setNote(e.target.value)}
                  disabled={busy}
                  style={{
                    display: "block",
                    width: "100%",
                    marginTop: 4,
                    resize: "vertical",
                    background: "var(--panel-2)",
                    border: "1px solid var(--line)",
                    borderRadius: 6,
                    color: "var(--text)",
                    padding: "6px 8px",
                    fontSize: 13,
                  }}
                />
              </label>

              <div style={{ fontSize: 13, margin: "12px 0 4px" }}>
                <strong>Subject:</strong> {preview.subject}
              </div>
              <iframe
                title="Email preview"
                sandbox=""
                srcDoc={preview.html}
                style={{
                  width: "100%",
                  height: 420,
                  border: "1px solid var(--line)",
                  borderRadius: 6,
                  background: "#f3f4f1",
                }}
              />
            </>
          )}

          {err && (
            <div className="notice notice--warn" style={{ fontSize: 12, marginTop: 8 }}>
              {err}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
            <button className="btn btn--sm btn--primary" onClick={send} disabled={!ready || busy}>
              {busy
                ? "Sending…"
                : `Send to ${preview?.recipients.length ?? 0} recipient${preview?.recipients.length === 1 ? "" : "s"}`}
            </button>
            <button className="btn btn--sm" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>

          {log.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                Recent sends and emailed requests
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="table" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>How</th>
                      <th>Result</th>
                      <th>From / subject</th>
                      <th>Sent to</th>
                    </tr>
                  </thead>
                  <tbody>
                    {log.map((r) => (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: "nowrap" }}>{fmtDateTime(r.createdAt)}</td>
                        <td>{r.source === "button" ? "Button" : "Email request"}</td>
                        <td>
                          {r.status}
                          {r.reason ? ` — ${r.reason}` : ""}
                        </td>
                        <td style={{ wordBreak: "break-word" }}>
                          {r.requestedBy ?? "—"}
                          {r.subject ? ` · “${r.subject}”` : ""}
                        </td>
                        <td style={{ wordBreak: "break-word" }}>
                          {r.toEmails.length ? r.toEmails.join(", ") : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
