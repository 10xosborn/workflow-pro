-- What stops a notice going out again and again (the P1 review, 18 Nov 2026; PLAN.md section 6): a
-- claim that lapses returns its notice to the queue only until its third attempt, after which its
-- channels still sending fail for good; and a report with no outcome gives a notice back untried,
-- with its attempt returned, as notify-dispatch does for notices it had no time to start.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

-- The test owns the notices it counts: notices from using the app locally, or for the local admin
-- `npm run admin:local` makes, would otherwise join them. The rollback restores them.
delete from public.notifications;
delete from public.admin_users;

-- A crew member (b5), sent a critical notice by push and SMS.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000b5', '233200900051', now());
set local app.now = '2026-11-18 12:00:00+00';
do $$ begin perform private.notify('00000000-0000-4000-8000-0000000000b5', 'payment.sent', 'limits:1', '{}', true, true); end $$;

-- A run claims it and dies before reporting, three times over.
select is((select count(*) from public.claim_notifications('00000000-0000-4000-8000-0000000000d1', 50)), 1::bigint, 'the dispatcher claims the notice');
set local app.now = '2026-11-18 12:03:00+00';
select is(
  (select attempts from public.claim_notifications('00000000-0000-4000-8000-0000000000d2', 50)),
  2,
  'a claim that lapses returns the notice to the queue, for a second attempt'
);
set local app.now = '2026-11-18 12:06:00+00';
select is((select attempts from public.claim_notifications('00000000-0000-4000-8000-0000000000d3', 50)), 3, 'and a third');
set local app.now = '2026-11-18 12:09:00+00';
select is(
  (select count(*) from public.claim_notifications('00000000-0000-4000-8000-0000000000d4', 50)),
  0::bigint,
  'once the third claim lapses, nobody claims the notice again'
);
select is(
  (select push_status::text || ' ' || sms_status::text || ' ' || coalesce(last_error, '-') || ' ' || coalesce(claim_id::text, 'free')
   from public.notifications where dedupe_key = 'limits:1'),
  'failed failed claim_lapsed free',
  'its channels still sending fail for good, so nothing goes out a fourth time'
);
select is(
  (select count(*) from public.ops_issues
   where code = 'critical_sms_failed' and ref = (select id::text from public.notifications where dedupe_key = 'limits:1')),
  1::bigint,
  'and a critical SMS that never went is raised to the admin'
);

-- A run that runs out of time reports the notices it never started with no outcome.
do $$ begin perform private.notify('00000000-0000-4000-8000-0000000000b5', 'payment.sent', 'limits:2', '{}', true, true); end $$;
create temporary table untried on commit drop as select * from public.claim_notifications('00000000-0000-4000-8000-0000000000d5', 50);
do $$ begin perform public.report_notification((select id from untried), '00000000-0000-4000-8000-0000000000d5'); end $$;
select is(
  (select push_status::text || ' ' || sms_status::text || ' ' || attempts::text || ' ' || coalesce(claim_id::text, 'free')
   from public.notifications where dedupe_key = 'limits:2'),
  'pending pending 0 free',
  'a report with no outcome gives the notice back untried, with its attempt returned'
);
select is(
  (select count(*) from public.claim_notifications('00000000-0000-4000-8000-0000000000d6', 50)),
  1::bigint,
  'so the next run can claim it at once'
);

select * from finish();
rollback;
