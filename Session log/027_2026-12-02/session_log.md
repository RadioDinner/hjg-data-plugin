# Session 027 — 2026-12-02

## What shipped
- §004 "Meetings to Freedom!": the per-mentee table is collapsible (▸ Mentees (N), remembered
  per browser, default open) and scrolls inside a box about 340 px tall with a pinned header
  row, so the cards below stay in reach. v0.18.0, on branch
  `claude/vibrant-brahmagupta-1buory`, then **merged to `main`** (fast-forward) on the user's
  "merge it to main". Commit `a30ceb2` plus this wrap commit.
- Files: `src/views/MetricsView.tsx` (`ChartCard` prop `tableFold`), `src/styles.css`
  (`.table-fold*`), `src/help/articles.ts`, `package.json` / lockfile.

## Directional decisions
- Read "the grid" as the per-mentee table inside the card (the card itself already collapses).
- Built as an opt-in `ChartCard` prop, used only by §004 for now.

## Gates
typecheck, verify, lint (0 errors / 14 pre-existing warnings), prettier, build: all pass.
Scroll box + pinned header render-checked on static markup with the real stylesheet (1200 px,
390 px). The toggle was not exercised in a running app; no live data.

## Open / next
- User checks the card on the live app (chip `v0.18.0`). Is the box height right? Apply the same to other long tables?
- No migration. Next migration number is still `9958`.
