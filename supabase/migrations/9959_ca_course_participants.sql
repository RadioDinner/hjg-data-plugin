-- JumpStart Your Freedom course start dates (2026-12-02, session 024).
--
-- Metrics card 011 "Pipeline timing" measures
--   Discovery -> JumpStart   discovery call -> first JYF lesson
--   JumpStart -> 4x          first JYF lesson -> first 1-on-1 meeting or the
--                            creation of a 4x engagement
-- CoachAccountable does not expose single lesson dispenses. The day a client
-- STARTS the JumpStart Your Freedom Course (Course.getAllClientParticipants /
-- Course.getAllGroupParticipants `startDate`, day 1 of their timeline, when the
-- first lesson goes out) is that date. This table mirrors it.
--
-- Read-only mirror: written only by the sync (service role); read by all
-- authenticated. One row per client per course run; a group run fans out to one
-- row per included member. Only courses whose name reads as JYF are mirrored.
--
-- Apply via the Supabase SQL Editor; re-runnable. Then run a sync to fill it.
-- Until then card 011 falls back to the JumpStart stage date and says so.

create table if not exists ca_course_participants (
  id             text primary key,   -- "c:<participant ID>" | "g:<group participant ID>:<client ID>"
  participant_id bigint not null,    -- CA CourseParticipantID (client or group run)
  kind           text not null,      -- 'client' | 'group'
  course_id      bigint not null,    -- CA Course.ID
  course_name    text,
  client_id      bigint,             -- CA Client.ID
  client_name    text,
  group_name     text,               -- group runs only
  start_raw      text,               -- startDate exactly as CA returned it
  start_date     date,               -- day 1 of the course timeline
  day_of         int,                -- the day of the course they are on
  is_paused      boolean,
  is_complete    boolean,
  date_completed date,
  synced_at      timestamptz not null default now()
);
create index if not exists idx_ca_course_participants_client on ca_course_participants (client_id);

alter table ca_course_participants enable row level security;
drop policy if exists ca_course_participants_read on ca_course_participants;
create policy ca_course_participants_read on ca_course_participants for select to authenticated using (true);
