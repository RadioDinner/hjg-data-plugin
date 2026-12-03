-- 9958_report_emails.sql — emailing the Metrics "Discovery calls → conversion"
-- report: by the Email graph button (api/send-report) and by the email
-- auto-reply (api/report-inbound). Re-runnable.
--
--  1) app_settings key `report_recipients` — the saved recipient list (a JSON
--     string: array of addresses), edited in Company options → Reports. Staff can
--     UPDATE app_settings (RLS) but cannot INSERT, so the key is seeded here.
--  2) report_emails — one row per send and per inbound request (replied to or
--     ignored, with the reason). Written by the server only; staff read it.

insert into app_settings (key, value) values
  ('report_recipients', to_jsonb('[]'::text))
on conflict (key) do nothing;

create table if not exists report_emails (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  source           text not null,                 -- 'button' | 'inbound'
  report           text not null default 'discovery',
  status           text not null,                 -- 'sent' | 'failed' | 'ignored' | 'received'
  to_emails        text[] not null default '{}',
  requested_by     text,                          -- who clicked / who emailed
  subject          text,                          -- inbound: the request's subject line
  range_from       date,
  range_to         date,
  reason           text,                          -- why it failed or was ignored
  provider_id      text,                          -- Resend's id for the sent email
  inbound_email_id text unique                    -- Resend's id for the received email
);

create index if not exists report_emails_created_idx on report_emails (created_at desc);

alter table report_emails enable row level security;

drop policy if exists report_emails_read on report_emails;
create policy report_emails_read on report_emails for select to authenticated using (true);
