# Session 028 — 2026-12-09

## What shipped
- No app change, so no version bump. Only this session log and a short HANDOFF note.

## What was asked
A read-only look at the "New Mentee Signup" tasks in Notion (Tasks Database,
template "1. Mentee (MN) Onboard"), to say whether they could be automated.
The user said: no changes to Notion, and no changes to CoachAccountable
settings or accounts. Nothing was written to either.

## Findings (checked against docs/coachaccountable-api.md)
- Stage 1 (contact, OpenPhone, MailerLite, MN page) is already automated.
  The template's own callout says so.
- Most Stage 2/3 steps map to documented CA API calls: Offering.getSubmissions,
  Appointment.getAll, Session.getAll, Client.get + Client.setProfileExtra,
  Pairing.set (C or P), Client.deactivate. The Notion side is property updates
  plus page templates.
- **Blocker:** removing the $35 "Mentee Initial Setup" from an engagement's
  Invoicing Plan has no API call. Engagement.update only takes
  managingCoachID, name, startDate, endDate and allocation. Invoice.update
  edits one invoice, not the recurring plan.
- No API call was found for "switch all administered documents" to a new
  primary coach.
- The Notion buttons on the task and MN pages read as unknown blocks through
  the connector, so what they do is not visible.
- Not verified this session (those hosts are not on this session's network):
  CA webhook event list, Notion API button support, OpenPhone SMS API.
- Automating this would mean writing to CA, which goes against the repo's
  read-only stance (CLAUDE.md; SPEC §18 Phase 1).

## Open questions / next step
- The user decides whether to pursue this. If yes: plan first. That means
  confirming the CA webhook events, whether the Prayer Partnering decision is
  a structured Session Notes field, what each Notion button does, and whether
  the $35 can be kept off the recurring plan at the Offering level.
