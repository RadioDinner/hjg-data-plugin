// Contextual-help articles (backlog feature: a "?" on cards that side-loads an
// explainer). Each article covers: what the number is, the logic behind it, and
// exactly which tables/columns feed it — so board users and staff can trust the
// dashboard without a guided tour.
//
// Articles are authored here as Markdown strings (a tiny renderer in
// src/components/HelpDrawer.tsx handles ## / ### headings, - lists, **bold**, and
// `code`). Keyed by a stable helpId so a <HelpButton id="…" /> anywhere resolves
// to the right article. Bundled with the code on purpose — versioned alongside the
// logic it describes, no extra write path or fetch. Add a card's help by adding an
// entry here and dropping a HelpButton with the matching id.

export interface HelpArticle {
  title: string;
  body: string; // Markdown
}

export const HELP_ARTICLES: Record<string, HelpArticle> = {
  "metrics.discovery": {
    title: "Discovery calls",
    body: `Intro / discovery calls in the selected date range.

### How it's counted
- Counted by the date the call was **booked** (the prospect's signup), not the date the call happened — so a month reflects demand that came in that month.
- Split **Phone** vs **Zoom** by the appointment type.

### Source
- \`ca_appointments\` rows categorized as *discovery* (the rules live in \`lib/config.ts\`).
- Placeholder / excluded clients are left out (\`ca_clients.is_excluded\` + the exclusion list in \`lib/config.ts\`).`,
  },

  "metrics.meetings": {
    title: "Mentee meetings",
    body: `The number of mentoring meetings that occurred in the range.

### How it's counted
- Counted by the meeting's **scheduled date**.
- Includes **1-on-1 and group** mentoring. Group "In Depth" / "Tracking Together" sessions count as mentoring meetings here — they're only carved out of *per-coach capacity* (so one group session doesn't look like many 1-on-1s).

### Source
- \`ca_appointments\` categorized as *mentoring* or *group* (\`lib/config.ts\`). Discovery calls are excluded.`,
  },

  "metrics.mentees": {
    title: "Active mentees",
    body: `Distinct mentees who had at least one mentoring meeting in the range.

### Logic
- A mentee is counted once no matter how many meetings they had.
- Counted by the meeting's **scheduled date**.
- Placeholder / test accounts are excluded (\`ca_clients.is_excluded\` + the name exclusion list in \`lib/config.ts\`).

> Note: the **Journeys** tab uses a broader "active" definition (a meeting *or* an open engagement within 45 days). This card is strictly "had a mentoring meeting in the range".`,
  },

  "metrics.mentors": {
    title: "Mentors",
    body: `Distinct coaches who ran at least one mentoring meeting in the range.

### Logic
- A coach is counted once regardless of how many mentees or meetings.
- Counted by the meeting's **scheduled date**.

### Source
- The \`coach_id\` on \`ca_appointments\` categorized as mentoring/group.`,
  },

  "metrics.conversion": {
    title: "Discovery calls → conversion",
    body: `Every discovery call in the range and how it resolved — this single card combines the call counts (total, plus the Phone / Zoom split) with the conversion outcomes.

### Reading the bars
- Each column's **height** is that month's total calls, **colored by outcome** (converted / pending / not converted / no show); the **line** is the conversion-rate **trend** (see below).
- **Channel:** **solid** segments are **Zoom** calls, **grid-patterned** segments are **Phone** calls.

### The trend line
- The line is a **trailing-window** conversion rate, not each month in isolation: each point is the rate over the window ending there, so it's smoother than the raw monthly rate. The **table** still lists the exact per-month rates.
- The window length — **N weeks or N months** — is an org-wide setting under **Company options → Metrics → "Conversion-rate trend window"** (default 3 months). A longer window = a smoother, slower-moving trend.
- It's computed from the calls in the selected range, so the **earliest points** reflect a shorter (warming-up) window.

### When a call converts
- A call **converts** when the prospect purchases **JumpStart Your Freedom (Waiting List)** (offering \`42840\`) on or after the call date.
- No purchase yet, still within 30 days of the call → **pending**.
- 30 days elapsed with no purchase → **not converted**.
- A **staff override** on the Discovery tab always wins over the automatic result.

### Rate
- **Conversion rate = converted ÷ resolved calls** (pending calls aren't counted against the rate until they resolve).

### Source
- \`ca_offering_submissions\` for offering \`42840\`, the discovery appointments, and any \`discovery_outcomes\` overrides. Pure resolver in \`lib/conversion.ts\`.`,
  },

  "metrics.emailReport": {
    title: "Emailing the discovery graph",
    body: `Send the **Discovery calls → conversion** graph and its numbers by email — with the **Email graph** button on that card, or by emailing a request and letting the app reply.

### What the email contains
- The headline numbers, the graph (calls per month, colored by outcome) and the month-by-month table. The **%** under each month is the trailing conversion-rate trend (the card's line).
- The graph is drawn in the email itself, not attached as a picture, so there is nothing to download and it survives a forward.
- The server rebuilds the numbers from the same data as the card. The bars are always colored by outcome; the card's Zoom / Phone bar split and Compare mode are not carried into the email.

### The button
- **Email graph** sends the range on screen (Period A) to the **saved recipient list**. The dialog shows the exact email first, and lets you add a short note.
- The list lives in **Company options → Reports → Report recipients** (one address per line). Everyone on the list sees the other addresses.

### Asking by email
- A request is an email whose **subject contains the word "discovery"**, for example *discovery graph*. Add a period if you want one: *last 6 months*, *last month*, *this quarter*, *last quarter*, *last year*, *2025*, *all time*. With no period you get this year to date.
- It is answered **only when the sender is on the recipient list**, and the reply goes **only to that sender**. Anything else is logged and ignored.
- Limits: one reply per sender every 2 minutes, 10 a day.
- How a request reaches the app: a rule in your own mailbox passes matching emails on to the app's receiving address (Resend). In Gmail use a filter with **Forward it to**; in Outlook / Microsoft 365 use a rule with **Redirect to** (not Forward), so the original sender is kept.

### Recent sends and emailed requests
- The dialog lists the latest sends and every emailed request with its result and, when ignored, the reason. Gmail's forwarding-confirmation email shows up here too; its code is in the subject line.

### Source
- \`lib/discoveryReport.ts\` (model, email, request rules), \`lib/discoveryData.ts\` (queries shared with the card), \`api/send-report.ts\`, \`api/report-inbound.ts\`. Log: \`report_emails\` (migration 9958).`,
  },

  "metrics.compare": {
    title: "Compare mode (Period A vs Period B)",
    body: `Compares two periods side by side.

### Periods
- **Period A** is the period you picked. **Period B** is what it's compared against.
- Presets **MoM / QoQ / YoY** derive Period B from A and **span-align** it — a year-to-date Period A is compared to the same year-to-date slice of the prior year, not a full year.
- Or set **custom** A and B ranges.

### The numbers
- **Δ** is the absolute change (A − B). **Δ%** is the change relative to Period B.
- Conversion-rate Δ is shown in **percentage points**, not percent-of-percent.
- Every time-series card also overlays Period B (a paired bar or a dashed line), and its table gains B + Δ columns.

Pure math lives in \`lib/compare.ts\`.`,
  },

  "pay.payout": {
    title: "How staff pay is computed",
    body: `Each mentor earns a **ramped share of the revenue billed** to their mentees, split across two months by each invoice's date (the method the former admin, Clayton, used).

### What counts (only 4×/2×/1× mentoring)
- Only **4×/2×/1× mentoring** revenue is mentor pay. **JumpStart/JYF**, mentor training, group, after-graduation, and uncovered revenue are **excluded** — surfaced in the **"Excluded from pay"** tile, never silently dropped. The tier comes from the covering **engagement** (reliably named), not the free-text invoice line.

### The share (ramp)
- The share **ramps with the MENTOR's tenure**: default month 1 = **35%**, month 2 = **50%**, month 3 onward = **60%** — applied to **all** their mentees. Tenure is from the mentor's earliest engagement (or a pinned start in Admin → Mentor capacity).
- A **fast-tracked mentor can have a custom ramp** (e.g. **50/60/60**), set per mentor in Admin → Mentor capacity → **Pay ramp**. Blank = the default 35/50/60.

### The two-month split (Clayton)
- Pay is on the amount **billed** (invoice \`amount\`); collected is reference only.
- An invoice dated on **day D** of its month is split by where D falls, over the **real length of that month**: \`elapsed = D / daysInMonth\`.
  - The **remaining** part \`(1 − elapsed)\` is paid in the **invoice's own month**.
  - The **elapsed** part rolls forward and is paid the **next month**.
- So a month's payout = **this month's invoice × (1 − elapsed) + last month's invoice × its elapsed**, all × the mentor's rate. Each invoice's two slices add back to its full share, so the mentor is made whole across the two months.

### Attribution (which coach gets paid)
- A mentee's invoice is credited to their **owner = CoachAccountable primary coach** (\`ca_clients.coach_id\`). Re-pair a mentee in CA + re-sync to move their pay to a different coach.
- **Fallback** (owner not synced yet — needs migration \`9984\` + a re-sync): the coach on the covering **engagement** — for the invoice's \`date_of\`, the most-recently-started engagement spanning it, else the most-days-covered coach that month.
- The **tier** always comes from the engagement coverage regardless of who's paid. Non-mentoring revenue (JumpStart/JYF, or no covering mentoring engagement) is **excluded from pay** and reported in the "Excluded from pay" total, never silently dropped.
- See the **"How clients are matched to coaches"** help for the full picture.

### Source
- \`ca_invoices\` (billed, service **date** \`date_of\`) + \`ca_clients.coach_id\` (owner) + \`ca_engagements\` (mentoring tier + fallback coach). Engine in \`lib/pay.ts\` (\`primaryCoachOf\` → \`mentoringCoverFor\`); see \`docs/legacy-pay-calculator.md\`.`,
  },

  "pay.build": {
    title: "Build payout — the review layer",
    body: `A deliberate **human checkpoint** over the automated pay engine, so every payment can be personally checked before money goes out.

### What you do
- Pick a **mentor + service month**; every engine-computed line for that coach/month is listed.
- The **Mentor list comes from Company options → Payment groups (§451)**: when any coaches are assigned to the Mentors group there, only THOSE mentors are offered here — that grid is how a departed mentor is retired from "whom to pay" (their historical lines stay in the data). With no coaches assigned yet, every coach with pay lines shows (legacy).
- The **service month defaults to the last PAID month** — the newest month marked *Payment sent*, or (before any payments are recorded) the month before today.
- **Include / exclude** each line with the checkbox, or **override** a line's payout and add a **note** explaining why.
- **Edit the Split %** in the header to reprice the whole build (blank = the engine's tenure-ramp split). It saves with the build, reprices every line live (a per-line **$ override still wins**), and prints on the pay stub as *"set by HJG for this month"*. Needs migration \`9971_payout_build_split.sql\` to persist.
- The side panel shows the **built (signed-off) total** vs the **engine total**, the **delta**, and how many lines were dropped / overridden.

### See the invoices behind a number
- **Click a mentee's name** to open the invoice/payment drill-down: every invoice whose slice built that payout, the **date(s) it was paid**, the method, and the line items — plus the **this-month slice + rolled-in slice = earned → payout** math spelled out.
- A payout blends **two months** (each invoice pays its remaining fraction in its own month and rolls its elapsed fraction — invoice day ÷ the real number of days in that month — into the next), so a mentee's **earned amount can differ from a single month's billed total**. The drill-down shows exactly which invoices produced it.
- **Pick what counts — invoice or line item.** Each invoice in the drill-down has an **Incl.** checkbox, and every **line item inside it** has its own checkbox. Lines matching the pay-eligible templates (**Company options → Payment groups**) are **selected automatically**; credits and unmatched charges carry a **review** pill for human judgment — flip any line by hand. The pay basis is the **sum of the counted lines**; earned and payout **recompute live** and save with the build. A **±N inv** tag flags an adjusted mentee, a **review N** tag flags judgment lines. A typed **override** still wins over the selection.
- **Flips are per-month.** Under the two-month split the same invoice also contributes a rolled-in slice to the NEXT month's build, which starts from the engine defaults — if a flip should carry (e.g. a credit kept out), repeat it when you review that month. The saved-build drift warning will flag any month whose numbers no longer match what was signed off.

### Piece work (pay that isn't a revenue share)
- The **Piece work** card adds flat **per-unit** pay on top of the mentee lines — *"$25 for every new mentee, and he had 8 in June"*. Enter the item, the quantity, and the rate each.
- It's added to the **built (signed-off) total** but **never to the engine total**, so it deliberately reads as **review delta** — the engine knows nothing about piece work.
- Piece-work lines print on the pay stub in the summary table, so the mentor sees them alongside their revenue share. Needs migration \`9964_pay_piece_work.sql\`.

### Hourly work (hours × rate, paid in full)
- The **Hourly work** card is for time a mentor is paid by the hour, like admin, training or events. Enter the date, the work, the hours and, optionally, a **per-line rate**. Leave the rate blank to use the card's **default rate**.
- It's paid **100% to the mentor**: the **Split % never applies**, the same as for other hourly staff. Like piece work, it adds to the **built total**, never the engine total.
- The default rate **pre-fills from the mentor's most recent build that has one**, and saves with this build.
- It prints on the **same pay stub** in the summary table, with its own *Hourly work* card. The stub's total row lists revenue share, piece work and hourly separately, so neither extra reads as a "review adjustment".
- It counts as a **cost on the Margins tab**, together with piece work: see *Mentor pay cost by month (§608)*. Needs migration \`9961_payout_build_hours.sql\`.
- Today you type the hours in by hand. Pulling them from the **Time clock** is the planned next step.

### Export
- **Export CSV** downloads the **data used to build the payout** — one row per contributing invoice (this-month + rolled-in slices), with the dates each was paid — not just the on-screen per-mentee summary. Piece-work and hourly lines get their own rows, so the rows add up to the **TOTAL**.

### Saving
- **Save draft** to come back later; **Approve** to sign the month off; **Reopen** to edit an approved month again. **Discard** removes the saved review.

### Payment sent (the money actually moved)
- Once a build is **approved**, the **Payment sent…** button records that the payout was actually paid — a dialog asks for the **Melio payment number** as the reference. Needs migration \`9969_payout_payment_sent.sql\`.
- A paid month shows a **paid ✓** pill, its dropdown entry reads *— paid ✓*, and the print button flips to **Reprint pay stub** so it's obvious the stub was already issued.
- The **Payments completed** strip on the picker card shows, per month, how many mentors are paid (**✓ paid** = everyone) — the at-a-glance "which months are done".
- Click **Payment sent ✓** again to edit the reference or clear the mark (e.g. a payment that bounced).

### Email stub (send it to the mentor)
- Once a build is **approved and saved**, **Email stub…** sends the pay stub to the mentor as a **PDF attachment**. A dialog shows exactly which address it goes to first.
- The address is the mentor's **Pay-stub email** (Admin → Mentor capacity) or, when that's blank, their **CoachAccountable email**.
- It's a button, never automatic — nothing is emailed until you click **Send email**. The button reads **Email stub ✓** once one has gone out; clicking it again sends a second copy.
- Disabled while the build is a draft, has unsaved changes, or the engine's numbers have drifted since approval — the emailed stub always matches the signed-off total. See **Emailing pay stubs** for the setup.

### Important
- This **never changes the engine's numbers** — overrides and exclusions live only in the review record (\`payout_builds\`). It's read-only toward CoachAccountable; the engine stays the source of truth.`,
  },

  "pay.hourly": {
    title: "Hourly staff — timesheet pay",
    body: `Pay for staff the invoice engine doesn't cover: they send a **time sheet**, you enter it here, and the app does the math and prints the stub.

### The flow
1. **Add the person** (name + default hourly rate). That rate is their standing rate; editing it here updates it for future months, while saved months keep the rate they were saved with.
2. Pick the **period month** and type in the timesheet lines — date, what they worked on, hours. The amount per line and the running total update live.
3. **Per-line rates.** Each line has its own **Rate ($/h)** box. Leave it **blank** to pay that line at the default rate; fill it in when that particular work bills higher (training delivery at $40/h on a $22/h sheet, say). Lines priced off the default are highlighted, and the pay stub grows a **Rate** column so the staff member can see exactly which work paid what.
4. **Piece work.** For pay that isn't hours at all — *"$25 for every new mentee, and he had 8 in June"* — use the **Piece work** card: item, quantity, rate each. It's added on top of the hours and printed as its own section on the stub.
5. Add an optional **adjustment** ($ + or −, with a reason) and a **pay stub note**.
6. **Save draft** while checking; **Approve** to lock it (the logged payout amount is stored with the build).
7. **Print** — a draft prints a watermarked *REVIEW COPY*, an approved build prints the final *PAY STUB*. Every print is **archived to History** automatically.
8. **Email stub…** (approved + saved only) sends the stub as a **PDF** to the person's **Pay-stub email** — the box under their rate (saved when you leave it; blank = their linked coach's email, if they have one). A dialog shows the address before anything is sent.
9. **Payment sent…** records that the approved payout was actually paid, with the **Melio payment number** as the reference — same as mentor payouts. A paid month shows **paid ✓** and the print button becomes **Reprint pay stub**.

**Total = Σ (each line's hours × its rate) + piece work + adjustment.**

Needs migrations \`9970_staff_hourly_pay.sql\` and \`9964_pay_piece_work.sql\`; emails and Payment sent need \`9962_paystub_email.sql\`.`,
  },

  "pay.history": {
    title: "Pay stub history",
    body: `The archive of **every printed pay stub** — mentor engine stubs and hourly timesheet stubs.

- Each stub is stored as the **exact HTML document that was generated**, so opening one shows precisely what was sent — even if invoices re-synced or reviews changed since.
- **view** opens the stub in a new window (print from there to re-send); **delete** removes an archived stub (only ones you archived).
- Stubs are archived automatically whenever you print or email from **Build payout** or **Hourly staff** — review copies and approved stubs both, labeled with the status at print time.
- **Emailed stubs** also keep the **exact PDF that was attached** — **pdf** opens it. The **Emailed** column shows when and to which address it went (or **failed**, with the reason on hover).
- **email** resends that PDF — allowed only while it still matches the **approved** build; if the build was reopened or its total changed, email a fresh stub from Build payout / Hourly staff instead.

Needs migration \`9970_staff_hourly_pay.sql\` (and \`9962_paystub_email.sql\` for PDFs + the email log).`,
  },

  "pay.email": {
    title: "Emailing pay stubs",
    body: `Send an **approved** pay stub to the person it belongs to as a **PDF attachment** — from **Build payout** (mentors), **Hourly staff**, or **History** (resend).

### Who it goes to
- **Mentors:** their **Pay-stub email** (Admin → Mentor capacity), else their **CoachAccountable email** (synced from CA).
- **Hourly staff:** the **Pay-stub email** on their Hourly staff profile, else their linked coach's address.
- The dialog shows the address and where it came from **before** anything is sent. Nothing is emailed automatically.

### What they get
- A short email: *"Your <month> pay stub from HJG"*, naming the month only. **Amounts are never in the subject or body** (they'd show on a phone's lock screen) — the numbers are in the attached PDF.
- The PDF is the same statement as the printed stub — summary, mentee/timesheet lines, and for mentors every invoice behind each number.
- Replies go to the reply-to address configured for the app, so questions reach HJG.

### Safety checks (enforced on the server, not just the screen)
- Only **approved** stubs, and only while the stub's total still **matches the approved build**. Reopen or change a build and the old stub can't be sent.
- The server looks up the recipient itself; the browser can't choose an address.
- Your account needs access to the **Pay staff** tab.
- The same stub can't be emailed to the same address twice within **2 minutes** (double-click guard).
- Every attempt — sent or failed — is logged (\`paystub_emails\`), and the exact PDF is archived to History.

### One-time setup
- Apply migration \`9962_paystub_email.sql\` (Supabase SQL Editor).
- In **Resend**: verify the sending domain (DNS records) and create an API key with **Sending access** restricted to that domain.
- In **Vercel** → Environment Variables: \`RESEND_API_KEY\`, \`PAYSTUB_FROM\` (e.g. *HJG Pay <pay@send.yourdomain.org>*, on the verified domain) and \`PAYSTUB_REPLY_TO\` (the inbox replies should reach). Redeploy after adding them.`,
  },

  "pay.reconcile": {
    title: "Mentor payout reconciliation",
    body: `Pick a **mentor** and a **target month** to check any past month's payout and prove it's complete.

### What the tiles mean
- **Payout — <month>**: what the mentor earns *for that month alone* (the Clayton two-month split — this month's invoice slices + last month's rolled-forward slices, at that month's rate).
- **Paid through this month** (running total): everything paid to the mentor from their first month up to and including the target month.
- **Remaining (billed, unpaid)**: the **rollover tail** of invoices *already billed* through the target month that hasn't been paid yet — the elapsed slices of the target month's invoices that pay next month.
- **Total billed through month** = **paid + remaining**. This is the accuracy check: it equals the full value of every 4×/2×/1× invoice billed through that month.

### Example
A mentee starts 4× on the 15th at $425/mo, mentor at 60%. Through June (Mar partial + Apr/May/Jun full): **paid = $892.50**, **remaining = $127.50**, total **$1,020** = 4 invoices × $255. The $127.50 is June's half that pays out in July.

### Notes
- JumpStart/JYF and other non-mentoring revenue is **excluded** (see "How staff pay is computed").
- The graph shows each month's payout (bars) with the **running total** as a line; the selected month's bar is highlighted. Table + CSV give the per-mentee breakdown.`,
  },

  "mentees.screen": {
    title: "Mentee management (source of truth)",
    body: `HJG's **source of truth** for every mentee — one row per person, from the Pre-Waiting List / discovery call through graduating, quitting, being fired, declining, or going to no mentoring.

### Three zones (none ever overwrites another)
- **CA zone** — owner coach, pipeline stage dates, meeting counts, current tier, and a coarse status guess, all **derived from CoachAccountable** and **refreshed on every sync** (and by **Rebuild from CA**).
- **Notion zone** — the human record **imported from your Notion export**: name, the Notion **Status**, the assigned **coach** (Mentor 1 / Mentor, which should agree), email, phone, the discovery (DC) date, and the offering signup. Refreshed each time you **Import Notion CSV**.
- **Hand zone** — your **status** (active / graduated / quit / fired / no mentoring / declined / imn), the exit/grad **stage**, **date corrections** (overrides incl. Pre-Waiting), name/coach/email/phone **overrides**, **notes**, and a **test** flag. A sync and an import **never** touch these.
- The table and detail show the **effective** value: **hand wins, then Notion, then CA**. A mentee nobody has classified shows as **Unclassified** (CA's guess).

### Using it
- The **roster** lists every mentee (status · stage · coach · Notion status · key dates · meetings) with search, sort, a **first-class Status filter**, a Coach filter, a **Conflicts-only** toggle, and CSV. A **⚠** marks rows where the zones disagree or a coarse Notion exit needs classifying. Click a name to open the detail.
- The detail's **Data sources** table shows CoachAccountable · Notion · Effective side-by-side; **→ hand** copies a value into your edit. Below, edit the hand zone and **Save** (writes only your hand zone).
- **Import Notion CSV** loads/refreshes the Notion zone (matched to existing mentees by name; never clobbers CA or your edits). **Rebuild from CA** recomputes the CA zone. **+ Add mentee** creates a hand-only prospect.
- **Funnel & exits** now live on the **Metrics** tab.

Pure logic in \`lib/menteeJourney.ts\` (CA) + \`lib/notionCsv.ts\` (import) + \`lib/menteeView.ts\` (effective view-model + conflicts).`,
  },

  "metrics.funnel": {
    title: "Mentee funnel & exits",
    body: `Where mentees are in HJG's branching funnel and where they leak out: **Pre-Waiting → Discovery → JumpStart → 4x → 2x → 1x → Graduated**. Built off the **effective** mentee data (CA + Notion + your edits); lives on Metrics, sourced from the Mentees source of truth.

### What each column means
- **Entered** — how many reached that stage. Mentoring stages use the stage's effective date; the rare **Pre-Waiting** stage and a Notion-only mentee's stage come from their status. A mentee who **graduates directly from 4x or 2x** is counted only at stages they actually entered.
- **Active here** — mentees currently sitting at that stage (not exited or graduated).
- **Exited** — terminal exits at that stage, shown **declined / quit / fired / no mentoring**, placed at the hand-set exit stage, else the furthest stage reached. Notion lumps *quit/no-mentoring* and *other* together — classify them precisely on the mentee's detail card.
- **→ Next** — conversion to the next stage = entered(next) ÷ entered(this).

### Notes
- Covers **all non-test mentees**; **IMN** (Independent Mentor) mentees are kept on the roster but **excluded** from the funnel and counted separately. Optionally filter by **coach**.

Pure logic in \`lib/menteeFunnel.ts\` + \`lib/menteeView.ts\`.`,
  },

  "metrics.pipelineTiming": {
    title: "Pipeline timing",
    body: `How long mentees take to move through each leg of the pipeline: **Discovery → JumpStart → 4x → 2x → 1x → Graduation**.

### Logic
- For each leg, the **average / median** are over only the mentees where **both endpoints exist**, so a small **n** stays honest. **Test** mentees are excluded. Not tied to the date range.
- **Discovery → JumpStart** runs from the **discovery call** to the **first JumpStart Your Freedom lesson**. CoachAccountable does not report single lesson dispenses, so this is the day the mentee **started the JYF course** (day 1, when the first lesson goes out).
- **JumpStart → 4x** runs from that JYF date to the **earlier** of: their **first 1-on-1 mentoring meeting** on or after it (any engagement; group sessions and future bookings don't count), or the day a **4x engagement was created** for them in CoachAccountable.
- Those two legs count only mentees who **started on or after January 1, 2026** (system start: discovery → JumpStart → JYF → first meeting). A mentee with no JYF course record is not counted in them.
- The later legs (**4x → 2x → 1x → Graduation**) are all-time and use the **effective** stage dates from the Mentees source of truth (your hand corrections win over CA).

### See who is in a leg
- Click a **stage leg** row in the table (▸) to open the **mentees behind the number**: name, mentor, the **two dates** the span was measured between, and the days. JumpStart → 4x also says whether it **ended by** a meeting or by the 4x engagement. Click a column to sort; **Export CSV** downloads the list.

### JYF course dates
- The course start dates come from the sync (\`ca_course_participants\`, migration **9959**). Until that migration is applied and a sync has run, the card says so and uses the **JumpStart stage date** instead (first meeting on the JumpStart engagement, else its start date).
- Filter by **status**, **current tier**, or **owner**. The **Discovery → graduation** total is summarized in the **"Avg time to graduate"** tile rather than charted as its own bar.

### Compare start-date cohorts
- Tick **Compare start-date cohorts** to split the roster into two start-date bands — "started between N and M months ago" — and compare them (default **A = 0–3 mo ago** vs **B = 4–6 mo ago**, editable). A mentee's **start** is their **system start** (discovery → JumpStart → JYF → first meeting), the same basis as days in system.
- Compare mode shows, per cohort: **Mentees**, **Avg days in system**, **Avg time to graduate**, **% graduated**, the **stage-leg durations** (paired bars + Δ), and the **current-tier mix**. **Δ = A − B**; for durations a negative Δ means A is faster. Newer cohorts naturally show fewer days/graduates and smaller n.

Pure logic in \`lib/pipelineLegs.ts\` (legs + members) + \`lib/cohortCompare.ts\` (cohort split).`,
  },

  "journeys.aggregate": {
    title: "Pipeline leg durations",
    body: `Board-level view of how long mentees take to move through the pipeline: **Discovery → JumpStart → 4x → 2x → 1x → Graduation**.

### Logic
- For each leg, the **average / median** are computed only over mentees where **both endpoints exist**, so a small **n** stays honest rather than zero-padded. Negative spans (data anomalies) are dropped.

### Who's counted
- Only mentees in the **Mentees source of truth** (the Notion-mirrored \`mentees\` roster) — i.e. real **JYF / 4x / 2x / 1x** pipeline mentees. CoachAccountable's **other pipelines** (independent IMN mentoring, after-graduation care, mentor training, …) appear in CA but **aren't counted here**. Matched by client id or name; manually-excluded mentees are dropped too.

### Stage-date basis
- Stage dates can be read two ways (toggle on this tab, set org-wide in Company options):
  - **Engagement start** — the CA engagement's start date for that tier.
  - **First meeting** — the first 1-on-1 mentoring meeting under that tier (group sessions excluded), falling back to the engagement start.

### Filters (scope the cohort)
- The filter bar narrows which mentees feed the graph, table, and tiles — they **compose**:
  - **Active within** — mentees whose most recent activity (last meeting, else latest stage date) falls inside the window (e.g. last 12 months).
  - **Status** — Active / Graduated / Exited (quit · fired · no mentoring).
  - **Current tier** — JumpStart / 4x / 2x / 1x / Graduated.
  - **Owner** — the mentee's primary coach.
  - **Overridden graduation date** — only mentees whose graduation date was set manually (an override).
  - **Only hand reviewed** — only mentees whose source-of-truth record has been hand/human reviewed (the flag on the Mentee-record card).
- "Showing N of M" shows how many roster mentees pass the filters; **Clear filters** resets them. Filters are not saved — they reset on reload.

### Compare start-date cohorts
- Tick **Compare start-date cohorts** to split the (filtered) roster into **two start-date bands** and see how each is doing side by side — e.g. mentees who **started 0–3 months ago** (Cohort A) vs **4–6 months ago** (Cohort B).
- Each band is **"started between N and M months ago"** (editable). A mentee's **start** is their **system start** — the first of: discovery call → JumpStart → JYF purchase → first meeting (the same basis as **days in system**).
- The card then shows, per cohort: **Mentees**, **Avg days in system**, **Avg time to graduate**, **% graduated**, the **stage-leg durations** (paired bars + a leg table with a Δ column), and a **current-tier mix** (how far each cohort has progressed). **Δ = A − B**; for durations a negative Δ means Cohort A is **faster**.
- Newer cohorts naturally show **lower days-in-system** and **fewer graduates** (they've had less time) and smaller **n** on the later legs — that's expected, and the per-leg **n** keeps it honest. The other filters still apply to **both** cohorts.

### Column colors & labels
- Each leg's bar (and its table swatch) is colored to match the stage it leads **into** on the mentee rail — the same palette set in **Company options → Journeys → Pipeline stage colors**.
- Each bar is labeled with its **average days**. The overall **Discovery → graduation** time isn't a bar of its own — it's the **"Avg time to graduate"** tile above.

### Owner & alternative exits
- Each mentee's **owner** is their CoachAccountable **primary coach** (\`ca_clients.coach_id\`), shown on the mentee's timeline. The per-meeting **Coach** column still shows whoever ran each meeting. See the **"How clients are matched to coaches"** help.
- A mentee can take an **alternative exit at any stage** — **Quit**, **Fired**, or **No mentoring** — set in the "Edit graduation status" editor. The stage rail then ends in a red exit node *in place of* Graduation, at the point they left.

Pure logic in \`lib/journey.ts\` (stage dates) and \`lib/cohortCompare.ts\` (cohort split + roll-up).`,
  },

  "journeys.menteeRecord": {
    title: "Mentee record (source of truth)",
    body: `HJG's **internal source of truth** for this mentee — one consolidated record per person.

### Where it comes from
- **Seeded once** from the Notion *Mentees Database*, linked to the CoachAccountable client by name (\`client_id\`).
- After the import, **this is the master copy**: edits you make here are saved to the dashboard's own \`mentees\` table and are **never overwritten** by a CoachAccountable re-sync or a re-run of the seed.

### What it holds
- Notion **Status**, **Mentor**, **Discovery-call** / **Projected-start** / **Offering-signup** dates, contact info, and free notes.
- This is separate from the **pipeline status** editor above (which drives the auto/active/graduated logic) — that one feeds the metrics; this record is the management roster.

### Hand-reviewed flag
- **Saving an edit** here marks the record **hand reviewed** automatically (with the date).
- You can also **tick "Hand reviewed"** directly — without changing anything — to acknowledge you've checked the record. Ticking saves immediately (along with any unsaved edits); unticking clears the flag.

### Source
- \`mentees\` table (HJG-owned, staff-RLS, migrations \`9986\` + \`9977\` for the \`hand_reviewed\` / \`hand_reviewed_at\` columns). Prospects not yet in CoachAccountable are seeded too, but only those linked to a CA client appear on this tab.`,
  },

  "metrics.capacity": {
    title: "Mentor capacity utilization",
    body: `How loaded each mentor is: distinct **1-on-1 mentees** they're serving vs. their **configured capacity**.

### Logic
- **Utilization = active 1-on-1 mentees ÷ capacity.** Capacity is set per coach in **Admin → Mentor capacity**.
- **Group sessions don't count.** "In Depth" / "Tracking Together" and any multi-client time slot (same coach, same exact start time, 2+ clients) are treated as group and excluded — so one group session of 10 doesn't look like 10 1-on-1s (the Arthur-Nisly inflation fix).

### Which coach a mentee counts under
- A mentee counts once, under their **owner = CoachAccountable primary coach** (\`ca_clients.coach_id\`) — so a handed-off mentee no longer double-counts across coaches.
- Group-session detection still uses who actually **ran** each meeting; only the final 1-on-1 bucket is grouped by owner.
- **Fallback** (owner not synced yet — needs migration \`9984\` + a re-sync): the coach who ran the meeting (\`ca_appointments.coach_id\`). See the **"How clients are matched to coaches"** help.

### Source
- \`ca_appointments\` categorized as 1-on-1 mentoring, per \`lib/capacity.ts\` (\`oneOnOneMenteesByCoach\`), re-bucketed by \`ca_clients.coach_id\`. Capacity from \`coach_settings\`.`,
  },

  "metrics.resource": {
    title: "Resource engagement",
    body: `Manually-tracked engagement metrics that don't come from CoachAccountable (e.g. resource downloads, event attendance), shown by month.

### How it's entered
- Staff type these in **Admin → Manual metrics** for a given month; the chart and table here read them back.

### Source
- The \`manual_metrics\` table (HJG-owned). The metric set is defined in code (\`MANUAL_METRICS\`).`,
  },

  "discovery.tab": {
    title: "Discovery tab",
    body: `Every discovery (intro) call synced from CoachAccountable, with its outcome.

### Outcome
- Computed **automatically**: a call converts when the prospect buys **JumpStart Your Freedom (Waiting List)** (offering \`42840\`) on or after the call; otherwise it's **pending** for 30 days, then **not converted**. A **manual override** here always wins.
- This is the same logic that feeds the **Discovery → conversion** card on Metrics.

### Source
- \`ca_appointments\` (discovery) + \`ca_offering_submissions\` (offering \`42840\`) + your \`discovery_outcomes\` overrides. Resolver in \`lib/conversion.ts\`.`,
  },

  "raw.data": {
    title: "Raw data",
    body: `A direct browser of the underlying database — the mirrored CoachAccountable tables (\`ca_*\`) and the HJG-owned tables (outcomes, settings, manual metrics, payout builds, exclusions).

### Notes
- These are **read-only snapshots** of what's in Supabase right now (the mirror is refreshed by **Admin → Sync now**).
- Export any single table to **CSV**, or every table to one **.xlsx** workbook (one sheet per table).`,
  },

  "company.options": {
    title: "Company options",
    body: `Self-serve, **organization-wide** dashboard settings — change them here instead of editing code. A change applies for everyone.

### How it works
- Each option is a dropdown declared in a registry (\`src/companyOptions.ts\`) and saved to the \`app_settings\` table.
- First option: **Journeys → stage-date basis** (engagement start vs. first 1-on-1 meeting), also togglable inline on the Journeys tab.`,
  },

  "options.payGroups": {
    title: "Payment groups",
    body: `Control **which CoachAccountable engagement templates count toward which group of staff** when payouts are calculated — no code change needed.

### The grid
- **Rows** are the engagement templates synced from CoachAccountable (e.g. \`MN Subscription | (4x Month) Zoom Meetings\`). **Columns** are staff groups (starts with **Mentors**).
- **Check a box** to include that template's revenue in that group's payout — so JumpStart Your Freedom / Supervised Progress, After-Graduation care, Fortify/Gain Momentum groups, and Mentor Training simply stay **unchecked** and never count.
- A second grid assigns **coaches to groups** (the roster you're building toward group-specific pay schemes).

### How it drives payouts — INVOICE truth, not engagement records
- Once templates are checked, the engine decides eligibility **per invoice line item**: a line counts **iff its text starts with a checked template's name** (CA bills line items as the template name plus the coach and price). The pay basis is the sum of a mentee's eligible lines — **engagement records no longer gate anything**. This matters because CA engagement flags can lie: a "canceled" engagement can keep billing real monthly subscriptions (which the old gate silently dropped), and a live engagement can sweep in JYF/training invoices (which the old gate wrongly paid).
- **Credits** (negative lines) on an eligible invoice are auto-included as basis *reductions*; **unmatched charges** are auto-excluded. Both carry a **review** flag in the payout drill-down (905) where you can flip any line by hand — do that for the first rounds until the tags are trusted.
- **Attribution** goes to the mentee's **owner** (CA primary coach), falling back to engagement coverage only when no owner is known.
- **Until you check any templates for a group**, the engine falls back to the legacy 4×/2×/1× engagement auto-detection, so nothing changes until you configure it. Once you check templates, the grid is the source of truth.

### Keeping the list fresh
- **Refresh templates** pulls the latest templates from CoachAccountable on demand (they also refresh on Admin → Sync). Needs migration \`9972_pay_engagement_groups.sql\` applied. Until the first refresh, the grid lists the distinct engagement names already synced as a stand-in.`,
  },

  "metrics.freedom": {
    title: "Meetings to Freedom!",
    body: `How many **1-on-1 meetings with a mentor** each mentee has had, split by how it ended: **graduated** (got freedom) or **quit**.

### Counting
- Every **1-on-1** mentoring meeting the mentee has had counts. There is no date window: JumpStart dates and graduation dates play no part, so nobody is left out for a missing date.
- **Group** sessions (In Depth / Tracking Together) don't count. Meetings booked for a future day don't count until they happen.
- A mentee with no 1-on-1 meeting is not measured (the card says how many). Test mentees and IMN mentees are left out.
- **All-time** — this card is *not* affected by the date range at the top of the page.

### Outcomes
- **Graduated** — got freedom.
- **Quit** — quit, fired, no mentoring or declined.
- **Still active** — still being mentored; the count is "so far".
- **No status** — nobody has said how it ended and CoachAccountable shows them as no longer active.

The status comes from the Mentees tab: the hand-set status wins, else the Notion import, else CoachAccountable's guess. Only a hand-set status is **confirmed**.

### Review mentees
**Review mentees** lists everyone measured with their meeting count and status. Click **Graduated**, **Quit** or **Active** to confirm the status shown or change it. It saves at once for everyone, as the mentee's status on the Mentees tab, so the funnel and pipeline cards follow it after a reload. To record fired / no mentoring / declined exactly, use the Mentees tab.

### Graph and table
- The graph shows how many mentees fall in each meeting-count range, per outcome.
- The table lists every measured mentee; Export CSV downloads it. Click **Mentees (N)** above the table to hide or show it (the choice is remembered). When open, the table scrolls inside its own box with the header row pinned.

### Source
- \`mentees\` (status) + \`ca_appointments\` (1-on-1 mentoring). Pure math in \`lib/freedom.ts\`.`,
  },
  "metrics.jyfVsMentoring": {
    title: "JYF vs Active Mentoring",
    body: `A current-state snapshot of **where people are in the pipeline right now**: how many are in the supervised start (**JumpStart Your Freedom**) versus ongoing **1-on-1 mentoring** (4x / 2x / 1x).

### What's counted
- **In JumpStart (JYF)** — distinct people with an **open** JumpStart engagement.
- **In Active Mentoring** — distinct people with an **open** 4x, 2x, or 1x engagement (the union — each person counted once).
- An engagement is **open** when it is **neither complete nor canceled**. Completed JumpStarts and graduated/ended mentees drop out automatically.

### Chart
- The bars are **JumpStart (JYF)** then the three Active-Mentoring tiers as their own columns — **4x · 2x · 1x**. The shaded **master block behind the trio** is the **distinct** Active-Mentoring total; because a person in two tiers is counted in each tier but only once in the total, the three columns can add up to more than the master block.

### Compare: today vs an earlier day
- The **Compare** control on the card has three presets — **Today vs a month ago**, **Today vs a quarter ago**, **Today vs a year ago**. Pick one and the card shows **what it would have read on that earlier day** next to today: grey bars for the earlier day, colored bars for today, a **was … · Δ** line under each tile, and a table with **Today / As of / Δ / Δ%** columns (Δ is today minus then; Δ% is relative to then).
- "A month ago" means the **same day of the month** one calendar month back (a quarter = 3 months, a year = 12), clamped to the month's length — on Mar 31 "a month ago" is Feb 28.
- **How the earlier day is rebuilt.** The dashboard keeps no history of this card, so the earlier value is **reconstructed** from dates on each engagement in the CoachAccountable mirror: an engagement was open on day D when it was **created in CA on or before D** (\`dateAdded\`) and **not yet completed or canceled by D** (\`dateClosed\`). A completed engagement with no close date falls back to its end date; a closed engagement with **no usable close date at all is left out** of the earlier snapshot, and the card says how many.
- **Where it can differ from what you actually saw that day:** engagements deleted in CA never leave the mirror (they are missing from neither side); exclusions (test/placeholder mentees) and tier names are applied as they stand today; an engagement that was closed and later re-opened reads as open for the whole interval; and CA can back-date a completion to the engagement's end date, in which case the reconstruction reflects the back-dated day rather than the day the button was pressed.

### Notes
- Counts **people, not engagements** — someone with two open engagements is counted once per side. The **4x / 2x / 1x** tiles break down the mentoring side; in the rare case a person has open engagements in two tiers they show under both, so the tiles can total slightly more than "In Active Mentoring".
- Test/placeholder mentees you've excluded (and group/placeholder clients) are left out.
- **All-time snapshot** — *not* affected by the date range at the top of the page.

### See who is in each cohort
- In the table, every cohort row has a **▸** — click the row name to open the **list of people** in it (name, open engagement(s), engagement start). Click again to close. The list's length always equals the row's number.
- **Active Mentoring** and **Total in pipeline** list each person **once**, with a **Cohort(s)** column showing every tier they're in.
- With **Compare** on, people who **weren't in that cohort on the earlier day** get a green **new** tag, and a **Left since …** line names the people who were in it then but aren't now.

### ⚙ Settings — which engagement names count as what
- Each person's cohort comes from the **name of their open engagement**: JumpStart / 0x / JYF wording → **JYF**; 4x / 2x / 1x wording → that tier; anything else (groups, mentor training, after-graduation care…) → **not counted**. That reading is **Auto**.
- When a name reads wrong — e.g. an **IMN Subscription** that is counted with JYF because of its wording — open **⚙ Settings** in the corner of the card. Every engagement name in the mirror is listed, grouped by the cohort it currently counts toward, with how many people have it **open** today and how many **ever** had it. Set a name's **Counts as** to a cohort to move it, or to **Not counted** to take it off the card entirely; pick **Auto** to go back to the wording.
- Changes apply **at once** to the tiles, chart, table, drill-downs and the CSV — and to the earlier-day **Compare** snapshots, which use the same settings. They are saved **org-wide** (everyone sees the same card). The button shows a badge with the number of names overridden, and the card says so above the Compare control.
- Names match case-insensitively with whitespace collapsed; a template **renamed** in CA shows up as a new row on Auto (the old setting stays listed with 0 people so it can be cleared). **Reset all** puts every name back on Auto.
- Saving needs migration \`9960_jyf_cohort_overrides.sql\` applied once; until then the dialog says so and the change holds only until the page reloads.

### Export CSV — the people behind the numbers
- **Export CSV** downloads **who** is in each cohort, one row per cohort and person: **Cohort** (JumpStart (JYF) / Active Mentoring — 4x / 2x / 1x), **Client**, **Client ID**, the person's **open engagement(s)** in that cohort, the earliest **engagement start** and the earliest **added-to-CA** date. Filter the Cohort column and the row counts match the tiles exactly (the JYF rows = "In JumpStart", the 4x rows = the 4x tile, and so on); a person in two tiers appears once per tier, as on the card.
- With **Compare** on, the file gains a leading **Snapshot** column and lists today's roster followed by the roster **as of** the earlier day, so a Δ can be traced to named people.

### Source
- \`ca_engagements\` (name → tier via \`engagementTier\`, overridden per name by the ⚙ settings in \`app_settings.jyf_cohort_overrides\`, plus \`is_complete\` / \`is_canceled\`; the compare tool also reads \`date_added\`, \`date_closed\`, \`start_date\`, \`end_date\`). Names from \`ca_clients\`. Pure math in \`lib/cohort.ts\` (\`resolveJyfCohort\`, \`computeJyfVsMentoring\`, \`computeJyfVsMentoringAsOf\`, \`jyfVsMentoringRoster\`, \`jyfEngagementNames\`) and \`lib/compare.ts\` (\`ASOF_PRESETS\`, \`asOfDate\`).`,
  },

  "margins.tab": {
    title: "Margins",
    body: `Several ways to look at HJG's **margins**, each in its own collapsible card on this tab. The tab was rebuilt from scratch on 2026-09-17; the earlier staff-hours-vs-delivered-hours view is gone.

### Assumptions (top of the tab)
- **Mentor share** — the mentor's cut of what a mentee pays (default **60%**; HJG keeps the rest, **40%**).
- **Monthly price per bracket** — what a mentee on each tier pays per month (defaults **4x $425 · 2x $265 · 1x $145**). Together these give the **expected HJG margin per meeting**: price × HJG share ÷ meetings per month → **$42.50 / $53.00 / $58.00**.
- Both are typed here and used by every lens below. They are **not saved** — a reload restores the defaults.

### Lenses
- **Margins on Mentoring** (§602) — pick one mentee and see what HJG keeps **per meeting** on their ongoing 4x / 2x / 1x mentoring, with the invoice and meeting counts that make the number trustworthy.
- **Margins by tier** (§606) — every **active** mentee, run through the same math and grouped by the bracket they are in (4x / 2x / 1x), with expected vs actual margin per meeting and a per-mentee breakdown.
- **Mentor pay cost by month** (§608) — HJG's share of mentoring revenue each month, minus what mentors are paid on top of it (**piece work + hourly** from approved Build-payout reviews), with the margin per meeting before and after.
- Open each card's own **?** for its method.`,
  },

  "margins.mentoring": {
    title: "Margins on Mentoring — per mentee",
    body: `**What HJG keeps per meeting** on one mentee's ongoing mentoring — and whether that number can be trusted yet.

### Who is in the list
- The picker offers **active mentees only**: everyone with an **open** (not completed, not canceled) 4x / 2x / 1x engagement in CoachAccountable, placeholder clients and test rows dropped. Someone who has graduated or quit is not listed.

### The split
- The mentee pays a monthly invoice for their tier (e.g. **$425 for 4x**). **HJG keeps a share of what is collected** (default **40%**); the mentor gets the rest (**60%**). The **Mentor share** box on the Margins screen card (top of the tab) changes the split for every lens (it is not saved).
- Only **ongoing-mentoring** money counts: invoices whose line item (or, failing that, the engagement covering the invoice's service date) resolves to **4x / 2x / 1x**. JumpStart / JYF, mentor-training and group invoices are listed but **excluded** and counted as "Non-mentoring".

### The two margin figures
- **Per meeting delivered** (cash basis) = HJG's collected share ÷ meetings that have **occurred**. This is the naive number, and it is **inflated the moment a mentee pays ahead**: 4 paid months on a 4x = 16 meetings owed, but if only 12 have happened, $680 ÷ 12 reads $56.67 when the real steady-state margin is $42.50.
- **Per meeting paid for** (entitlement basis) = HJG's collected share ÷ **meetings paid for**, where meetings paid for = Σ (tier cadence × paid fraction) over the mentoring invoices — a fully paid 4x invoice buys 4 meetings, a 2x buys 2, a 1x buys 1; a half-paid 4x buys 2. This is the number to trust while meetings are prepaid.
- **Prepaid, not yet delivered** = paid for − occurred (the skew). **HJG share deferred** is the dollar value of that gap: collected, not yet earned. **HJG share earned** is the rest. When occurred ≥ paid for, both figures agree and the card says so.

### The counts
- **Invoices**: issued (mentoring invoices in the mirror) · paid in full · partially paid · unpaid (with how many are past due) · **scheduled (future)** = the monthly invoices CoachAccountable will still issue on the mentee's **open** mentoring engagements, from each engagement's **next invoice date** through its end date. An engagement with **no end date** is an open-ended monthly subscription — there is no finite count, so the tile shows **∞** and the next invoice date.
- **Meetings**: occurred (start at or before now) · upcoming (later than now) · paid for · prepaid · **credited by CA** = occurred meetings CoachAccountable has counted against an engagement (\`countsInEngagement = 1\`), a second opinion on "did this session really happen".
- Meetings count when their engagement is 4x / 2x / 1x **or unknown** (older rows with no engagement id are kept); meetings under a JumpStart / training / group engagement are excluded and counted as "Non-mentoring".

### By month (graph + table)
- Invoices land in their **service month** (CA's invoice date, \`date_of\`), meetings in the month they happen. Three small charts share the table: HJG share collected, meetings occurred vs upcoming, and margin per meeting delivered — a month with money and no meetings yet is the prepaid skew, visible.

### Source
- \`ca_invoices\` (\`amount\`, \`amount_paid\`, \`date_of\`, \`date_due\`, \`line_items\`, \`payments\`) · \`ca_appointments\` (mentoring/group, status A, \`start_raw\`, \`counts_in_engagement\`) · \`ca_engagements\` (name → tier via \`engagementTier\`, \`is_complete\` / \`is_canceled\`, \`end_date\`, \`next_invoice_date\`).
- **Scheduled invoices need migration \`9963_ca_engagements_next_invoice.sql\` and a re-sync** — CA's \`Engagement.getAll\` returns \`nextInvoiceDate\`, which the sync now mirrors. Until then the tile reads "?".
- Pure math in \`lib/margins.ts\` (\`computeMenteeMargin\`, verified in \`scripts/verify-metrics.ts\` §17).`,
  },

  "margins.tiers": {
    title: "Margins by tier — all active mentees",
    body: `**The average HJG margin per meeting for each mentoring bracket** — every active mentee, run through exactly the per-mentee math of *Margins on Mentoring*, then grouped by the bracket they are in.

### Who is in it
- **Active** = has an **open** (not completed, not canceled) **4x / 2x / 1x** engagement in CoachAccountable right now. Test mentees and placeholder/group clients are dropped (the card says how many).
- A mentee belongs to the bracket of their open engagement. Only that tier's invoices and meetings count toward that bracket — someone who moved 4x → 2x contributes their 2x months to the 2x bracket, and their old 4x months are not counted anywhere (they are no longer active in 4x). The rare person with two open tiers appears in both brackets (with each tier's own numbers) and once in **Active mentees**.
- A meeting with no known engagement goes to the mentee's single open tier; when they have two open tiers it is left **unassigned** and counted.

### Expected vs actual
- **Expected margin per meeting** = monthly price × HJG share ÷ meetings per month, from the assumptions at the top of the tab: **4x $425 → $42.50 · 2x $265 → $53.00 · 1x $145 → $58.00** at 40%. The **All** row blends these by the roster mix (Σ mentees × price × share ÷ Σ mentees × cadence).
- **Actual, per meeting paid for** (entitlement basis) = the bracket's HJG share of collected revenue ÷ the meetings its paid invoices bought — the pooled figure, the one to compare with expected. **vs expected** is the difference.
- **Actual, per meeting delivered** (cash basis) = HJG share ÷ meetings that have occurred — inflated wherever mentees have paid ahead (see **Prepaid**).
- **Avg of mentees** = the plain average of the members' own per-meeting figures (equal weight per person), beside the pooled figure (weight by meetings). They differ when the roster is uneven.
- **Avg billed / invoice** checks the price assumption against what was actually invoiced (discounts, partial months).

### Reading it
- Three small charts share the table: expected vs actual (paid-for basis) margin per meeting by tier, meetings occurred vs upcoming by tier, and HJG share collected by tier.
- The **per-mentee breakdown** (§607) lists every member with their own counts and both margin figures, sortable and exportable — the "individually" view behind the group number.

### Source
- Same tables as *Margins on Mentoring* (\`ca_invoices\`, \`ca_appointments\`, \`ca_engagements\`), plus \`mentees\` (names, owner, \`is_test\`) and \`ca_clients.is_excluded\`. Pure math in \`lib/margins.ts\` (\`computeTierMargins\`, verified in \`scripts/verify-metrics.ts\` §29).`,
  },
  "margins.mentorCost": {
    title: "Mentor pay cost by month — piece work + hourly",
    body: `**What mentors are paid ON TOP of their revenue share, taken off HJG's share of mentoring revenue, month by month.** Piece work (e.g. $25 per new mentee) and hourly work (hours × rate) are costs the revenue-share math on the other two cards doesn't see. This card counts them.

### The numbers
- **HJG share** = mentoring revenue **collected** that month × HJG's share (the **Mentor share %** assumption at the top of the tab). Revenue sits in each invoice's **service month**. It covers **every mentoring client**, including mentees who have since graduated or left, so past months keep their revenue.
- **Piece work** and **Hourly** = the actual amounts on **approved** Build-payout reviews (§204) for that service month. **Draft** builds are listed but **not counted** until they're approved, so an unfinished review can't move the number.
- **HJG net** = HJG share − piece work − hourly.
- **$ / meeting before** = HJG share ÷ mentoring meetings delivered that month, the §602 cash-basis figure summed over every mentee. **After** takes the piece work and hourly off first.
- The **current month** is marked *in progress*: its revenue, meetings and reviews are still coming in.

### Reading it
- Three small charts share one month axis: HJG share vs HJG net; what was paid to mentors on top of the revenue share (hourly + piece work, stacked); and margin per meeting before vs after.
- The table has the exact numbers, a **Total** row that adds up the columns, and **Export CSV**.
- **Per mentor** (§609) shows who the extras went to: piece work, hours, hourly pay, and each mentor's share of the total.
- Pick **6 / 12 / 24 months** or **All** at the top of the card. Months with nothing in them show as zeros rather than being skipped.

### Caveats
- The HJG share uses the **assumed** split, not each mentor's actual tenure-ramp split or a build's Split % override. The extras are **actual** amounts.
- Hourly work needs migration \`9961_payout_build_hours.sql\`. The card warns you until it's applied.

### Source
- \`ca_invoices\`, \`ca_appointments\` and \`ca_engagements\` (the same rules as *Margins on Mentoring*), plus \`payout_builds\` (\`piece_items\`, \`hour_items\`, \`hourly_rate\`, \`status\`). The math is \`computeMentorPayCost\` in \`lib/margins.ts\`, verified in \`scripts/verify-metrics.ts\` §33.`,
  },
  "general.coachAttribution": {
    title: "How clients are matched to coaches",
    body: `**The mentee's OWNER is CoachAccountable's primary coach** — the coach set on the client in CA (the "managed by" pairing you change by re-pairing a client). That owner drives **everything**: the Journeys owner, **Mentor-capacity** grouping, and **Pay-staff** payout attribution.

### Where the owner comes from
- CA's \`Client.getAll\` returns a \`CoachID\` per client = their primary coach. The sync mirrors it onto \`ca_clients.coach_id\`.
- **You must apply migration \`9984\` and run a re-sync (Admin → Sync now)** for the owner to be populated. Until then it's blank and the dashboard falls back to the old activity-derived coach (below), so nothing breaks while you wait.
- **To change a mentee's owner: re-pair them to the new coach in CoachAccountable, then re-sync.** No need to re-cut engagements just to move ownership.

### Fallback when the primary coach isn't known yet
When a mentee has no synced primary coach, each surface falls back to how it worked before:
- **Pay staff / Journeys stages** → the coach on the covering **mentoring engagement** (\`ca_engagements.coach_id\`): for an invoice's \`date_of\`, the most-recently-started 4×/2×/1× engagement spanning that date, else a mentoring engagement covering that service month. Revenue with **no covering mentoring engagement** (JumpStart/JYF, non-mentoring, or a missing engagement) is **excluded from pay** and shows in the "Excluded from pay" total — never silently dropped.
- **Mentor capacity / per-meeting Coach column** → the coach who **ran each meeting** (\`ca_appointments.coach_id\`).
- The Journeys owner line says "(from latest meeting — primary coach not synced)" when it's using this fallback.

### Why this was the fix for "Caleb's mentees still show Arthur"
A mentee like Jonathan Heinzman kept showing Arthur because his ongoing engagement was still recorded under Arthur in CA — and the old logic read the engagement, not the pairing. Now that **owner = primary coach**, re-pairing him to Caleb in CA (then re-syncing) moves him to Caleb everywhere, without touching the engagement.

### A separate thing: the Notion "Mentor" field
The **Mentee record** card (Journeys) shows a **Mentor** column from the Notion roster. That's a **manual roster value** and is **not** the owner — it doesn't drive Pay, capacity, or the pipeline.`,
  },
  "admin.users": {
    title: "User permissions",
    body: `Who can see which tabs — the **bones** of per-user access (and, later, mentor logins).

### How matching works
- People are matched to a row by their **sign-in email** (the Supabase auth email).
- **No row = full access.** While this system is bones, someone without a row keeps seeing every tab — so applying the migration can never lock anyone out.
- **Admins always see everything**, whatever their tab list says.

### Setting someone up
- **Add user** with their sign-in email and a role (**admin / staff / mentor**).
- Tick the **tabs** they should see. A row starts on the **role default** (admin/staff: all tabs; mentor: none yet); the first tab you toggle materializes an explicit list. *Reset to role default* drops back.
- **Active** off = no tabs (except admins). **Mentor link** ties a login to a \`ca_coaches\` record — groundwork for mentors using the app on their own data.

### Source
- \`app_users\` (migration \`9968_app_users.sql\`); resolution rules in \`lib/permissions.ts\`.`,
  },

  "updateMentee.transition": {
    title: "Update Mentee — Transition form",
    body: `Forms that change a mentee's state. The first one, **Transition Mentee**, moves a mentee from their current state to a new one.

### From (current state)
- **Load a mentee** (search + pick) to pull their name, CA details, **our status** (the hand/Notion/CA-resolved lifecycle), and their **current CA engagement** (name, coach, start/end).

### To (the transition)
- Pick the target from the **Transition to…** dropdown. The choices are org-editable under **Company options → Update Mentee → "Transition to… options"** (one per line; seeded with Jumpstart Your Freedom, 4x/2x/1x Mentoring, Graduated, Quit, Fired — migration \`9967\`).
- **Apply is not wired yet** — recording the transition (and eventually pushing it anywhere) is the next build phase. Today the form is the wiring: load → review from-state → choose to-state.

### Source
- \`mentees\` (three-zone row, resolved by \`lib/menteeView.ts\`) + \`ca_engagements\` for the current engagement + \`app_settings.mentee_transition_options\` for the dropdown.`,
  },

  "timeclock.screen": {
    title: "Time clock",
    body: `Clock in and out, track your time, and submit it for payroll. Mentors and staff both use this; the data it collects will also fuel org metrics (hours worked vs delivered, program cost, etc.).

### Using it
- **Clock in** starts an entry; **Clock out** completes it. The running entry shows live elapsed time (and survives closing the tab — it's in the database, not the browser).
- Add a **note** to any entry about what you worked on (editable until submitted).
- **Submit for payroll** marks every completed entry as submitted and **locks** them; the payroll person sees exactly what was submitted. Unsubmitted entries can be deleted.
- **All staff — hours this month** shows everyone's totals (and who's currently on the clock).

### Source
- \`time_entries\` (migration \`9966_time_entries.sql\`), matched to people by sign-in email.`,
  },

  "finevent.screen": {
    title: "Report financial event",
    body: `Log a transaction so the org has a record: **when it happened, the vendor, what it was, the payment method**, and an optional **receipt** (image or PDF).

### What happens on submit
- The event saves to \`financial_events\` and the receipt uploads to the private **receipts** storage bucket (view it later via the *view* link — a short-lived signed URL).
- A **notification** is created for org support staff — it lands under the **bell icon** in the top bar (with an unread badge) for everyone signed in; clicking it jumps to this tab. *Mark all read* clears the badge.

### Source
- \`financial_events\` + \`app_notifications\` + the \`receipts\` bucket (all in migration \`9965_financial_events.sql\`).`,
  },
};

export function getHelpArticle(id: string): HelpArticle | undefined {
  return HELP_ARTICLES[id];
}
