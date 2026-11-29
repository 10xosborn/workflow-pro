-- The daily cleanup (PLAN.md section 6, housekeeping_purge; the P1 review, 18 Nov 2026): rate-limit
-- windows older than a day, read notices after 90 days and unread ones after 180, and job runs after
-- 90 days, with the cleanup's own run recorded.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

-- The test owns the tables the cleanup counts, as 08 and 09 own their notices: rows a local stack
-- already holds (cron's own job runs, sign-in rate limits, crew records) go for this transaction,
-- and the rollback at the end brings them back.
delete from public.job_runs;
delete from public.rate_limits;
delete from public.contract_events;
delete from public.contracts;
delete from public.crew_invites;

insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000b6', '233200900061', now());
set local app.now = '2026-11-18 03:30:00+00';

-- Each pair: one past its time, which goes, and one inside it, which stays.
insert into public.rate_limits (bucket, key_hash, window_start, count) values
  ('sms_code', repeat('a', 64), '2026-11-17 02:00:00+00', 1),
  ('sms_code', repeat('b', 64), '2026-11-18 03:00:00+00', 1);
insert into public.notifications (recipient_id, type, dedupe_key, created_at, read_at) values
  ('00000000-0000-4000-8000-0000000000b6', 'work.submitted', 'purge:read-old', '2026-08-01 09:00:00+00', '2026-08-02 09:00:00+00'),
  ('00000000-0000-4000-8000-0000000000b6', 'work.submitted', 'purge:read-new', '2026-09-01 09:00:00+00', '2026-09-02 09:00:00+00'),
  ('00000000-0000-4000-8000-0000000000b6', 'work.submitted', 'purge:unread-old', '2026-05-01 09:00:00+00', null),
  ('00000000-0000-4000-8000-0000000000b6', 'work.submitted', 'purge:unread-new', '2026-06-01 09:00:00+00', null);
insert into public.job_runs (job, started_at, finished_at, ok) values
  ('notify_dispatch', '2026-08-01 09:00:00+00', '2026-08-01 09:00:01+00', true),
  ('notify_dispatch', '2026-09-01 09:00:00+00', '2026-09-01 09:00:01+00', true);

do $$ begin perform private.housekeeping_purge(); end $$;

select is(array(select key_hash from public.rate_limits order by 1), array[repeat('b', 64)], 'rate-limit windows older than a day go');
select is(
  array(select dedupe_key from public.notifications where recipient_id = '00000000-0000-4000-8000-0000000000b6' order by 1),
  array['purge:read-new', 'purge:unread-new'],
  'read notices go after 90 days, and unread ones after 180'
);
select is(
  -- Only the two runs this test made: the cron job keeps recording real ones while the test runs.
  array(select job || ' ' || finished_at::date from public.job_runs where job = 'notify_dispatch' and started_at < '2026-10-01' order by 1),
  array['notify_dispatch 2026-09-01'],
  'job runs go after 90 days'
);
select is(
  (select counts from public.job_runs where job = 'housekeeping_purge'),
  '{"job_runs": 1, "rate_limits": 1, "notifications_read": 1, "notifications_unread": 1, "crew_invites_expired": 0, "crew_invites_cleared": 0, "command_log": 0, "storage_deletions": 0}'::jsonb,
  'and the cleanup records its own run, with what it removed'
);
select ok(exists (select from cron.job where jobname = 'housekeeping_purge' and schedule = '30 3 * * *'), 'it runs daily at 03:30, Ghana time');

select * from finish();
rollback;
