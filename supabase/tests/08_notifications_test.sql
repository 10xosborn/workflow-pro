-- The notification outbox (P1 sign-in, step 6; PLAN.md sections 6, 7 and 11): quiet hours, queueing,
-- the admins' ops alerts, claiming and reporting by notify-dispatch, the single-use scheduler tokens,
-- the every-minute job, push tokens, and who may read and write each table.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- Runs one statement as a Data API role, as PostgREST would (see 05_accounts_test.sql).
create function pg_temp.run_as(p_role text, p_sub uuid, p_sql text) returns text
language plpgsql
as $$
declare
  v_rows bigint;
begin
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub, 'aal', 'aal1'))::text, true);
  execute format('set local role %I', p_role);
  execute p_sql;
  get diagnostics v_rows = row_count;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return 'ok ' || v_rows;
exception
  when sqlstate 'PGRST' then
    return sqlerrm::jsonb ->> 'code';
  when others then
    return sqlstate;
end;
$$;

-- The test owns the admins and notices it counts: the local admin `npm run admin:local` makes, or
-- notices from using the app locally, would otherwise join its counts. The rollback restores them.
delete from public.notifications;
delete from public.admin_users;

-- People: a crew member in Accra (b1), the client abroad in London (b2), an admin (b3), a deleted account (b4).
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000b1', '233200900041', now());
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000b2', 'client.abroad@example.com', now()),
  ('00000000-0000-4000-8000-0000000000b3', 'admin@example.com', now()),
  ('00000000-0000-4000-8000-0000000000b4', 'gone@example.com', now());
update public.profiles set time_zone = 'Europe/London' where id = '00000000-0000-4000-8000-0000000000b2';
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000b3');
do $$ begin perform private.anonymise_profile('00000000-0000-4000-8000-0000000000b4'); end $$;

-- Quiet hours.
select is(
  private.after_quiet_hours('2026-11-17 22:30:00+00', 'Africa/Accra', '21:00', '06:00'),
  '2026-11-18 06:00:00+00'::timestamptz,
  'a notice at 22:30 in Accra waits for 06:00 the next morning'
);
select is(
  private.after_quiet_hours('2026-11-18 05:10:00+00', 'Africa/Accra', '21:00', '06:00'),
  '2026-11-18 06:00:00+00'::timestamptz,
  'one at 05:10 waits for 06:00 the same morning'
);
select is(
  private.after_quiet_hours('2026-11-18 12:00:00+00', 'Africa/Accra', '21:00', '06:00'),
  '2026-11-18 12:00:00+00'::timestamptz,
  'one at noon goes at once'
);
select is(
  private.after_quiet_hours('2026-07-01 20:30:00+00', 'Europe/London', '21:00', '06:00'),
  '2026-07-02 05:00:00+00'::timestamptz,
  'quiet hours are in the person''s own zone: 20:30 GMT is 21:30 in London in summer, so it waits for 06:00 London time'
);
select is(
  private.after_quiet_hours('2026-11-18 13:30:00+00', 'Africa/Accra', '13:00', '15:00'),
  '2026-11-18 15:00:00+00'::timestamptz,
  'quiet hours inside one day work too'
);

-- Queueing.
set local app.now = '2026-11-17 22:30:00+00';
select isnt(
  private.notify('00000000-0000-4000-8000-0000000000b1', 'work.submitted', 'test:1', '{"item_id": "i1"}'),
  null::uuid,
  'a notice is queued for the crew member'
);
select is(
  (select jsonb_build_object('push', push_status, 'sms', sms_status, 'email', email_status, 'after', deliver_after)
   from public.notifications where dedupe_key = 'test:1'),
  jsonb_build_object('push', 'pending', 'sms', 'none', 'email', 'none', 'after', '2026-11-18 06:00:00+00'::timestamptz),
  'by push, after their quiet hours, with no SMS because it is not critical'
);
select is(
  private.notify('00000000-0000-4000-8000-0000000000b1', 'work.submitted', 'test:1', '{"item_id": "i1"}'),
  null::uuid,
  'the same dedupe key is a no-op'
);
select is((select count(*) from public.notifications where dedupe_key = 'test:1'), 1::bigint, 'so there is still one notice');
select isnt(private.notify('00000000-0000-4000-8000-0000000000b1', 'payment.sent', 'test:2', '{}', true, true), null::uuid, 'a critical notice is queued');
select is(
  (select jsonb_build_object('push', push_status, 'sms', sms_status, 'after', deliver_after) from public.notifications where dedupe_key = 'test:2'),
  jsonb_build_object('push', 'pending', 'sms', 'pending', 'after', '2026-11-17 22:30:00+00'::timestamptz),
  'it goes by SMS too, at once, quiet hours or not'
);
select is(private.notify('00000000-0000-4000-8000-0000000000b4', 'work.submitted', 'test:3'), null::uuid, 'a deleted account gets nothing');
do $$ begin perform private.notify('00000000-0000-4000-8000-0000000000b2', 'payment.receipt', 'test:4', '{}', false, true, true); end $$;
select is(
  (select email_status::text || ' ' || sms_status::text || ' ' || deliver_after::text from public.notifications where dedupe_key = 'test:4'),
  'pending none 2026-11-18 06:00:00+00',
  'email goes to a verified address when asked for, SMS needs a number, and London''s quiet hours hold it to 06:00 London time'
);

