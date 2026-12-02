import { useEffect, useMemo, useState } from "react";
import {
  FREEDOM_OUTCOME_LABELS,
  type FreedomOutcome,
  type FreedomReport,
  type FreedomRow,
  type MenteeMgmtStatus,
} from "../db";
import { SectionId } from "./SectionId";
import { num, fmtDate } from "../format";

// §004 review dialog (§911): opened from "Review mentees" on the "Meetings to
// Freedom!" card. Lists every measured mentee with their 1-on-1 meeting count
// and the status the card is using, and lets staff confirm it or set it to
// Graduated / Quit / Still active. A choice writes the mentee's hand-set status
// (the same field the Mentees tab edits) and the card updates at once.
interface Props {
  report: FreedomReport;
  onSetStatus: (id: string, status: MenteeMgmtStatus) => Promise<void>;
  onClose: () => void;
}

type Filter = "todo" | "all" | FreedomOutcome;
const CHOICES: readonly { outcome: "graduated" | "quit" | "active"; label: string }[] = [
  { outcome: "graduated", label: "Graduated" },
  { outcome: "quit", label: "Quit" },
  { outcome: "active", label: "Active" },
];
const EXACT_LABEL: Record<string, string> = {
  fired: "fired",
  no_mentoring: "no mentoring",
  declined: "declined",
};

function sourceNote(r: FreedomRow): string {
  if (r.source === "hand") return "confirmed";
  if (r.source === "notion") return "from Notion, not confirmed";
  if (r.source === "ca") return "CoachAccountable's guess, not confirmed";
  return "no status yet";
}

export function FreedomReviewModal({ report, onSetStatus, onClose }: Props) {
  const [filter, setFilter] = useState<Filter>(report.unconfirmed > 0 ? "todo" : "all");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  // Mentees set in this visit stay in the "To confirm" list, so a wrong click
  // can be corrected without hunting for the row.
  const [touched, setTouched] = useState<Set<string>>(new Set());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return report.rows.filter((r) => {
      if (filter === "todo" && r.confirmed && !touched.has(r.id)) return false;
      if (filter !== "todo" && filter !== "all" && r.outcome !== filter) return false;
      if (q && !`${r.name} ${r.mentor ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [report.rows, filter, search, touched]);

  async function choose(r: FreedomRow, outcome: "graduated" | "quit" | "active") {
    if (r.confirmed && r.outcome === outcome) return;
    // Confirming the status already shown keeps its exact wording (e.g. a
    // Notion "declined" stays declined); a change writes the plain choice.
    const status = (r.outcome === outcome && r.status ? r.status : outcome) as MenteeMgmtStatus;
    setError(null);
    setTouched((prev) => new Set(prev).add(r.id));
    setSaving((prev) => new Set(prev).add(r.id));
    try {
      await onSetStatus(r.id, status);
    } catch (e) {
      setError(`${r.name}: not saved. ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving((prev) => {
        const next = new Set(prev);
        next.delete(r.id);
        return next;
      });
    }
  }

  const filters: { key: Filter; label: string; n: number }[] = [
    { key: "todo", label: "To confirm", n: report.unconfirmed },
    { key: "all", label: "All", n: report.n },
    { key: "graduated", label: "Graduated", n: report.byOutcome.graduated.n },
    { key: "quit", label: "Quit", n: report.byOutcome.quit.n },
    { key: "active", label: "Still active", n: report.byOutcome.active.n },
    { key: "review", label: "No status", n: report.byOutcome.review.n },
  ];

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal__card modal__card--wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <h2>
            Meetings to Freedom — review mentees <SectionId id="metrics.freedomReview" />
          </h2>
          <button className="btn btn--sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="modal__body">
          <p className="view__hint">
            Every mentee measured on the card, with their 1-on-1 meeting count. Click{" "}
            <strong>Graduated</strong>, <strong>Quit</strong> or <strong>Active</strong> to confirm
            the status shown or change it. It saves at once, for everyone, as the mentee's status on
            the Mentees tab. Fired, no mentoring and declined count as Quit here; set those exact
            statuses on the Mentees tab.
          </p>
          <div className="freedom-review__bar">
            <div className="seg" role="tablist" aria-label="Which mentees to list">
              {filters.map((f) => (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={filter === f.key}
                  className={`seg__btn ${filter === f.key ? "seg__btn--active" : ""}`}
                  onClick={() => setFilter(f.key)}
                >
                  {f.label} ({num(f.n)})
                </button>
              ))}
            </div>
            <input
              type="search"
              className="freedom-review__search"
              placeholder="Search mentee or mentor"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search mentee or mentor"
            />
          </div>
          {error && (
            <p className="view__hint" style={{ color: "var(--err-text)" }}>
              <strong>{error}</strong>
            </p>
          )}
          {visible.length === 0 ? (
            <p className="muted">
              {filter === "todo" && !search
                ? "Every measured mentee has a confirmed status."
                : "No mentees match."}
            </p>
          ) : (
            <div className="table-scroll">
              <table className="table freedom-review__table">
                <thead>
                  <tr>
                    <th>Mentee</th>
                    <th>Mentor</th>
                    <th className="num">1-on-1 meetings</th>
                    <th>First</th>
                    <th>Last</th>
                    <th>Status now</th>
                    <th>Confirm or set</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => {
                    const exact = r.status ? EXACT_LABEL[r.status] : undefined;
                    return (
                      <tr key={r.id}>
                        <td>{r.name}</td>
                        <td>{r.mentor ?? "—"}</td>
                        <td className="num">{num(r.meetings)}</td>
                        <td>{fmtDate(r.firstMeeting)}</td>
                        <td>{fmtDate(r.lastMeeting)}</td>
                        <td>
                          <span className={`freedom-pill freedom-pill--${r.outcome}`}>
                            {FREEDOM_OUTCOME_LABELS[r.outcome]}
                            {exact ? ` (${exact})` : ""}
                          </span>
                          <span className="freedom-review__source">
                            {r.confirmed ? "✓ " : ""}
                            {sourceNote(r)}
                          </span>
                        </td>
                        <td>
                          <div className="freedom-review__choices">
                            {CHOICES.map((c) => {
                              const on = r.outcome === c.outcome;
                              return (
                                <button
                                  key={c.outcome}
                                  className={`btn btn--sm ${
                                    on && r.confirmed ? "freedom-review__choice--on" : ""
                                  }`}
                                  disabled={saving.has(r.id)}
                                  aria-pressed={on && r.confirmed}
                                  onClick={() => choose(r, c.outcome)}
                                  title={
                                    on && r.confirmed
                                      ? `${r.name} is confirmed as ${c.label}`
                                      : on
                                        ? `Confirm ${r.name} as ${c.label}`
                                        : `Set ${r.name} to ${c.label}`
                                  }
                                >
                                  {on && !r.confirmed ? `Confirm ${c.label}` : c.label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="modal__foot muted">
          {num(report.n)} measured · {num(report.unconfirmed)} to confirm.{" "}
          {report.noMeetings > 0 &&
            `${num(report.noMeetings)} mentees with no 1-on-1 meeting are not listed.`}
        </div>
      </div>
    </div>
  );
}
