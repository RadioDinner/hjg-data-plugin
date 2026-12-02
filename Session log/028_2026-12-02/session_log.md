# Session 028 — 2026-12-02

## What shipped
Nothing. No code, migration or version change (chip stays `v0.18.0`).

## Directional decisions
None. The user asked how to update the Notion data. Answered: Notion is not
live-connected; the Notion zone is refreshed by exporting the Notion Mentees
Database as CSV and using **Import Notion CSV** on the Mentees tab.

## Open questions / next step
- Whether the user wants a live Notion connection (API sync) instead of the
  CSV import. Not asked for; not built.
- HANDOFF.md START HERE (session 027) is unchanged and still current.

## Follow-up (same session)
The user asked whether I can connect to Notion directly. Answered: the Notion
connector is installed on their account but not signed in, so this session has
no Notion tools. They connect it at claude.ai/customize/connectors and start a
new session. A dashboard-side automatic Notion sync is a separate feature and
was not requested or built.

## Plan: automatic Notion sync (planned only, nothing built)
The user asked for a plan. Proposed in chat, awaiting their answers:
- New server endpoint `api/sync-notion.ts` + `lib/notionSync.ts`: reads the
  Notion Mentees Database through the Notion API (read-only token in Vercel env:
  `NOTION_TOKEN`, `NOTION_MENTEES_DATABASE_ID`) and fills the same `notion_*`
  zone the CSV import fills. CA zone and hand zone untouched. CSV import stays
  as a fallback.
- Pure mapper `lib/notionApi.ts` (Notion page properties -> `NotionImportRow`),
  reusing `reconcileCoach` / `planNotionUpsert`; new verify section.
- Migration `9958`: `mentees.notion_page_id` (unique) so rows match by Notion
  page id after the first link (name match only for the first link), plus
  `notion_gone_at` to mark rows no longer in Notion (mark, never delete).
- Trigger (recommended): runs before the CA step when "Sync now" is pressed,
  plus its own button on the Mentees tab. Daily schedule optional.
- Notion API details (version, data-source query endpoint, property shapes)
  must be read from Notion's current docs at build time, not from memory.
Open questions put to the user: when it should run; what to do with mentees
removed from Notion; who creates the Notion integration; how to get the
database's property types (connector or a schema dump on first run).
