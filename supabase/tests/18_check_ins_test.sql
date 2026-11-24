-- Check-ins, check-outs and the rules that judge them (supabase/migrations/20261121090300_check_ins.sql,
-- and 20261122090000_late_check_ins.sql for check-ins that arrive after their day; P3 build sheet,
-- steps 3 and 6; PLAN.md sections 5.10, 9.2 and 14). Each time rule runs over one table of
-- vectors, then record_check_in and record_check_out run end to end. Times are Ghana time, which is
-- UTC all year.
begin;
create extension if not exists pgtap with schema extensions;
select plan(79);

-- As in 12_crew_test.sql: one statement as a Data API role, returning 'ok <rows>', a refusal code or
-- a SQLSTATE.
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

create function pg_temp.as_admin(p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000a5', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- A capture's times: the phone's clock at capture, the receive time, the phone's uptime at capture
-- and at upload, its clock at upload, and its anchor (server time, phone clock, uptime). The fix
-- time is the capture time unless given.
create function pg_temp.t(
  p_device text, p_received text, p_uptime_capture bigint, p_uptime_upload bigint, p_device_upload text,
  p_anchor_server text default null, p_anchor_device text default null, p_anchor_uptime bigint default null, p_fix text default null
) returns private.capture_times
language sql
as $$
  select row(p_device::timestamptz, p_received::timestamptz, coalesce(p_fix, p_device)::timestamptz, p_uptime_capture, p_uptime_upload,
             p_device_upload::timestamptz, p_anchor_server::timestamptz, p_anchor_device::timestamptz, p_anchor_uptime)::private.capture_times
$$;

-- Captured at p_at and sent at once, with the clock right and an anchor from 10 minutes before.
create function pg_temp.online(p_at text) returns private.capture_times
language sql
as $$
  select pg_temp.t(p_at, (p_at::timestamptz + interval '3 seconds')::text, 50000000, 50003000, (p_at::timestamptz + interval '3 seconds')::text,
                   (p_at::timestamptz - interval '10 minutes')::text, (p_at::timestamptz - interval '10 minutes')::text, 49400000)
$$;

-- The same capture some days later.
create function pg_temp.shift(p private.capture_times, p_by interval) returns private.capture_times
language sql
as $$
  select row(p.device_at + p_by, p.received_at + p_by, p.fix_at + p_by, p.uptime_ms_capture, p.uptime_ms_upload,
             p.device_at_upload + p_by, p.anchor_server_at + p_by, p.anchor_device_at + p_by, p.anchor_uptime_ms)::private.capture_times
$$;

-- 1. The time rules, one vector table (section 9.2; ENG-10). Each name says what happened to the
-- phone; the anchors come from the app's last server call before the capture.
create temporary table clock_vectors (name text primary key, t private.capture_times) on commit drop;
insert into clock_vectors values
  ('on time, online', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', 10000000, 10005000, '2026-11-23 07:10:05+00', '2026-11-23 07:00:00+00', '2026-11-23 07:00:00+00', 9400000)),
  ('4 minutes slow, online', pg_temp.t('2026-11-23 07:06:00+00', '2026-11-23 07:10:05+00', 10000000, 10005000, '2026-11-23 07:06:05+00', '2026-11-23 07:00:00+00', '2026-11-23 06:56:00+00', 9400000)),
  ('4 minutes slow, offline', pg_temp.t('2026-11-23 07:06:00+00', '2026-11-23 10:10:00+00', 10000000, 20800000, '2026-11-23 10:06:00+00', '2026-11-23 07:00:00+00', '2026-11-23 06:56:00+00', 9400000)),
  ('set back 3 hours offline', pg_temp.t('2026-11-23 04:10:00+00', '2026-11-23 09:10:00+00', 10200000, 17400000, '2026-11-23 06:10:00+00', '2026-11-23 06:00:00+00', '2026-11-23 06:00:00+00', 6000000)),
  ('restart, clock put right before sending', pg_temp.t('2026-11-23 04:45:00+00', '2026-11-23 07:30:00+00', 3000000, 4200000, '2026-11-23 07:30:00+00', '2026-11-23 06:00:00+00', '2026-11-23 06:00:00+00', 18000000)),
  ('no anchor, offline', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 09:00:00+00', 1000000, 7600000, '2026-11-23 09:00:00+00')),
  ('no anchor, online', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', 1000000, 1005000, '2026-11-23 07:10:05+00')),
  ('25 minutes fast, online', pg_temp.t('2026-11-23 07:35:00+00', '2026-11-23 07:10:05+00', 10000000, 10005000, '2026-11-23 07:35:05+00', '2026-11-23 07:00:00+00', '2026-11-23 07:25:00+00', 9400000)),
  ('25 minutes slow, offline by the last anchor', pg_temp.t('2026-11-23 06:45:00+00', '2026-11-23 09:00:00+00', 10200000, 16800000, '2026-11-23 08:35:00+00', '2026-11-23 06:00:00+00', '2026-11-23 05:35:00+00', 6000000)),
  ('sent the next day', pg_temp.t('2026-11-23 15:00:00+00', '2026-11-24 07:30:00+00', 10000000, 69400000, '2026-11-24 07:30:00+00', '2026-11-23 14:00:00+00', '2026-11-23 14:00:00+00', 6400000)),
  ('clock set back between capture and upload', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 09:10:00+00', 10000000, 17200000, '2026-11-23 08:10:00+00', '2026-11-23 07:00:00+00', '2026-11-23 07:00:00+00', 9400000)),
  ('restart between capture and upload', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 09:10:00+00', 10000000, 1000000, '2026-11-23 08:10:00+00', '2026-11-23 07:00:00+00', '2026-11-23 07:00:00+00', 9400000)),
  ('asleep for hours, uptime behind the clock', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 12:10:00+00', 10000000, 11800000, '2026-11-23 12:10:00+00', '2026-11-23 07:00:00+00', '2026-11-23 07:00:00+00', 9400000)),
  ('stamped in the future, offline', pg_temp.t('2026-11-23 12:00:00+00', '2026-11-23 09:00:00+00', 10000000, 17200000, '2026-11-23 14:00:00+00', '2026-11-23 07:00:00+00', '2026-11-23 07:00:00+00', 9400000));

select is(
  array(select name from clock_vectors where private.rule_sent_online(t) order by name collate "C"),
  array['25 minutes fast, online', '4 minutes slow, online', 'no anchor, online', 'on time, online'],
  'sent online means uptime moved 2 minutes or less between capture and upload'
);
select is(
  array(select name from clock_vectors where not private.rule_anchor_usable(t) order by name collate "C"),
  array['no anchor, offline', 'no anchor, online', 'restart, clock put right before sending'],
  'an anchor from before a restart counts as none'
);
select is(
  array(select name || ': ' || coalesce(private.rule_clock_skew_s(t)::text, 'unknown') from clock_vectors order by name collate "C"),
  array[
    '25 minutes fast, online: 1500', '25 minutes slow, offline by the last anchor: -1500', '4 minutes slow, offline: -240',
    '4 minutes slow, online: -240', 'asleep for hours, uptime behind the clock: 0', 'clock set back between capture and upload: 0',
    'no anchor, offline: unknown', 'no anchor, online: 0', 'on time, online: 0', 'restart between capture and upload: 0',
    'restart, clock put right before sending: unknown', 'sent the next day: 0', 'set back 3 hours offline: 0', 'stamped in the future, offline: 0'
  ],
  'the clock check measures the phone against the server when online, and by its anchor when sent later'
);
select is(
  array(select name from clock_vectors where private.rule_clock_out(t) order by name collate "C"),
  array['25 minutes fast, online', '25 minutes slow, offline by the last anchor'],
  'a clock more than 10 minutes out holds; 4 minutes only warns'
);
select is(
  array(select name from clock_vectors where private.rule_clock_set_back(t) order by name collate "C"),
  array['set back 3 hours offline'],
  'a clock set back since the anchor holds, while a steadily slow clock and a sleeping phone pass'
);
select is(
  array(select name from clock_vectors where private.rule_late(t) order by name collate "C"),
  array['sent the next day'],
  'late means received on a later Ghana date than its capture'
);
select is(
  array(select name from clock_vectors where private.rule_future(t) order by name collate "C"),
  array['25 minutes fast, online', 'stamped in the future, offline'],
  'stamped more than 10 minutes after its receive time is held'
);
select is(
  array(select name from clock_vectors where private.rule_online_mismatch(t) order by name collate "C"),
  array['25 minutes fast, online'],
  'sent within 2 minutes but stamped more than 10 minutes from its receive time is held'
);
select is(
  array(select name from clock_vectors where private.rule_clock_changed_offline(t) order by name collate "C"),
  array['clock set back between capture and upload'],
  'a clock set back between capture and upload holds; after a restart the check can''t run'
);
select is(
  array(select name from clock_vectors where private.rule_clock_changed_after_restart(t) order by name collate "C"),
  array['restart, clock put right before sending'],
  'a restart since the anchor and a clock jumping ahead of uptime before sending is marked'
);
select is(
  array(select name from clock_vectors where private.rule_no_clock_anchor(t) order by name collate "C"),
  array['no anchor, offline', 'restart, clock put right before sending'],
  'sent later with no usable anchor is marked'
);
select is(
  array(select name || ': ' || private.capture_time_flags(t, null)::text from clock_vectors order by name collate "C"),
  array[
    '25 minutes fast, online: {clock_out,future,online_mismatch}', '25 minutes slow, offline by the last anchor: {clock_out}',
    '4 minutes slow, offline: {}', '4 minutes slow, online: {}', 'asleep for hours, uptime behind the clock: {}',
    'clock set back between capture and upload: {clock_changed_offline}', 'no anchor, offline: {no_clock_anchor}', 'no anchor, online: {}',
    'on time, online: {}', 'restart between capture and upload: {}',
    'restart, clock put right before sending: {clock_changed_after_restart,no_clock_anchor}', 'sent the next day: {late}',
    'set back 3 hours offline: {clock_set_back}', 'stamped in the future, offline: {future}'
  ],
  'the time rules together, in their fixed order'
);

-- Fix time: only on a listed model, and only past 10 minutes either way.
create temporary table fix_vectors (name text primary key, t private.capture_times, model text) on commit drop;
insert into fix_vectors values
  ('15 minutes late, listed', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', 1000000, 1005000, '2026-11-23 07:10:05+00', p_fix => '2026-11-23 07:25:00+00'), 'Pixel 7'),
  ('15 minutes late, listed in another case', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', 1000000, 1005000, '2026-11-23 07:10:05+00', p_fix => '2026-11-23 07:25:00+00'), ' pixel 7 '),
  ('15 minutes early, listed', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', 1000000, 1005000, '2026-11-23 07:10:05+00', p_fix => '2026-11-23 06:55:00+00'), 'Pixel 7'),
  ('15 minutes late, unlisted', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', 1000000, 1005000, '2026-11-23 07:10:05+00', p_fix => '2026-11-23 07:25:00+00'), 'Tecno Spark 10'),
  ('15 minutes late, no model', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', 1000000, 1005000, '2026-11-23 07:10:05+00', p_fix => '2026-11-23 07:25:00+00'), null),
  ('5 minutes late, listed', pg_temp.t('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', 1000000, 1005000, '2026-11-23 07:10:05+00', p_fix => '2026-11-23 07:15:00+00'), 'Pixel 7'),
  ('no fix time, listed', row('2026-11-23 07:10:00+00', '2026-11-23 07:10:05+00', null, 1000000, 1005000, '2026-11-23 07:10:05+00', null, null, null)::private.capture_times, 'Pixel 7');
update public.settings set value = '["Pixel 7"]' where key = 'fix_time_models';
select is(
  array(select name from fix_vectors where private.rule_fix_time(t, model) order by name collate "C"),
  array['15 minutes early, listed', '15 minutes late, listed', '15 minutes late, listed in another case'],
  'a fix time more than 10 minutes from the clock holds, on a listed model only'
);
update public.settings set value = '[]' where key = 'fix_time_models';
select is(
  (select count(*) from fix_vectors where private.rule_fix_time(t, model)),
  0::bigint,
  'with no models listed, as seeded, the fix time is checked on none'
);

select is(
  array[private.rule_test_location(true), private.rule_test_location(false), private.rule_test_location(null)],
  array[true, false, false],
  'a test location holds; a phone that can''t say raises nothing'
);

-- Working hours (Mon to Fri is 31; Mon to Sat, 63) and the window (sections 5.10 and 9.3; SR-25).
select is(
  array[
    private.working_hours_end(31::smallint, '16:00', '2026-11-23 07:05+00'),
    private.working_hours_end(31::smallint, '16:00', '2026-11-23 16:30+00'),
    private.working_hours_end(31::smallint, '16:00', '2026-11-28 09:00+00'),
    private.working_hours_end(63::smallint, '16:00', '2026-11-28 09:00+00')
  ],
  array['2026-11-23 16:00+00', null, null, '2026-11-28 16:00+00']::timestamptz[],
  'working hours end at the day''s end time, on a working day, before that end only'
);
select is(
  array[
    private.check_in_window_end(31::smallint, '16:00', '2026-11-23 03:00+00')::text || ' ' || private.auto_check_out_kind(31::smallint, '16:00', '2026-11-23 03:00+00'),
    private.check_in_window_end(31::smallint, '16:00', '2026-11-23 07:05+00')::text || ' ' || private.auto_check_out_kind(31::smallint, '16:00', '2026-11-23 07:05+00'),
    private.check_in_window_end(31::smallint, '16:00', '2026-11-23 17:00+00')::text || ' ' || private.auto_check_out_kind(31::smallint, '16:00', '2026-11-23 17:00+00')
  ],
  array['2026-11-23 15:00:00+00 auto_12h', '2026-11-23 16:00:00+00 auto_end_of_hours', '2026-11-24 05:00:00+00 auto_12h'],
  'the window ends at the end of working hours or 12 hours after the check-in, whichever is first'
);

-- The lenient first week (P3-2; per project since the owner's answer of 24 Nov 2026): its 7 days
-- from the owner's date, which holds for every project, or else from the project's first contract.
-- 25_p3_review_fixes_test.sql covers two projects with their own weeks.
update public.settings set value = '"2026-11-23"' where key = 'lenient_week_start';
select is(
  array[
    private.lenient_week_on('00000000-0000-4000-8000-0000000000ff', '2026-11-22'), private.lenient_week_on('00000000-0000-4000-8000-0000000000ff', '2026-11-23'),
    private.lenient_week_on('00000000-0000-4000-8000-0000000000ff', '2026-11-29'), private.lenient_week_on('00000000-0000-4000-8000-0000000000ff', '2026-11-30')
  ],
  array[false, true, true, false],
  'the lenient week runs for its 7 days'
);
update public.settings set value = 'null' where key = 'lenient_week_start';
select is(
  private.lenient_week_start('00000000-0000-4000-8000-0000000000ff'),
  null::date,
  'with no date set, a project with no contract yet has no lenient week'
);

-- 2. The people and places:
--   a1 the client (owner)   a2 W, the site lead on project 1   a3 X, a4 Y and a7 V on project 1
--   a6 Z on project 2, which has no site lead   a5 the platform admin
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000a1', '233200900211', now()),
  ('00000000-0000-4000-8000-0000000000a2', '233200900222', now()),
  ('00000000-0000-4000-8000-0000000000a3', '233200900233', now()),
  ('00000000-0000-4000-8000-0000000000a4', '233200900244', now()),
  ('00000000-0000-4000-8000-0000000000a6', '233200900266', now()),
  ('00000000-0000-4000-8000-0000000000a7', '233200900277', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000a5', 'admin18@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Efua Mensah' where id = '00000000-0000-4000-8000-0000000000a1';
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a4',
              '00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-0000000000a7');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000a5');

do $$
declare
  v_place uuid := (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1);
  v_mason uuid := (select id from public.trades where slug = 'mason');
  v_invite record;
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000a1', format(
    $q$ select public.create_project('64000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000a1', format(
    $q$ select public.create_project('64000000-0000-4000-8000-000000000002', 'Wall at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place));
  perform pg_temp.as_admin($q$ select public.set_project_pilot('64000000-0000-4000-8000-000000000001', true) $q$);
  perform pg_temp.as_admin($q$ select public.set_project_pilot('64000000-0000-4000-8000-000000000002', true) $q$);
  for v_invite in
    select * from (values ('a2', '1'), ('a3', '1'), ('a4', '1'), ('a7', '1'), ('a6', '2')) as v (who, project)
  loop
    perform pg_temp.as_admin(format(
      $q$ select public.invite_crew_member(%L, %L, %L, 'Crew member', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
      '73000000-0000-4000-8000-0000000000' || v_invite.who, '64000000-0000-4000-8000-00000000000' || v_invite.project,
      '+2332009002' || right(v_invite.who, 1) || right(v_invite.who, 1), v_mason));
  end loop;
end
$$;
do $$
declare
  v_who text;
begin
  foreach v_who in array array['a2', 'a3', 'a4', 'a6', 'a7'] loop
    perform pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || v_who)::uuid,
      format($q$ select public.confirm_crew_invite(%L) $q$, '73000000-0000-4000-8000-0000000000' || v_who));
  end loop;
end
$$;
create temporary table ct on commit drop as
select
  (select id from public.contracts where crew_invite_id = '73000000-0000-4000-8000-0000000000a2') as w,
  (select id from public.contracts where crew_invite_id = '73000000-0000-4000-8000-0000000000a3') as x,
  (select id from public.contracts where crew_invite_id = '73000000-0000-4000-8000-0000000000a4') as y,
  (select id from public.contracts where crew_invite_id = '73000000-0000-4000-8000-0000000000a6') as z,
  (select id from public.contracts where crew_invite_id = '73000000-0000-4000-8000-0000000000a7') as v;
-- Everyone but X has agreed to location at check-in.
insert into public.consents (profile_id, kind, version)
select p, 'location_at_check_in', 1
from unnest(array['00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a4',
                  '00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-0000000000a7']::uuid[]) p;
-- Outside the lenient week unless a test says otherwise.
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';

-- The places: both projects' approximate point is Kasoa's centre; project 1's plot is 2 km east of
-- it, and project 2's 1 km south.
create temporary table pts (name text primary key, g extensions.geography) on commit drop;
insert into pts select 'approx', approx_point from public.projects where id = '64000000-0000-4000-8000-000000000001';
insert into pts select 'site', extensions.st_project(g, 2000, radians(90)) from pts where name = 'approx';
insert into pts select 'site+' || d, extensions.st_project(s.g, d, 0) from pts s, unnest(array[18, 31, 140, 200]) d where s.name = 'site';
insert into pts select 'far', extensions.st_project(g, 6000, radians(270)) from pts where name = 'approx';
insert into pts select 'hand', extensions.st_project(g, 1000, radians(180)) from pts where name = 'approx';
insert into pts select 'hand+' || d, extensions.st_project(s.g, d, 0) from pts s, unnest(array[60, 80]) d where s.name = 'hand';

-- A check-in from a worker at a named point, with the server's clock at the capture's receive time.
create function pg_temp.check_in(
  p_worker text, p_id text, p_contract uuid, p_point text, p_accuracy numeric, p_t private.capture_times,
  p_mocked boolean default false, p_model text default null
) returns text
language plpgsql
as $$
declare
  v_lat double precision;
  v_lng double precision;
begin
  select extensions.st_y(g::extensions.geometry), extensions.st_x(g::extensions.geometry) into v_lat, v_lng from pts where name = p_point;
  perform set_config('app.now', p_t.received_at::text, true);
  return pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || p_worker)::uuid, format(
    $q$ select * from public.record_check_in(%L::uuid, %L::uuid, %L::timestamptz, %L::timestamptz, %L::float8, %L::float8, %L::numeric,
          %L::boolean, %L::bigint, %L::bigint, %L::timestamptz, %L::timestamptz, %L::timestamptz, %L::bigint, %L::text) $q$,
    p_id, p_contract, p_t.device_at, p_t.fix_at, v_lat, v_lng, p_accuracy, p_mocked, p_t.uptime_ms_capture, p_t.uptime_ms_upload,
    p_t.device_at_upload, p_t.anchor_server_at, p_t.anchor_device_at, p_t.anchor_uptime_ms, p_model));
end;
$$;

create function pg_temp.check_out(p_worker text, p_id text, p_device_at text, p_received_at text, p_command text default null) returns text
language plpgsql
as $$
begin
  perform set_config('app.now', p_received_at, true);
  return pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || p_worker)::uuid, format(
    $q$ select * from public.record_check_out(%L::uuid, %L::uuid, %L::timestamptz) $q$,
    p_id, coalesce(p_command, gen_random_uuid()::text), p_device_at));
end;
$$;

-- A setup step that must succeed: anything but 'ok 1' stops the file with what it answered.
create function pg_temp.done(p_result text) returns void
language plpgsql
as $$
begin
  if p_result is distinct from 'ok 1' then
    raise exception 'a setup step answered %', p_result;
  end if;
end;
$$;

-- What a check-in recorded, and what its card tells the worker.
create function pg_temp.recorded(p_id text) returns text
language sql
as $$
  select row(i.passed, i.review_status, r.reasons, f.flags)::text
  from public.check_ins i
  join public.capture_flags f on f.subject = 'check_in' and f.subject_id = i.id
  left join public.review_items r on r.check_in_id = i.id
  where i.id = p_id::uuid
$$;
create function pg_temp.card(p_id text) returns text
language sql
as $$ select row(c.passed, c.notices, c.clock_minutes_out)::text from private.check_in_card(p_id::uuid) c $$;

-- 3. Refused, and nothing recorded (section 14's last outcome row).
select is(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000001', (select x from ct), 'site', 6, pg_temp.online('2026-11-23 07:05:00+00')),
  'location_consent_required', 'without consent to location at check-in, a check-in is refused');
insert into public.consents (profile_id, kind, version) values ('00000000-0000-4000-8000-0000000000a3', 'location_at_check_in', 1);
select is(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000001', (select w from ct), 'site', 6, pg_temp.online('2026-11-23 07:05:00+00')),
  'contract_missing', 'a check-in goes only under your own contract');
select is(pg_temp.check_in('a2', 'b1000000-0000-4000-8000-000000000001', (select w from ct), 'site', 6, pg_temp.online('2026-11-20 07:05:00+00')),
  'contract_not_started', 'before the start date, a check-in is refused');
select is(pg_temp.check_in('a2', null, (select w from ct), 'site', 6, pg_temp.online('2026-11-23 07:05:00+00')),
  'command_id_required', 'a check-in carries its id');
select is(pg_temp.check_in('a2', 'b1000000-0000-4000-8000-000000000001', (select w from ct), 'site', 6,
    row('2026-11-23 07:05:00+00', '2026-11-23 07:05:03+00', null, null, null, '2026-11-23 07:05:03+00', null, null, null)::private.capture_times),
  'capture_invalid', 'a check-in without the phone''s uptimes is refused');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000a2', format(
    $$ select * from public.record_check_in('b1000000-0000-4000-8000-000000000001', %L, '2026-11-23 07:05+00', null, 95, -0.4, 6, false, 1000, 2000, '2026-11-23 07:05+00', null, null, null, null) $$,
    (select w from ct))),
  'point_invalid', 'a point off the globe is refused');

-- 4. No pin yet: judged on accuracy, mock and times, with its distance to the area recorded.
select is(pg_temp.check_in('a2', 'b1000000-0000-4000-8000-000000000001', (select w from ct), 'site', 6, pg_temp.online('2026-11-23 07:05:00+00')),
  'ok 1', 'the site lead checks in before there is a pin');
select is(
  (select row(passed, review_status, pin_status, pin_version, distance_m, photo_window_ends_at)::text from public.check_ins where id = 'b1000000-0000-4000-8000-000000000001'),
  row(true, 'none', null, null, null, '2026-11-23 16:00+00'::timestamptz)::text,
  'it counts, with no pin to measure against, and its window ends with the working day'
);
select ok(
  (select flags = '{}' and abs(approx_distance_m - 2000) < 1 from public.capture_flags where subject_id = 'b1000000-0000-4000-8000-000000000001'),
  'it raises no flag, and records its 2 km from the area''s centre'
);
select is(pg_temp.card('b1000000-0000-4000-8000-000000000001'), row(true, '{}'::text[], null::integer)::text, 'the worker is told nothing more than "Checked in"');
select is(pg_temp.check_in('a2', 'b1000000-0000-4000-8000-000000000002', (select w from ct), 'site', 6, pg_temp.online('2026-11-23 07:20:00+00')),
  'check_in_open', 'a second check-in while one is open is refused');
select is(pg_temp.check_in('a2', 'b1000000-0000-4000-8000-000000000001', (select w from ct), 'site', 6, pg_temp.online('2026-11-23 07:05:00+00')),
  'ok 1', 'a resend with the same id and capture answers again');
select is((select count(*) from public.check_ins where contract_id = (select w from ct)), 1::bigint, 'and records nothing new');
select is(pg_temp.check_in('a2', 'b1000000-0000-4000-8000-000000000001', (select w from ct), 'site', 7, pg_temp.online('2026-11-23 07:05:00+00')),
  'command_id_reused', 'the same id with another capture is refused');

-- 5. The pin proposed: distance to it is recorded and holds nothing; far from the area holds (P3-6).
do $$
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000a1', format(
    $q$ select public.set_site_lead('64000000-0000-4000-8000-000000000001', null, 'c3000000-0000-4000-8000-000000000001', %L) $q$, (select w from ct)));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000a2', format(
    $q$ select public.propose_site_pin('64000000-0000-4000-8000-000000000001', 0, 'c3000000-0000-4000-8000-000000000002', %s, %s, 5, 4::smallint) $q$,
    (select extensions.st_y(g::extensions.geometry) from pts where name = 'site'), (select extensions.st_x(g::extensions.geometry) from pts where name = 'site')));
end
$$;
select is(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000001', (select x from ct), 'site+31', 6, pg_temp.online('2026-11-23 07:20:00+00')),
  'ok 1', 'a crew member checks in by the proposed pin');
select is(
  (select row(passed, pin_status, pin_method, round(distance_m))::text from public.check_ins where id = 'b2000000-0000-4000-8000-000000000001'),
  row(true, 'proposed', 'gps', 31::numeric)::text,
  'it counts, 31 m from the proposed pin'
);
select is(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000001', '2026-11-23 08:00+00', '2026-11-23 08:00:02+00'), 'ok 1', 'they check out by hand');
select is(
  (select row(out_kind, out_device_at, out_received_at)::text from public.check_ins where id = 'b2000000-0000-4000-8000-000000000001'),
  row('manual', '2026-11-23 08:00+00'::timestamptz, '2026-11-23 08:00:02+00'::timestamptz)::text,
  'the check-out records when it was captured and received'
);
select is(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000002', (select x from ct), 'far', 6, pg_temp.online('2026-11-23 08:10:00+00')),
  'ok 1', 'once checked out, they may check in again');
select is(pg_temp.recorded('b2000000-0000-4000-8000-000000000002'), row(false, 'held', array['far_from_site'], array['far_from_site'])::text,
  '6 km from the area before the pin is confirmed holds the check-in for review');
select is(pg_temp.card('b2000000-0000-4000-8000-000000000002'), row(false, array['far_from_site'], null::integer)::text,
  'and the worker is told it was far from the site');
select is(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000002', '2026-11-23 08:30+00', '2026-11-23 08:30:02+00'), 'ok 1', 'a held check-in checks out too');

-- 6. The pin confirmed: distance within the geofence (50 m on a pilot project), accuracy within
-- 30 m, no test location.
do $$
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000a1',
    $q$ select public.confirm_site_pin('64000000-0000-4000-8000-000000000001', 1, 'c3000000-0000-4000-8000-000000000003') $q$);
end
$$;
select is(pg_temp.check_in('a4', 'b3000000-0000-4000-8000-000000000001', (select y from ct), 'site+18', 6, pg_temp.online('2026-11-23 07:30:00+00')), 'ok 1',
  'a crew member checks in 18 m from the confirmed pin');
select is(
  (select row(passed, pin_status, pin_version, round(distance_m))::text from public.check_ins where id = 'b3000000-0000-4000-8000-000000000001'),
  row(true, 'confirmed', 1, 18::numeric)::text,
  'it counts, measured against pin version 1'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a4', 'b3000000-0000-4000-8000-000000000001', '2026-11-23 08:00+00', '2026-11-23 08:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a4', 'b3000000-0000-4000-8000-000000000002', (select y from ct), 'site+140', 6, pg_temp.online('2026-11-23 08:10:00+00'))); end $$;
select is(pg_temp.recorded('b3000000-0000-4000-8000-000000000002'), row(false, 'held', array['outside_geofence'], array['outside_geofence'])::text,
  '140 m from the confirmed pin is held');
select is(pg_temp.card('b3000000-0000-4000-8000-000000000002'), row(false, array['outside_geofence'], null::integer)::text,
  'and the worker is told the distance is the cause');
select is(
  (select count(*) from public.notifications
   where recipient_id = '00000000-0000-4000-8000-0000000000a4' and type = 'capture.held' and dedupe_key = 'capture.held:check_in:b3000000-0000-4000-8000-000000000002'),
  1::bigint,
  'a held check-in tells its worker it is waiting for review'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a4', 'b3000000-0000-4000-8000-000000000002', '2026-11-23 08:30+00', '2026-11-23 08:30:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a4', 'b3000000-0000-4000-8000-000000000003', (select y from ct), 'site+18', 60, pg_temp.online('2026-11-23 08:40:00+00'))); end $$;
select is(pg_temp.recorded('b3000000-0000-4000-8000-000000000003'), row(false, 'held', array['poor_accuracy'], array['poor_accuracy'])::text,
  'accuracy worse than 30 m is held');
do $$ begin perform pg_temp.done(pg_temp.check_out('a4', 'b3000000-0000-4000-8000-000000000003', '2026-11-23 09:00+00', '2026-11-23 09:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a4', 'b3000000-0000-4000-8000-000000000004', (select y from ct), 'site+18', 6, pg_temp.online('2026-11-23 09:10:00+00'), true)); end $$;
select is(
  pg_temp.recorded('b3000000-0000-4000-8000-000000000004') || ' ' || pg_temp.card('b3000000-0000-4000-8000-000000000004'),
  row(false, 'held', array['test_location'], array['test_location'])::text || ' ' || row(false, array['test_location'], null::integer)::text,
  'a test location is held, and the worker is told to turn it off'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a4', 'b3000000-0000-4000-8000-000000000004', '2026-11-23 09:30+00', '2026-11-23 09:30:02+00')); end $$;

-- 7. The clock drift vectors end to end (ENG-10), one working day each, by the confirmed pin.
do $$ begin perform pg_temp.done(pg_temp.check_in('a7', 'b4000000-0000-4000-8000-000000000001', (select v from ct), 'site+18', 6,
  pg_temp.shift((select t from clock_vectors where name = '4 minutes slow, online'), interval '1 day'))); end $$;
select is(pg_temp.card('b4000000-0000-4000-8000-000000000001'), row(true, array['clock_warning'], 4)::text,
  'a clock 4 minutes slow, online, counts with the warning');
do $$ begin perform pg_temp.done(pg_temp.check_out('a7', 'b4000000-0000-4000-8000-000000000001', '2026-11-24 12:00+00', '2026-11-24 12:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a7', 'b4000000-0000-4000-8000-000000000002', (select v from ct), 'site+18', 6,
  pg_temp.shift((select t from clock_vectors where name = '4 minutes slow, offline'), interval '2 days'))); end $$;
select is(pg_temp.card('b4000000-0000-4000-8000-000000000002'), row(true, array['clock_warning'], 4)::text,
  'the same clock sent offline counts, judged by its anchor');
do $$ begin perform pg_temp.done(pg_temp.check_out('a7', 'b4000000-0000-4000-8000-000000000002', '2026-11-25 12:00+00', '2026-11-25 12:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a7', 'b4000000-0000-4000-8000-000000000003', (select v from ct), 'site+18', 6,
  pg_temp.shift((select t from clock_vectors where name = 'set back 3 hours offline'), interval '3 days'))); end $$;
select is(
  pg_temp.recorded('b4000000-0000-4000-8000-000000000003') || ' ' || pg_temp.card('b4000000-0000-4000-8000-000000000003'),
  row(false, 'held', array['clock_set_back'], array['clock_set_back'])::text || ' ' || row(false, array['held'], null::integer)::text,
  'a clock set back 3 hours offline is held, and the worker is told only that it will be checked'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a7', 'b4000000-0000-4000-8000-000000000003', '2026-11-26 12:00+00', '2026-11-26 12:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a7', 'b4000000-0000-4000-8000-000000000004', (select v from ct), 'site+18', 6,
  pg_temp.shift((select t from clock_vectors where name = 'restart, clock put right before sending'), interval '4 days'))); end $$;
select is(
  (select row(i.passed, f.flags, i.anchor_server_at, i.anchor_uptime_ms)::text from public.check_ins i join public.capture_flags f on f.subject_id = i.id
   where i.id = 'b4000000-0000-4000-8000-000000000004'),
  row(true, array['clock_changed_after_restart', 'no_clock_anchor'], null::timestamptz, null::bigint)::text,
  'a restart with the clock put right counts, marked for the admin, with its old anchor stored as none'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a7', 'b4000000-0000-4000-8000-000000000004', '2026-11-27 12:00+00', '2026-11-27 12:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a7', 'b4000000-0000-4000-8000-000000000005', (select v from ct), 'site+18', 6,
  pg_temp.shift((select t from clock_vectors where name = 'no anchor, offline'), interval '7 days'))); end $$;
select is(pg_temp.recorded('b4000000-0000-4000-8000-000000000005'), row(true, 'none', null::text[], array['no_clock_anchor'])::text,
  'sent offline with no anchor counts, marked "no clock anchor"');
do $$ begin perform pg_temp.done(pg_temp.check_out('a7', 'b4000000-0000-4000-8000-000000000005', '2026-11-30 12:00+00', '2026-11-30 12:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a7', 'b4000000-0000-4000-8000-000000000006', (select v from ct), 'site+18', 6,
  pg_temp.shift((select t from clock_vectors where name = 'sent the next day'), interval '8 days'))); end $$;
select is(
  pg_temp.recorded('b4000000-0000-4000-8000-000000000006') || ' ' || pg_temp.card('b4000000-0000-4000-8000-000000000006'),
  row(false, 'held', array['late'], array['late'])::text || ' ' || row(false, array['late'], null::integer)::text,
  'sent after its day is held, and the worker is told so (P3-4)'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a7', 'b4000000-0000-4000-8000-000000000006', '2026-12-01 15:30+00', '2026-12-02 07:31+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a7', 'b4000000-0000-4000-8000-000000000007', (select v from ct), 'site+18', 6,
  pg_temp.shift((select t from clock_vectors where name = '25 minutes fast, online'), interval '10 days'))); end $$;
select is(
  pg_temp.recorded('b4000000-0000-4000-8000-000000000007') || ' ' || pg_temp.card('b4000000-0000-4000-8000-000000000007'),
  row(false, 'held', array['clock_out', 'future', 'online_mismatch'], array['clock_out', 'future', 'online_mismatch'])::text
    || ' ' || row(false, array['clock_out'], 25)::text,
  'a clock 25 minutes fast is held, and the worker is told the clock is 25 minutes out'
);

-- 8. Outside working hours: marked, with the 12-hour limit, never held (SR-25).
do $$ begin perform pg_temp.done(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000003', (select x from ct), 'site+18', 6, pg_temp.online('2026-11-23 17:00:00+00'))); end $$;
select is(
  (select row(i.passed, f.flags, i.photo_window_ends_at)::text from public.check_ins i join public.capture_flags f on f.subject_id = i.id
   where i.id = 'b2000000-0000-4000-8000-000000000003'),
  row(true, array['outside_working_hours'], '2026-11-24 05:00+00'::timestamptz)::text,
  'a check-in after the day''s hours counts, marked, and closes 12 hours later'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000003', '2026-11-23 18:00+00', '2026-11-23 18:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000004', (select x from ct), 'site+18', 6, pg_temp.online('2026-11-28 09:00:00+00'))); end $$;
select is(
  (select row(i.passed, f.flags, i.photo_window_ends_at)::text from public.check_ins i join public.capture_flags f on f.subject_id = i.id
   where i.id = 'b2000000-0000-4000-8000-000000000004'),
  row(true, array['outside_working_hours'], '2026-11-28 21:00+00'::timestamptz)::text,
  'so is one on a Saturday, which the contract doesn''t work'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000004', '2026-11-28 10:00+00', '2026-11-28 10:00:02+00')); end $$;

-- 9. The lenient first week (P3-2): distance and accuracy label against 150 m and 50 m and hold
-- nothing; a test location still holds.
update public.settings set value = '"2026-11-23"' where key = 'lenient_week_start';
do $$ begin perform pg_temp.done(pg_temp.check_in('a4', 'b3000000-0000-4000-8000-000000000005', (select y from ct), 'site+140', 60, pg_temp.online('2026-11-24 07:05:00+00'))); end $$;
select is(pg_temp.recorded('b3000000-0000-4000-8000-000000000005'), row(true, 'none', null::text[], array['lenient_week', 'beyond_lenient_accuracy'])::text,
  'in the lenient week, 140 m and 60 m count, labelled only for the accuracy past 50 m');
do $$ begin perform pg_temp.done(pg_temp.check_out('a4', 'b3000000-0000-4000-8000-000000000005', '2026-11-24 08:00+00', '2026-11-24 08:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a4', 'b3000000-0000-4000-8000-000000000006', (select y from ct), 'site+200', 6, pg_temp.online('2026-11-24 09:00:00+00'))); end $$;
select is(pg_temp.recorded('b3000000-0000-4000-8000-000000000006'), row(true, 'none', null::text[], array['lenient_week', 'beyond_lenient_distance'])::text,
  'and 200 m counts, labelled as past 150 m');
do $$ begin perform pg_temp.done(pg_temp.check_out('a4', 'b3000000-0000-4000-8000-000000000006', '2026-11-24 09:30+00', '2026-11-24 09:30:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a4', 'b3000000-0000-4000-8000-000000000007', (select y from ct), 'site+18', 6, pg_temp.online('2026-11-24 10:00:00+00'), true)); end $$;
select is(pg_temp.recorded('b3000000-0000-4000-8000-000000000007'), row(false, 'held', array['test_location'], array['lenient_week', 'test_location'])::text,
  'a test location is held even in the lenient week');
do $$ begin perform pg_temp.done(pg_temp.check_out('a4', 'b3000000-0000-4000-8000-000000000007', '2026-11-24 10:30+00', '2026-11-24 10:30:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a6', 'b5000000-0000-4000-8000-000000000001', (select z from ct), 'far', 6, pg_temp.online('2026-11-24 07:05:00+00'))); end $$;
select is(pg_temp.recorded('b5000000-0000-4000-8000-000000000001'), row(true, 'none', null::text[], array['lenient_week', 'far_from_site'])::text,
  'far from the area before any pin counts in the lenient week, marked');
do $$ begin perform pg_temp.done(pg_temp.check_out('a6', 'b5000000-0000-4000-8000-000000000001', '2026-11-24 08:00+00', '2026-11-24 08:00:02+00')); end $$;
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';

-- 10. A pin placed by hand (P3-5): the geofence widens by the map's 25 m.
do $$
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000a1', format(
    $q$ select public.place_pin_by_hand('64000000-0000-4000-8000-000000000002', 0, 'c3000000-0000-4000-8000-000000000004', %s, %s) $q$,
    (select extensions.st_y(g::extensions.geometry) from pts where name = 'hand'), (select extensions.st_x(g::extensions.geometry) from pts where name = 'hand')));
end
$$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a6', 'b5000000-0000-4000-8000-000000000002', (select z from ct), 'hand+60', 6, pg_temp.online('2026-11-25 07:05:00+00'))); end $$;
select is(
  (select row(passed, pin_status, pin_method, round(distance_m))::text from public.check_ins where id = 'b5000000-0000-4000-8000-000000000002'),
  row(true, 'confirmed', 'map', 60::numeric)::text,
  '60 m from a pin placed by hand counts, inside its 75 m'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a6', 'b5000000-0000-4000-8000-000000000002', '2026-11-25 08:00+00', '2026-11-25 08:00:02+00')); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_in('a6', 'b5000000-0000-4000-8000-000000000003', (select z from ct), 'hand+80', 6, pg_temp.online('2026-11-25 09:00:00+00'))); end $$;
select is(pg_temp.recorded('b5000000-0000-4000-8000-000000000003'), row(false, 'held', array['outside_geofence'], array['outside_geofence'])::text,
  '80 m from it is held');

-- 11. Check-outs, judged by when they were captured (section 5.10; SR-13).
do $$ begin perform pg_temp.done(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000005', (select x from ct), 'site+18', 6, pg_temp.online('2026-12-01 07:05:00+00'))); end $$;
-- The automatic check-out at the end of the working day, as checkins_autoclose will make it (step 4).
update public.check_ins set out_kind = 'auto_end_of_hours', out_device_at = '2026-12-01 16:00+00', out_received_at = '2026-12-01 16:02+00'
 where id = 'b2000000-0000-4000-8000-000000000005';
do $$ begin perform pg_temp.done(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000005', '2026-12-01 15:30+00', '2026-12-01 18:00+00')); end $$;
select is(
  (select row(out_kind, out_device_at, out_received_at)::text from public.check_ins where id = 'b2000000-0000-4000-8000-000000000005'),
  row('manual', '2026-12-01 15:30+00'::timestamptz, '2026-12-01 18:00+00'::timestamptz)::text,
  'an offline check-out captured before the automatic one replaces it when it arrives'
);
do $$ begin perform pg_temp.done(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000005', '2026-12-01 15:45+00', '2026-12-01 18:05+00')); end $$;
select is((select out_device_at from public.check_ins where id = 'b2000000-0000-4000-8000-000000000005'), '2026-12-01 15:30+00'::timestamptz,
  'a later one leaves the earlier check-out in place');
do $$ begin perform pg_temp.done(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000006', (select x from ct), 'site+18', 6, pg_temp.online('2026-12-02 07:05:00+00'))); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000006', '2026-12-02 16:20+00', '2026-12-02 16:21+00')); end $$;
select is(
  (select row(out_kind, out_device_at)::text from public.check_ins where id = 'b2000000-0000-4000-8000-000000000006'),
  row('auto_end_of_hours', '2026-12-02 16:00+00'::timestamptz)::text,
  'a check-out captured after the working day finds the automatic one there first'
);
do $$ begin perform pg_temp.done(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000007', (select x from ct), 'site+18', 6, pg_temp.online('2026-12-03 07:05:00+00'))); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000007', '2026-12-03 15:00+00', '2026-12-03 10:00+00')); end $$;
select is((select out_device_at from public.check_ins where id = 'b2000000-0000-4000-8000-000000000007'), '2026-12-03 10:00+00'::timestamptz,
  'a check-out stamped ahead of its arrival counts from when it arrived');
do $$ begin perform pg_temp.done(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000008', (select x from ct), 'site+18', 6, pg_temp.online('2026-12-04 07:05:00+00'))); end $$;
do $$ begin perform pg_temp.done(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000008', '2026-12-04 12:00+00', '2026-12-04 12:00:02+00', 'c3000000-0000-4000-8000-000000000005')); end $$;
-- A command's effects are read in the next statement: one statement sees the data as it began.
select is(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000008', '2026-12-04 12:00+00', '2026-12-04 12:05+00', 'c3000000-0000-4000-8000-000000000005'),
  'ok 1', 'a resent check-out answers again');
select is((select out_received_at from public.check_ins where id = 'b2000000-0000-4000-8000-000000000008'), '2026-12-04 12:00:02+00'::timestamptz,
  'and changes nothing');
select is(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000008', '2026-12-04 11:00+00', '2026-12-04 12:06+00', 'c3000000-0000-4000-8000-000000000005'),
  'command_id_reused', 'the same command id with another time is refused');
select is(pg_temp.check_out('a2', 'b2000000-0000-4000-8000-000000000008', '2026-12-04 12:00+00', '2026-12-04 12:07+00'),
  'check_in_missing', 'no one checks out another worker''s check-in');
do $$ begin perform pg_temp.done(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000009', (select x from ct), 'site+18', 6, pg_temp.online('2026-12-07 07:05:00+00'))); end $$;
select is(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000009', '2026-12-07 07:00+00', '2026-12-07 07:10+00'),
  'capture_invalid', 'a check-out from before its check-in is refused');

-- 13. Check-ins that arrive after their day (20261122090000_late_check_ins.sql). The one above, left
-- open, has a window that ended at 16:00 on 7 Dec; checkins_autoclose never ran in this test.
select is(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000010', (select x from ct), 'site+18', 6, pg_temp.online('2026-12-08 07:05:00+00')),
  'ok 1', 'a check-in the day after one left open is recorded');
select is(
  (select row(out_kind, out_device_at, out_received_at)::text from public.check_ins where id = 'b2000000-0000-4000-8000-000000000009'),
  row('auto_end_of_hours', '2026-12-07 16:00+00'::timestamptz, '2026-12-08 07:05:03+00'::timestamptz)::text,
  'and the one left open closes at the end of its working day, as the job would have closed it'
);
-- Taken offline on Thursday 26 Nov, with the clock right all along, and sent on 8 Dec.
select is(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000011', (select x from ct), 'site+18', 6,
    pg_temp.t('2026-11-26 07:05:00+00', '2026-12-08 10:00:00+00', 10000000, 1057300000, '2026-12-08 10:00:00+00',
              '2026-11-26 07:00:00+00', '2026-11-26 07:00:00+00', 9700000)),
  'ok 1', 'a check-in sent long after its day is recorded while another is open');
select is(
  (select row(out_kind, out_device_at, out_received_at, review_status)::text from public.check_ins where id = 'b2000000-0000-4000-8000-000000000011'),
  row('auto_end_of_hours', '2026-11-26 16:00+00'::timestamptz, '2026-12-08 10:00+00'::timestamptz, 'held')::text,
  'closed at once at the end of its own working day, and held, as every late capture is'
);
select is((select array_agg(id) from public.check_ins where contract_id = (select x from ct) and out_kind is null),
  array['b2000000-0000-4000-8000-000000000010'::uuid], 'the check-in open now stays the only open one');
do $$ begin perform pg_temp.done(pg_temp.check_out('a3', 'b2000000-0000-4000-8000-000000000011', '2026-11-26 15:00+00', '2026-12-08 10:00:05+00')); end $$;
select is((select row(out_kind, out_device_at)::text from public.check_ins where id = 'b2000000-0000-4000-8000-000000000011'),
  row('manual', '2026-11-26 15:00+00'::timestamptz)::text, 'its check-out by hand, sent after it, replaces the automatic one');
select is(pg_temp.check_in('a3', 'b2000000-0000-4000-8000-000000000012', (select x from ct), 'site+18', 6, pg_temp.online('2026-12-08 11:00:00+00')),
  'check_in_open', 'a second check-in while one is open, its window not yet ended, is still refused');

select * from finish();
rollback;