-- The admins' ops alerts.
insert into public.ops_issues (source, code) values ('test', 'probe_one'), ('test', 'probe_two');
select is(
  (select count(*)::text || ' ' || min(email_status::text) || ' ' || min(push_status::text) || ' ' || min(deliver_after)::text
   from public.notifications where recipient_id = '00000000-0000-4000-8000-0000000000b3' and type = 'admin.ops_issue'),
  '1 pending none 2026-11-17 22:30:00+00',
  'two ops issues in one minute email each admin once, at once, with no push'
);

-- Claiming and reporting, as notify-dispatch does.
set local app.now = '2026-11-18 06:01:00+00';
create temporary table claimed on commit drop as select * from public.claim_notifications('00000000-0000-4000-8000-0000000000c1', 50);
select is((select count(*) from claimed), 4::bigint, 'the dispatcher claims the four notices now due');
select is(
  array[(select phone_e164 from claimed where type = 'payment.sent'), (select email from claimed where type = 'admin.ops_issue')],
  array['+233200900041', 'admin@example.com'],
  'with what the senders need: the number for the SMS, the address for the email'
);
select is(
  (select jsonb_build_object('push', push_status, 'claim', claim_id, 'attempts', attempts) from public.notifications where dedupe_key = 'test:1'),
  jsonb_build_object('push', 'sending', 'claim', '00000000-0000-4000-8000-0000000000c1', 'attempts', 1),
  'a claimed channel is sending, under the claim'
);
select is(
  pg_temp.run_as('service_role', null, $$ select * from public.claim_notifications('00000000-0000-4000-8000-0000000000c2', 50) $$),
  'ok 0',
  'the service role may claim, but a second run gets nothing while the claim holds'
);
do $$ begin perform public.report_notification((select id from public.notifications where dedupe_key = 'test:1'), '00000000-0000-4000-8000-0000000000c1', 'sent'); end $$;
select is((select push_status::text || ' ' || coalesce(claim_id::text, 'free') from public.notifications where dedupe_key = 'test:1'), 'sent free', 'a push reported sent is marked sent and released');
do $$ begin perform public.report_notification((select id from public.notifications where dedupe_key = 'test:2'), '00000000-0000-4000-8000-0000000000c1', 'sent', 'failed', null, 'timeout'); end $$;
select is(
  (select push_status::text || ' ' || sms_status::text from public.notifications where dedupe_key = 'test:2'),
  'sent pending',
  'a failed SMS on the first try goes back to the queue'
);
-- Two more tries, each failing: the third is final, and a critical SMS that never went is raised to the admin.
set local app.now = '2026-11-18 06:10:00+00';
do $$ begin perform public.report_notification(c.id, '00000000-0000-4000-8000-0000000000c4', null, 'failed', null, 'timeout') from public.claim_notifications('00000000-0000-4000-8000-0000000000c4', 50) c join public.notifications n on n.id = c.id where n.dedupe_key = 'test:2'; end $$;
set local app.now = '2026-11-18 06:20:00+00';
do $$ begin perform public.report_notification(c.id, '00000000-0000-4000-8000-0000000000c5', null, 'failed', null, 'timeout') from public.claim_notifications('00000000-0000-4000-8000-0000000000c5', 50) c join public.notifications n on n.id = c.id where n.dedupe_key = 'test:2'; end $$;
select is(
  (select sms_status::text || ' ' || attempts::text from public.notifications where dedupe_key = 'test:2'),
  'failed 3',
  'the third failure marks the SMS failed'
);
select is((select count(*) from public.ops_issues where code = 'critical_sms_failed'), 1::bigint, 'and a critical SMS that failed for good files an ops issue for the admin');

