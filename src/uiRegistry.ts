// Central registry of stable 3-digit ids for every addressable UI section
// (screen / card / chartcard / editor / table / modal / drawer). The number is the
// source of truth — assigned ONCE here and never changed, so "fix section 104"
// always points at the same element. See UI_INDEX.md for the browsable list.
//
// RULES (append-only):
//  - Never renumber an existing key. To remove an element, retire its number
//    (leave the entry or delete it) — do NOT reuse the number for something else.
//  - Adding a section = add ONE entry here + drop a <SectionId id="key" /> in the
//    JSX. Numbers are grouped by area so ranges are mnemonic:
//      0xx Metrics · 1xx Journeys · 2xx Pay/Build · 3xx Raw data · 4xx Admin (45x
//      Company options) · 5xx Mentees · 6xx Margins · 7xx Discovery · 8xx Maps ·
//      9xx modals/drawers.
//  - Keys mirror the help-article ids where one exists (e.g. metrics.capacity).

export const UI_SECTIONS: Record<string, number> = {
  // 0xx — Metrics
  "metrics.screen": 1,
  "metrics.compare": 2,
  "metrics.conversion": 3,
  "metrics.freedom": 4,
  "metrics.jyfVsMentoring": 5,
  "metrics.meetings": 6,
  "metrics.mentees": 7,
  "metrics.mentors": 8,
  "metrics.capacity": 9,
  "metrics.resource": 10,
  "metrics.pipelineTiming": 11, // §102 leg-timing moved here in the mentee-mgmt rework
  "metrics.funnel": 12, // mentee funnel + exits, moved from Mentees → Metrics (2026-06-27)

  // 1xx — Journeys (RETIRED 2026-06-24 — the Journeys tab was removed in the mentee-
  // management rework. Numbers kept reserved per the append-only rule; do not reuse.)
  "journeys.screen": 101,
  "journeys.pipelineTiming": 102,
  "journeys.timeline": 103,
  "journeys.stageDays": 104,
  "journeys.meetings": 105,
  "journeys.menteeRecord": 106,
  "journeys.statusEditor": 107,

  // 2xx — Pay staff + Build payout
  "pay.screen": 201,
  "pay.payoutByMonth": 202,
  "build.screen": 203,
  "build.review": 204,
  "pay.reconcile": 205,
  "pay.hourly": 206, // Pay staff -> Hourly staff (timesheet pay) sub-mode (2026-07-21)
  "pay.history": 207, // Pay staff -> Pay stub history archive sub-mode (2026-07-21)
  "timeclock.screen": 208, // Time clock tab (clock in/out -> payroll; pay family) (2026-07-22)
  "timeclock.entries": 209, // Time clock: my entries + submit-for-payroll card (2026-07-22)
  "build.pieces": 210, // Build payout -> Piece work (flat per-unit pay) card (2026-07-25)
  "pay.hourly.pieces": 211, // Hourly staff -> Piece work (flat per-unit pay) card (2026-07-25)
  "build.hours": 212, // Build payout -> Hourly work (hours × rate, paid in full) card (2026-09-25)

  // 3xx — Raw data
  "raw.screen": 301,

  // 4xx — Admin (45x Company options)
  "admin.screen": 400,
  "admin.sync": 401,
  "admin.manualMetrics": 402,
  "admin.capacity": 403,
  "admin.settings": 404,
  "admin.users": 405, // User permissions: per-user tab access management (2026-07-22)
  "options.screen": 451,
  "options.payGroups": 452, // Payment groups: engagement templates × staff groups (2026-07-09)

  // 5xx — Mentees (rebuilt mentee management, 2026-06-24)
  "mentees.screen": 501,
  "mentees.roster": 502,
  "mentees.detail": 503, // per-mentee detail incl. the 3-source (CA/Notion/hand) panel
  "mentees.funnel": 504, // RETIRED 2026-06-27 — funnel moved to Metrics (metrics.funnel=12). Reserved.
  "updateMentee.screen": 551, // Update Mentee tab (55x = mentee-update family) (2026-07-22)
  "updateMentee.transition": 552, // Transition Mentee form (from-state -> Transition to...) (2026-07-22)

  // 6xx — Margins (65x = financial-event reporting)
  "margins.screen": 601,
  "margins.mentoring": 602, // Margins on Mentoring — per-mentee margin per meeting (2026-09-17)
  "margins.mentoring.invoices": 603, // …its Invoices inset table (2026-09-17)
  "margins.mentoring.meetings": 604, // …its Meetings inset table (2026-09-17)
  "margins.mentoring.engagements": 605, // …its Engagements inset table (2026-09-17)
  "margins.tiers": 606, // Margins by tier — all active mentees grouped by 4x / 2x / 1x (2026-09-17)
  "margins.tiers.mentees": 607, // …its per-mentee breakdown inset table (2026-09-17)
  "margins.mentorCost": 608, // Mentor pay cost by month — piece work + hourly as a cost to HJG (2026-09-25)
  "margins.mentorCost.mentors": 609, // …its per-mentor breakdown inset table (2026-09-25)
  "finevent.screen": 651, // Report financial event tab (2026-07-22)
  "finevent.form": 652, // Report financial event: the entry form card (2026-07-22)

  // 7xx — Discovery
  "discovery.screen": 701,

  // 8xx — Maps
  "maps.screen": 801,

  // 9xx — Modals & drawers
  "modal.payExplore": 901,
  "modal.explore": 902,
  "modal.marginsDrill": 903, // RETIRED 2026-09-17 — the Margins tab was rebuilt; reserved, do not reuse
  "drawer.help": 904,
  "modal.payoutLineDetail": 905, // per-mentee invoice/payment drill-down on Build payout (2026-07-09)
  "modal.paymentSent": 906, // Payment sent — Melio reference dialog on Build payout §204 (2026-07-22)
  "drawer.notifications": 907, // Topbar notifications bell + feed (2026-07-22)
  "modal.emailStub": 908, // Email pay stub — confirm + send (Build payout / Hourly staff / History) (2026-09-25)
  "modal.hourlyPaymentSent": 909, // Payment sent — Melio reference dialog on Hourly staff §206 (2026-09-25)
  "metrics.jyfCohortSettings": 910, // §005 cohort settings — which engagement names count as JYF / 4x / 2x / 1x (2026-10-28)
  "metrics.freedomReview": 911, // §004 review dialog — the measured mentees + confirm / set Graduated / Quit / Active (2026-12-02)
  "metrics.emailReport": 912, // §003 Email graph dialog — preview, saved recipients, send, recent sends + emailed requests (2026-12-03)
};

// 3-digit, zero-padded string for a key (e.g. "104"); "" if the key is unknown.
export function sectionNumber(key: string): string {
  const n = UI_SECTIONS[key];
  if (n == null) {
    if (import.meta.env?.DEV) console.warn(`[uiRegistry] unknown section key: "${key}"`);
    return "";
  }
  return String(n).padStart(3, "0");
}

// Dev-only integrity check: warn on any number assigned to two keys.
if (import.meta.env?.DEV) {
  const seen = new Map<number, string>();
  for (const [key, n] of Object.entries(UI_SECTIONS)) {
    if (seen.has(n))
      console.warn(`[uiRegistry] duplicate section number ${n}: "${seen.get(n)}" and "${key}"`);
    seen.set(n, key);
  }
}
