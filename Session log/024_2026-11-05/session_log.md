# Session 024 — 2026-11-05

## What shipped
No app code. This session answered a question: "how can I be positive I'm not double
paying mentors, and how can I verify payment accuracy?" Assessment only, no build
(CLAUDE.md: plan first for anything beyond a small change).

## Findings — what the app already guarantees
- One build per mentor-month: `payout_builds` has a unique index on
  `(coach_id, service_month)` (9989). Two payout records for the same mentor-month
  can't exist.
- One coach per invoice: the engine (`lib/pay.ts`) credits each invoice to exactly one
  coach (primary coach = owner, else engagement cover). An invoice can't pay two
  mentors in one month.
- Each invoice pays exactly 100% across two slices: `(1−e)` in its month, `e` in the
  next. verify §8/§9 asserts running + remaining = full billed value. The
  Reconciliation panel (§205) shows this per mentor.
- Invoice mirror upserts on CA invoice `id`, so re-syncs can't duplicate rows.
- Payment sent (§906) stores `payment_sent_at` + Melio `payment_ref`; paid months show
  `paid ✓`, print becomes Reprint, email is blocked when the total drifted from the
  approved build (`api/send-paystub.ts` re-checks `built_total`).

## Findings — where a double payment can still slip through
1. **Melio is not connected.** The app only knows what a human marked. A payment sent
   in Melio but not marked here reads "approved, unpaid" and can be sent again.
   `payment_ref` is free text with no uniqueness constraint.
2. **Reopen after paid.** Allowed with a confirm. The payment record keeps the old
   `sent_at`/`ref` but there is **no `paid_amount` column**, so after a re-approve at a
   new total nothing records what was actually sent vs. what the build now says.
3. **Manual override in month M + auto rollover in M+1** (the most realistic path).
   Line flips/overrides are per month (help article §155 says so). If a reviewer
   overrides a line in M to pay an invoice in full, M+1 still auto-rolls that
   invoice's `e` slice in. No cross-month check exists.
4. **Mentor handoff.** Owner changes in CA re-attribute every slice to the new
   coach on the next engine run. A paid month for coach A keeps its saved total, but
   the same invoice can land in coach B's build for the same month. Only the drift
   flag on A's screen hints at it.
5. **Hand-entered piece work / hourly lines** have no duplicate detection across
   months.
6. **The engine is live, not frozen.** Paid builds store totals + line decisions, not
   the invoice snapshot. A voided-and-reissued CA invoice (new ID) would be counted
   again; the archived stub HTML/PDF (§207) is the only frozen record.

## Recommendation given to the user (not built)
A "Payment audit" screen + two DB guards:
- Mentor × month grid: engine now vs. built vs. paid, status, stubs count, and flags
  (approved-not-paid, paid-then-reopened, paid ≠ built, duplicate Melio ref, two
  stubs with different totals).
- Invoice ledger: each mentoring invoice with its two slices and which build (coach,
  month, status, paid) each landed in; flag paid fraction > 100% or override-in-M +
  rollover-in-M+1.
- Migration: `paid_amount` on `payout_builds` captured at mark time, and a partial
  unique index on `payment_ref`. Next migration number is **9959**.
- Optional: Melio CSV import to cross-match refs.

## Open questions / next step
- User decides whether to build the audit screen and which flags matter most.
- Confirm whether migrations 9960, 9961, 9962 are applied (still listed in HANDOFF).