-- The single-use scheduler tokens.
set local app.now = '';
create temporary table minted (token text) on commit drop;
insert into minted select private.mint_dispatch_token('notify-dispatch');
select is(
  array[
    public.redeem_dispatch_token((select token from minted), 'storage-sweep'),
    public.redeem_dispatch_token((select token from minted), 'notify-dispatch'),
    public.redeem_dispatch_token((select token from minted), 'notify-dispatch')
  ],
  array[false, true, false],
  'a token works once, and only for the function it was minted for'
);
truncate minted;
insert into minted select private.mint_dispatch_token('notify-dispatch');
set local app.now = '2099-01-01 00:00:00+00';
select is(public.redeem_dispatch_token((select token from minted), 'notify-dispatch'), false, 'and not after two minutes');
set local app.now = '';
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b1', $$ select public.redeem_dispatch_token('x', 'notify-dispatch') $$),
  '42501',
  'only the service role may redeem one'
);

-- The every-minute job: no call without a URL; with one, a request whose only credential is a fresh single-use token.
select ok(exists (select from cron.job where jobname = 'notify_dispatch' and schedule = '* * * * *'), 'the job runs every minute');
set local app.now = '2026-11-18 12:00:00+00';
do $$ begin perform private.notify('00000000-0000-4000-8000-0000000000b1', 'work.submitted', 'test:5'); perform private.notify_dispatch_tick(); end $$;
select is(
  (select error_code from public.job_runs where job = 'notify_dispatch' order by finished_at desc limit 1),
  'functions_url_missing',
  'without the functions URL in Vault, the job records why and calls nothing'
);
do $$ begin perform vault.create_secret('http://host.docker.internal:54321/functions/v1', 'functions_url'); perform private.notify_dispatch_tick(); end $$;
select is(
  (select jsonb_build_object(
     'url', q.url,
     'headers', (select array_agg(k order by k) from jsonb_object_keys(q.headers) as k),
     'token', (q.headers ->> 'x-dispatch-token') ~ '^[0-9a-f]{64}$')
   from net.http_request_queue q order by q.id desc limit 1),
  jsonb_build_object('url', 'http://host.docker.internal:54321/functions/v1/notify-dispatch', 'headers', array['content-type', 'x-dispatch-token'], 'token', true),
  'with it, pg_net''s queue holds the call with only a single-use token, no reusable secret'
);
set local app.now = '';

-- Access.
select is(
  array[
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b1', 'select from public.notifications'),
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b2', $$ select from public.notifications where recipient_id = '00000000-0000-4000-8000-0000000000b1' $$),
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b1', $$ update public.notifications set read_at = now() where dedupe_key = 'test:1' $$),
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b1', $$ update public.notifications set push_status = 'pending' where dedupe_key = 'test:1' $$),
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b1', $$ insert into public.notifications (recipient_id, type, dedupe_key) values ('00000000-0000-4000-8000-0000000000b1', 'x.y', 'mine') $$),
    pg_temp.run_as('service_role', null, 'select from public.notifications')
  ],
  array['ok 3', 'ok 0', 'ok 1', '42501', '42501', '42501'],
  'people read and mark read only their own notices; nobody writes them through the API, the service role included'
);

-- Push tokens.
select is(
  array[
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b1', $$ select public.register_push_token('ExponentPushToken[test-device-1]', 'android') $$),
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b2', $$ select public.register_push_token('ExponentPushToken[test-device-1]', 'android') $$),
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b1', $$ select public.remove_push_token('ExponentPushToken[test-device-1]') $$),
    pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000b1', $$ select public.register_push_token('short', 'android') $$),
    pg_temp.run_as('anon', null, $$ select public.register_push_token('ExponentPushToken[test-device-2]', 'ios') $$)
  ],
  array['ok 1', 'ok 1', 'ok 1', 'push_token_invalid', '42501'],
  'a token registers, moves to whoever signs in on that phone, and only its holder can remove it'
);
select is(
  (select profile_id::text from public.push_tokens where token = 'ExponentPushToken[test-device-1]'),
  '00000000-0000-4000-8000-0000000000b2',
  'so the phone''s token belongs to the second account, untouched by the first one''s removal'
);
do $$ begin perform private.anonymise_profile('00000000-0000-4000-8000-0000000000b2'); end $$;
select is(
  (select count(*) from public.push_tokens where profile_id = '00000000-0000-4000-8000-0000000000b2')::text || ' '
    || (select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-0000000000b2' and read_at is null)::text,
  '0 0',
  'deleting an account removes its push tokens and its unread notices'
);

select * from finish();
rollback;
