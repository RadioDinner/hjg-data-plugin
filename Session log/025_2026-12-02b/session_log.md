# Session 025 — 2026-12-02 (b)

## What shipped
Nothing in the app. No code change, no migration, no version bump (chip stays `v0.16.0`).

## What was asked
The user sent the Supabase **organization** Usage page (Free Plan, "All projects") and asked
whether the 0.811 / 1 GB Storage Size is mostly people's pictures, and for an archive tool to
export old sold / old expired ads and back them up offline.

## Findings
- **This repo has no ads.** HJG Data Hub writes to Supabase Storage in one place only: the
  private `receipts` bucket (`src/db.ts` `uploadReceipt`, migration 9965). Emailed pay-stub PDFs
  are stored in the database (`paystubs.pdf_base64`), so they count toward Database Size.
- The usage page is organization-wide, so the storage almost certainly belongs to another
  project in the same Supabase organization (the ads app — presumably The Plain Exchange).
  Not verified: the session has no Supabase access and that repo is not attached.
- The banner is the urgent item: the previous cycle exceeded **Cached Egress**; grace period
  ends 24 Dec 2026, after which requests can return 402. Cached egress is CDN-served traffic,
  which for an ads site is mostly photo views. Archiving old ads lowers Storage Size but does
  not by itself lower egress.

## Directional decisions
- No archive tool was built here: it belongs in the ads app's repo, and the plan needs the
  user's answers first (which repo, what counts as "old", delete after export or keep).
- Gave the user a SQL query to break storage down by bucket, to run per project.

## Open questions / next step
1. Which repository is the ads app? (Attach it, or open a session there.)
2. Archive rules: age threshold, and whether the tool deletes from Supabase after a verified
   export.
3. Egress: find what drove last cycle's cached egress (full-size images in list views is the
   usual cause).
4. Carried over from 024: user reviews §004 on real data. Next migration number is still `9959`.
