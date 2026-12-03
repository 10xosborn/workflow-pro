-- Notification preferences (combined slice 1, part 4; PLAN.md section 4.1's notification_prefs,
-- section 8's matrix, section 11; docs/slices/c1-employers-and-projects.md): each person reads and
-- changes only their own choices; a notice leaves out the channels they turned off, and the inbox
-- keeps it; critical notices and admin alerts go whatever was chosen; at most 200 choices each; and
-- account deletion takes them away.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- As in 27_documents_test.sql.
create function pg_temp.run_as(p_role text, p_sub uuid, p_sql text, p_claims jsonb default '{}') returns text
language plpgsql
as $$
declare
  v_rows bigint;
begin
  perform set_config(
    'request.jwt.claims',
    (jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub, 'aal', 'aal1')) || p_claims)::text,
    true
  );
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

create function pg_temp.as_user(p_who text, p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-000000000' || p_who)::uuid, p_sql) $$;

create function pg_temp.uid(p_who text) returns uuid
language sql
as $$ select ('00000000-0000-4000-8000-000000000' || p_who)::uuid $$;

-- A notice as the commands queue it (asking for email too), and its push and email states, as
-- 'none pending'.
create function pg_temp.notice(p_who text, p_type text, p_key text, p_critical boolean default false) returns text
language plpgsql
as $$
declare
  v_id uuid := private.notify(pg_temp.uid(p_who), p_type, p_key, '{}', p_critical, false, true);
begin
  return (select n.push_status || ' ' || n.email_status from public.notifications n where n.id = v_id);
end;
$$;

-- The people:
--   311 Akua, a worker with an email address    312 Nana, a worker
--   319 the platform admin
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000311', '233200931001', now()),
  ('00000000-0000-4000-8000-000000000312', '233200931002', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000319', 'admin31@example.com', now());
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Akua Mensah', email = 'akua31@example.com' where id = pg_temp.uid('311');
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Nana Owusu' where id = pg_temp.uid('312');
insert into public.admin_users (profile_id) values (pg_temp.uid('319'));
do $$ begin perform set_config('app.now', '2026-12-03 10:00+00', true); end $$;
-- Quiet hours don't matter here; notices wait for them as before.

-- 1. Each person their own choices (section 8).
select is(
  pg_temp.as_user('311', $$ insert into public.notification_prefs (type, channel, enabled) values ('document.approved', 'push', false) $$),
  'ok 1', 'Akua turns off the push for an approved document'
);
select is((select np.profile_id from public.notification_prefs np where np.type = 'document.approved'), pg_temp.uid('311'), 'as her own choice');
select is(
  pg_temp.as_user('311', format($$ insert into public.notification_prefs (profile_id, type, channel, enabled) values (%L, 'crew.joined', 'push', false) $$, pg_temp.uid('312'))),
  '42501', 'she makes none for Nana'
);
select is(pg_temp.as_user('312', 'select 1 from public.notification_prefs'), 'ok 0', 'Nana reads none of hers');
select is(
  pg_temp.as_user('312', format('update public.notification_prefs set enabled = true where profile_id = %L', pg_temp.uid('311'))),
  'ok 0', 'nor changes them'
);
select is(pg_temp.as_user('311', 'select 1 from public.notification_prefs'), 'ok 1', 'Akua reads hers');
select is(
  pg_temp.as_user('311', $$ insert into public.notification_prefs (type, channel, enabled) values ('Not a notice', 'push', false) $$),
  '23514', 'a choice names a notice type'
);
select is(
  pg_temp.as_user('311', $$ insert into public.notification_prefs (type, channel, enabled) values ('org_invite.received', 'email', false)
    on conflict (profile_id, type, channel) do update set enabled = excluded.enabled $$),
  'ok 1', 'she turns off the email for a team invite'
);

-- 2. A notice leaves out what she turned off, and the inbox keeps it.
select is(pg_temp.notice('311', 'document.approved', 'prefs31:1'), 'none pending', 'an approved document comes by email, not by push');
select is(pg_temp.notice('311', 'org_invite.received', 'prefs31:2'), 'pending none', 'a team invite by push, not by email');
select is(pg_temp.notice('311', 'crew.joined', 'prefs31:3'), 'pending pending', 'a notice she left on comes both ways');
select is((select count(*)::int from public.notifications n where n.recipient_id = pg_temp.uid('311')), 3, 'and her inbox holds all three');
select is(pg_temp.notice('312', 'document.approved', 'prefs31:4'), 'pending none', 'Nana''s choices are her own (she has no email address)');
select is(
  pg_temp.as_user('311', $$ insert into public.notification_prefs (type, channel, enabled) values ('account.phone_changed', 'push', false) $$),
  'ok 1', 'she turns off the push for a security notice'
);
select is(pg_temp.notice('311', 'account.phone_changed', 'prefs31:5', true), 'pending pending', 'but a critical notice comes whatever she chose');
select is(
  pg_temp.as_user('319', $$ insert into public.notification_prefs (type, channel, enabled) values ('admin.ops_issue', 'email', false) $$),
  'ok 1', 'the admin turns off the email for ops issues'
);
select is(pg_temp.notice('319', 'admin.ops_issue', 'prefs31:6'), 'none pending', 'but an admin alert still comes by email');
select is(
  pg_temp.as_user('311', $$ update public.notification_prefs set enabled = true where type = 'document.approved' $$),
  'ok 1', 'Akua turns the push for an approved document on again'
);
select is(pg_temp.notice('311', 'document.approved', 'prefs31:7'), 'pending pending', 'and it comes back');

-- 3. At most 200 choices each; one already made can always change.
select is(
  pg_temp.as_user('312', $$ insert into public.notification_prefs (type, channel, enabled)
    select 'test.' || translate(n::text, '0123456789', 'abcdefghij'), c.channel, false
    from generate_series(1, 100) n cross join unnest(enum_range(null::public.notification_channel)) as c(channel) $$),
  'ok 200', '200 choices fit'
);
select is(
  pg_temp.as_user('312', $$ insert into public.notification_prefs (type, channel, enabled) values ('crew.joined', 'push', false) $$),
  'notification_prefs_limit', 'a 201st doesn''t'
);
select is(
  pg_temp.as_user('312', $$ insert into public.notification_prefs (type, channel, enabled) values ('test.b', 'push', true)
    on conflict (profile_id, type, channel) do update set enabled = excluded.enabled $$),
  'ok 1', 'but one already made still changes'
);

-- 4. Account deletion takes them away.
do $$ begin perform private.anonymise_profile('00000000-0000-4000-8000-000000000311'); end $$;
select is((select count(*)::int from public.notification_prefs np where np.profile_id = pg_temp.uid('311')), 0, 'Akua''s choices go with her account');

select * from finish();
rollback;
