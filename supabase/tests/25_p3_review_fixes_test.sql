-- P3's review fixes (supabase/migrations/20261124100000_p3_review_fixes.sql; P3 build sheet, step 10;
-- the owner's answers of 24 Nov 2026).
begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000e5', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- One person's call, by the last two characters of their id, with the server's clock at p_now.
create function pg_temp.as_person(p_who text, p_now text, p_sql text) returns text
language plpgsql
as $$
begin
  perform set_config('app.now', p_now, true);
  return pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || p_who)::uuid, p_sql);
end;
$$;

-- A read as a signed-in person, giving the JSON it answers.
create function pg_temp.read_as(p_who text, p_now text, p_sql text) returns jsonb
language plpgsql
as $fn$
declare
  v_answer jsonb;
begin
  perform set_config('app.now', p_now, true);
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', '00000000-0000-4000-8000-0000000000' || p_who, 'aal', 'aal1')::text, true);
  set local role authenticated;
  execute p_sql into v_answer;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_answer;
end;
$fn$;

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

-- A review decision on a check-in's item as the admin makes it, so the item records who decided.
create function pg_temp.decide(p_check_in text, p_status public.review_item_status, p_note text) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', '00000000-0000-4000-8000-0000000000e5', 'aal', 'aal2', 'wfp_admin', true)::text, true);
  perform private.apply_review_decision(r, p_status, p_note) from public.review_items r where r.check_in_id = p_check_in::uuid;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- A check-in at the project's approximate point, sent at once, with uptime 50,000,000 ms at capture.
create function pg_temp.check_in(p_who text, p_id text, p_contract uuid, p_at text, p_mocked boolean default false) returns text
language plpgsql
as $$
declare
  v_at timestamptz := p_at::timestamptz;
  v_point extensions.geography := (select p.approx_point from public.contracts c join public.projects p on p.id = c.project_id where c.id = p_contract);
begin
  return pg_temp.as_person(p_who, (v_at + interval '3 seconds')::text, format(
    $q$ select * from public.record_check_in(%L::uuid, %L::uuid, %L::timestamptz, %L::timestamptz, %L::float8, %L::float8, 6, %L::boolean,
          50000000, 50003000, %L::timestamptz, %L::timestamptz, %L::timestamptz, 49400000, null) $q$,
    p_id, p_contract, v_at, v_at, extensions.st_y(v_point::extensions.geometry), extensions.st_x(v_point::extensions.geometry), p_mocked,
    v_at + interval '3 seconds', v_at - interval '10 minutes', v_at - interval '10 minutes'));
end;
$$;

-- begin_photo for a 180,000-byte photo taken p_minutes after a check-in made at uptime 50,000,000.
create function pg_temp.begin_photo(p_who text, p_id text, p_check_in text, p_spot text, p_device_at text, p_minutes integer, p_now text) returns text
language sql
as $$
  select pg_temp.as_person(p_who, p_now, format(
    $q$ select * from public.begin_photo(%L::uuid, %L::uuid, %L::uuid, %L::timestamptz, %s, null, null, null, 180000, %L, 1600::smallint, 1200::smallint, null) $q$,
    p_id, p_check_in, p_spot, p_device_at, 50000000 + p_minutes * 60000, repeat('b', 64)))
$$;

create function pg_temp.begin_reference(p_who text, p_id text, p_spot text, p_device_at text) returns text
language sql
as $$
  select pg_temp.as_person(p_who, (p_device_at::timestamptz + interval '5 seconds')::text, format(
    $q$ select * from public.begin_reference_photo(%L::uuid, %L::uuid, %L::timestamptz, 1000, null, null, null, 180000, %L, 1600::smallint, 1200::smallint) $q$,
    p_id, p_spot, p_device_at, repeat('c', 64)))
$$;

create function pg_temp.complete(p_who text, p_id text, p_uptime_upload bigint, p_device_upload text, p_now text) returns text
language sql
as $$
  select pg_temp.as_person(p_who, p_now, format($q$ select * from public.complete_photo(%L::uuid, %L::bigint, %L::timestamptz) $q$,
    p_id, p_uptime_upload, p_device_upload))
$$;

-- The file Storage holds once the phone has uploaded it.
create function pg_temp.stored(p_photo text) returns void
language sql
as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  select 'site-photos', f.storage_path, c.worker_id::text, jsonb_build_object('size', f.bytes, 'mimetype', 'image/jpeg')
  from public.photos f join public.contracts c on c.id = f.contract_id
  where f.id = p_photo::uuid
$$;

-- The people: e1 the client (project R), e2 Ama (R's site lead), e3 Kojo and e4 Esi (crew on R),
-- e6 another client (project S), e7 Yaw (crew on S, from 7 December), e5 the platform admin.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000e1', '233200900511', now()),
  ('00000000-0000-4000-8000-0000000000e2', '233200900522', now()),
  ('00000000-0000-4000-8000-0000000000e3', '233200900533', now()),
  ('00000000-0000-4000-8000-0000000000e4', '233200900544', now()),
  ('00000000-0000-4000-8000-0000000000e6', '233200900566', now()),
  ('00000000-0000-4000-8000-0000000000e7', '233200900577', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000e5', 'admin25@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Client ' || right(id::text, 2)
 where id in ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e6');
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e4', '00000000-0000-4000-8000-0000000000e7');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000e5');

do $$
declare
  v_place uuid := (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1);
  v_mason uuid := (select id from public.trades where slug = 'mason');
  v_crew record;
begin
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000e1', format(
    $q$ select public.create_project('67000000-0000-4000-8000-000000000001', 'Store at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000e6', format(
    $q$ select public.create_project('67000000-0000-4000-8000-000000000002', 'Shed at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('67000000-0000-4000-8000-000000000001', true) $q$));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('67000000-0000-4000-8000-000000000002', true) $q$));
  for v_crew in select * from (values ('e2', '1', '2026-11-23'), ('e3', '1', '2026-11-23'), ('e4', '1', '2026-11-23'), ('e7', '2', '2026-12-07')) as v (who, project, starts) loop
    perform pg_temp.done(pg_temp.as_admin(format(
      $q$ select public.invite_crew_member(%L, %L, %L, 'Crew member', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', %L) $q$,
      '76000000-0000-4000-8000-0000000000' || v_crew.who, '67000000-0000-4000-8000-00000000000' || v_crew.project,
      '+2332009005' || right(v_crew.who, 1) || right(v_crew.who, 1), v_mason, v_crew.starts)));
    perform pg_temp.done(pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || v_crew.who)::uuid,
      format($q$ select public.confirm_crew_invite(%L) $q$, '76000000-0000-4000-8000-0000000000' || v_crew.who)));
  end loop;
end
$$;
create temporary table ct on commit drop as
select
  (select id from public.contracts where crew_invite_id = '76000000-0000-4000-8000-0000000000e2') as ama,
  (select id from public.contracts where crew_invite_id = '76000000-0000-4000-8000-0000000000e3') as kojo,
  (select id from public.contracts where crew_invite_id = '76000000-0000-4000-8000-0000000000e4') as esi;
insert into public.consents (profile_id, kind, version)
select p, k::public.consent_kind, 1
from unnest(array['00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e4']::uuid[]) p,
     unnest(array['location_at_check_in', 'site_photos']) k;
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';

-- 1. The lenient first week, per project (the owner's answer of 24 Nov 2026).
update public.settings set value = 'null' where key = 'lenient_week_start';
select is(
  array[
    private.lenient_week_on('67000000-0000-4000-8000-000000000001', '2026-11-23'),
    private.lenient_week_on('67000000-0000-4000-8000-000000000001', '2026-11-29'),
    private.lenient_week_on('67000000-0000-4000-8000-000000000001', '2026-11-30'),
    private.lenient_week_on('67000000-0000-4000-8000-000000000002', '2026-11-30'),
    private.lenient_week_on('67000000-0000-4000-8000-000000000002', '2026-12-07')
  ],
  array[true, true, false, false, true],
  'each project has its own first 7 days, from its first contract''s start'
);
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';
select is(private.lenient_week_on('67000000-0000-4000-8000-000000000002', '2026-12-07'), false, 'the owner''s date, when set, holds for every project');

-- 2. Sent at once, by uptime and by the phone's own clock: uptime stops while the phone sleeps.
select is(
  private.rule_sent_online(row('2026-11-23 08:00+00', '2026-11-23 11:00+00', null, 1000000, 1060000, '2026-11-23 11:00+00', null, null, null)::private.capture_times),
  false,
  'a phone that slept 3 hours in a pocket, its uptime moving 60 s, didn''t send at once'
);
select is(
  private.rule_sent_online(row('2026-11-23 08:00+00', '2026-11-23 08:01+00', null, 1000000, 1060000, '2026-11-23 08:01+00', null, null, null)::private.capture_times),
  true,
  'one sent a minute after capture, by both clocks, did'
);
select is(
  'online_mismatch' = any (private.capture_time_flags(row('2026-11-23 08:00+00', '2026-11-23 11:00+00', null, 1000000, 1060000, '2026-11-23 11:00+00', null, null, null)::private.capture_times, null)),
  false,
  'so the honest capture that slept isn''t held as online_mismatch'
);
select is(
  'clock_out' = any (private.capture_time_flags(row('2026-11-23 08:00+00', '2026-11-23 11:00:30+00', null, 1000000, 1030000, '2026-11-23 08:00:30+00', null, null, null)::private.capture_times, null)),
  true,
  'a clock 3 hours slow, sent at once, is still held for its clock'
);

-- 3. Monday 23 November: Ama checks in, proposes "Front wall" and begins its reference photo, which
-- never finishes uploading. A new reference takes its place.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('e2', '88000000-0000-4000-8000-000000000001', (select ama from ct), '2026-11-23 07:05+00'));
  perform pg_temp.done(pg_temp.as_person('e1', '2026-11-23 07:06+00', format(
    $q$ select public.set_site_lead('67000000-0000-4000-8000-000000000001', null, 'c6000000-0000-4000-8000-000000000001', %L) $q$, (select ama from ct))));
  perform pg_temp.done(pg_temp.as_person('e2', '2026-11-23 07:10+00',
    $q$ select public.propose_photo_spot('96000000-0000-4000-8000-000000000001', '67000000-0000-4000-8000-000000000001', 'Front wall') $q$));
  perform pg_temp.done(pg_temp.begin_reference('e2', 'a8000000-0000-4000-8000-000000000001', '96000000-0000-4000-8000-000000000001', '2026-11-23 07:15+00'));
end
$$;
select is(
  (select e ->> 'reference_waiting'
   from jsonb_array_elements(pg_temp.read_as('e2', '2026-11-23 07:20+00',
          format($q$ select public.contract_overview(%L) $q$, (select ama from ct))) -> 'site_lead' -> 'spots') e
   where e ->> 'spot_id' = '96000000-0000-4000-8000-000000000001'),
  'false',
  'a reference that never uploaded doesn''t count as waiting for the client'
);
select is(pg_temp.begin_reference('e2', 'a8000000-0000-4000-8000-000000000002', '96000000-0000-4000-8000-000000000001', '2026-11-23 07:30+00'),
  'ok 1', 'a reference whose photo never uploaded gives way to a new one');
select is(
  (select count(*) from public.photos where id = 'a8000000-0000-4000-8000-000000000001')
    + (select count(*) from public.photo_spot_references where photo_id = 'a8000000-0000-4000-8000-000000000001'),
  0::bigint,
  'and the stale reference and its photo row are gone'
);
select is(
  (select count(*) from private.storage_deletions where reason = 'reference_replaced' and name like '%a8000000-0000-4000-8000-000000000001%'),
  1::bigint,
  'its file is marked for deletion before it ever reached Storage, in case an upload was on its way'
);
select is(pg_temp.begin_reference('e2', 'a8000000-0000-4000-8000-000000000003', '96000000-0000-4000-8000-000000000001', '2026-11-23 07:31+00'),
  'ok 1', 'a new one is begun the same way while the last is still uploading');
do $$
begin
  perform pg_temp.stored('a8000000-0000-4000-8000-000000000003');
  perform pg_temp.done(pg_temp.complete('e2', 'a8000000-0000-4000-8000-000000000003', 11000, '2026-11-23 07:31:10+00', '2026-11-23 07:31:10+00'));
end
$$;
select is(pg_temp.begin_reference('e2', 'a8000000-0000-4000-8000-000000000004', '96000000-0000-4000-8000-000000000001', '2026-11-23 07:32+00'),
  'spot_reference_waiting', 'one that uploaded still waits for the client, one at a time');
do $$
begin
  perform pg_temp.done(pg_temp.as_person('e1', '2026-11-23 07:40+00',
    $q$ select public.approve_photo_spot('96000000-0000-4000-8000-000000000001', 'proposed', 'c6000000-0000-4000-8000-000000000002') $q$));
  -- Ama proposes the pin at the approximate point, which the client hasn't confirmed yet.
  perform pg_temp.done(pg_temp.as_person('e2', '2026-11-23 07:45+00', format(
    $q$ select public.propose_site_pin('67000000-0000-4000-8000-000000000001', 0, 'c6000000-0000-4000-8000-000000000003', %s, %s, 5, 4::smallint) $q$,
    (select extensions.st_y(approx_point::extensions.geometry) from public.projects where id = '67000000-0000-4000-8000-000000000001'),
    (select extensions.st_x(approx_point::extensions.geometry) from public.projects where id = '67000000-0000-4000-8000-000000000001'))));
  -- Kojo checks in and photographs the wall at 09:00; Esi's check-in reports a test location.
  perform pg_temp.done(pg_temp.check_in('e3', '89000000-0000-4000-8000-000000000001', (select kojo from ct), '2026-11-23 07:20+00'));
  perform pg_temp.done(pg_temp.check_in('e4', '8a000000-0000-4000-8000-000000000001', (select esi from ct), '2026-11-23 07:25+00', true));
  perform pg_temp.done(pg_temp.begin_photo('e3', 'a9000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001',
    '96000000-0000-4000-8000-000000000001', '2026-11-23 09:00+00', 100, '2026-11-23 09:00:05+00'));
  perform pg_temp.stored('a9000000-0000-4000-8000-000000000001');
  perform pg_temp.done(pg_temp.complete('e3', 'a9000000-0000-4000-8000-000000000001', 56010000, '2026-11-23 09:00:10+00', '2026-11-23 09:00:10+00'));
end
$$;

-- 4. A rejected photo is hidden from the client (section 14).
update public.photos set review_status = 'rejected' where id = 'a9000000-0000-4000-8000-000000000001';
select is(pg_temp.as_person('e1', '2026-11-23 10:00+00', $$ select * from public.photos where id = 'a9000000-0000-4000-8000-000000000001' $$),
  'ok 0', 'the client no longer reads a rejected photo''s row');
select is(pg_temp.as_person('e1', '2026-11-23 10:00+00', format($$ select * from storage.objects where bucket_id = 'site-photos' and name = %L $$,
    (select storage_path from public.photos where id = 'a9000000-0000-4000-8000-000000000001'))),
  'ok 0', 'nor its file');
select is(pg_temp.as_person('e3', '2026-11-23 10:00+00', $$ select * from public.photos where id = 'a9000000-0000-4000-8000-000000000001' $$),
  'ok 1', 'its worker still does');
update public.photos set review_status = 'none' where id = 'a9000000-0000-4000-8000-000000000001';
select is(pg_temp.as_person('e1', '2026-11-23 10:00+00', $$ select * from public.photos where id = 'a9000000-0000-4000-8000-000000000001' $$),
  'ok 1', 'and the client reads every photo that isn''t rejected');

-- 5. The admin's note reaches the worker only with a rejection.
update public.review_items
   set status = 'kept_flagged', decision_note = 'Kept: location app suspected.', decided_at = '2026-11-23 09:50+00', decided_by = '00000000-0000-4000-8000-0000000000e5'
 where check_in_id = '8a000000-0000-4000-8000-000000000001';
select is(
  pg_temp.read_as('e4', '2026-11-23 10:00+00', $q$ select jsonb_build_object('status', r.status, 'note', r.decision_note) from public.review_status('check_in', '8a000000-0000-4000-8000-000000000001') r $q$),
  jsonb_build_object('status', 'kept_flagged', 'note', null),
  'a note on a kept flag stays the admin''s'
);
update public.review_items set status = 'rejected', decision_note = 'Rejected: not at the site.'
 where check_in_id = '8a000000-0000-4000-8000-000000000001';
select is(
  pg_temp.read_as('e4', '2026-11-23 10:00+00', $q$ select jsonb_build_object('note', r.decision_note) from public.review_status('check_in', '8a000000-0000-4000-8000-000000000001') r $q$),
  jsonb_build_object('note', 'Rejected: not at the site.'),
  'with a rejection the worker reads why'
);
select is(
  pg_temp.read_as('e1', '2026-11-23 10:00+00', $q$ select jsonb_build_object('note', r.decision_note) from public.review_status('check_in', '8a000000-0000-4000-8000-000000000001') r $q$),
  jsonb_build_object('note', null),
  'and the client never does'
);
update public.review_items set status = 'open', decision_note = null, decided_at = null, decided_by = null
 where check_in_id = '8a000000-0000-4000-8000-000000000001';

-- 6. Every photo of a decided check-in rides along, including one completed while it stood accepted.
do $$
begin
  perform pg_temp.decide('8a000000-0000-4000-8000-000000000001', 'accepted', null);
  perform pg_temp.done(pg_temp.begin_photo('e4', 'aa000000-0000-4000-8000-000000000001', '8a000000-0000-4000-8000-000000000001',
    '96000000-0000-4000-8000-000000000001', '2026-11-23 10:30+00', 185, '2026-11-23 10:30:05+00'));
  perform pg_temp.stored('aa000000-0000-4000-8000-000000000001');
  perform pg_temp.done(pg_temp.complete('e4', 'aa000000-0000-4000-8000-000000000001', 61110000, '2026-11-23 10:30:10+00', '2026-11-23 10:30:10+00'));
end
$$;
select is((select review_status::text from public.photos where id = 'aa000000-0000-4000-8000-000000000001'), 'none',
  'a photo completed while its check-in stands accepted counts');
do $$ begin perform pg_temp.decide('8a000000-0000-4000-8000-000000000001', 'open', null); end $$;
select is((select review_status::text from public.photos where id = 'aa000000-0000-4000-8000-000000000001'), 'held',
  'reopening the check-in holds it again');
do $$ begin perform pg_temp.decide('8a000000-0000-4000-8000-000000000001', 'rejected', 'Not at the site.'); end $$;
select is((select review_status::text from public.photos where id = 'aa000000-0000-4000-8000-000000000001'), 'rejected',
  'and rejecting it rejects the photo too');

-- 7. A pending photo's file marked for deletion keeps it once the photo completes.
do $$
begin
  perform pg_temp.done(pg_temp.begin_photo('e3', 'a9000000-0000-4000-8000-000000000002', '89000000-0000-4000-8000-000000000001',
    '96000000-0000-4000-8000-000000000001', '2026-11-23 11:00+00', 220, '2026-11-23 11:00:05+00'));
  perform pg_temp.stored('a9000000-0000-4000-8000-000000000002');
  perform pg_temp.done(pg_temp.begin_photo('e3', 'a9000000-0000-4000-8000-000000000003', '89000000-0000-4000-8000-000000000001',
    '96000000-0000-4000-8000-000000000001', '2026-11-23 11:10+00', 230, '2026-11-23 11:10:05+00'));
  perform pg_temp.stored('a9000000-0000-4000-8000-000000000003');
end
$$;
insert into private.storage_deletions (bucket_id, name, reason, marked_at)
select 'site-photos', storage_path, 'photo_pending', '2026-11-23 11:20+00' from public.photos where id = 'a9000000-0000-4000-8000-000000000002';
insert into private.storage_deletions (bucket_id, name, reason, marked_at, claim_id, claimed_until)
select 'site-photos', storage_path, 'photo_pending', '2026-11-23 11:20+00', 'cf000000-0000-4000-8000-000000000001', '2026-11-23 11:31+00'
from public.photos where id = 'a9000000-0000-4000-8000-000000000003';
select is(pg_temp.complete('e3', 'a9000000-0000-4000-8000-000000000002', 63210000, '2026-11-23 11:30+00', '2026-11-23 11:30+00'),
  'ok 1', 'a photo whose file was marked, but not yet claimed, completes');
select is((select count(*) from private.storage_deletions d join public.photos f on f.storage_path = d.name where f.id = 'a9000000-0000-4000-8000-000000000002'),
  0::bigint, 'and its mark is withdrawn, so the file stays');
select is(pg_temp.complete('e3', 'a9000000-0000-4000-8000-000000000003', 63810000, '2026-11-23 11:30+00', '2026-11-23 11:30+00'),
  'photo_object_missing', 'while the sweep holds the mark, the photo goes back to upload');
-- The sweep's claim lets a mark go when its photo completed meanwhile.
update private.storage_deletions set claim_id = null, claimed_until = null
 where name = (select storage_path from public.photos where id = 'a9000000-0000-4000-8000-000000000003');
update public.photos set upload_status = 'complete', completed_at = '2026-11-23 11:32+00' where id = 'a9000000-0000-4000-8000-000000000003';
select is(pg_temp.run_as('service_role', null, format($$ select * from public.claim_storage_deletions('cf000000-0000-4000-8000-000000000002', 10) where name = %L $$,
    (select storage_path from public.photos where id = 'a9000000-0000-4000-8000-000000000003'))),
  'ok 0', 'the sweep claims no file of a photo that completed after it was marked');

-- 8. The site lead's commands refuse while their check-in is held for a test location.
update public.check_ins set out_kind = 'auto_end_of_hours', out_device_at = '2026-11-23 16:00+00', out_received_at = '2026-11-23 16:02+00'
 where id = '88000000-0000-4000-8000-000000000001';
do $$ begin perform pg_temp.done(pg_temp.check_in('e2', '88000000-0000-4000-8000-000000000002', (select ama from ct), '2026-11-24 07:05+00', true)); end $$;
select is(pg_temp.as_person('e2', '2026-11-24 07:10+00',
    $$ select public.propose_photo_spot('96000000-0000-4000-8000-000000000002', '67000000-0000-4000-8000-000000000001', 'Gate') $$),
  'site_lead_check_in_held', 'a site lead checked in with a test location can''t set up the site');
do $$ begin perform pg_temp.decide('88000000-0000-4000-8000-000000000002', 'rejected', 'Not at the site.'); end $$;
select is(pg_temp.as_person('e2', '2026-11-24 07:12+00',
    $$ select public.propose_photo_spot('96000000-0000-4000-8000-000000000002', '67000000-0000-4000-8000-000000000001', 'Gate') $$),
  'site_lead_check_in_held', 'nor once the admin rejects that check-in');
do $$
begin
  perform pg_temp.decide('88000000-0000-4000-8000-000000000002', 'open', null);
  perform pg_temp.decide('88000000-0000-4000-8000-000000000002', 'kept_flagged', 'Kept, flagged.');
end
$$;
select is(pg_temp.as_person('e2', '2026-11-24 07:14+00',
    $$ select public.propose_photo_spot('96000000-0000-4000-8000-000000000002', '67000000-0000-4000-8000-000000000001', 'Gate') $$),
  'site_lead_check_in_held', 'nor when the admin keeps it flagged');
do $$
begin
  perform pg_temp.decide('88000000-0000-4000-8000-000000000002', 'open', null);
  perform pg_temp.decide('88000000-0000-4000-8000-000000000002', 'accepted', null);
end
$$;
select is(pg_temp.as_person('e2', '2026-11-24 07:16+00',
    $$ select public.propose_photo_spot('96000000-0000-4000-8000-000000000002', '67000000-0000-4000-8000-000000000001', 'Gate') $$),
  'ok 1', 'only the admin''s acceptance lets the site lead set up the site');
-- Held again, for section 10.
do $$ begin perform pg_temp.decide('88000000-0000-4000-8000-000000000002', 'open', null); end $$;

-- 9. The client sees how far the pin is from where the rest of the crew checks in. Esi's Monday
-- check-in was rejected above, so it doesn't count; her Tuesday one does.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('e3', '89000000-0000-4000-8000-000000000002', (select kojo from ct), '2026-11-24 07:20+00'));
  perform pg_temp.done(pg_temp.check_in('e4', '8a000000-0000-4000-8000-000000000004', (select esi from ct), '2026-11-24 07:22+00'));
end
$$;
select is(
  (select row(v -> 'crew_cluster' ->> 'distance_m', v -> 'crew_cluster' ->> 'check_ins', v -> 'crew_cluster' ->> 'people')::text
   from (select pg_temp.read_as('e1', '2026-11-24 08:00+00', $q$ select public.site_pin_review('67000000-0000-4000-8000-000000000001') $q$) as v) s),
  row('0', '3', '2')::text,
  'three check-ins by Kojo and Esi, not the site lead, cluster 0 m from the proposed pin'
);
-- Kojo's Wednesday check-in reports a test location, so it's held and doesn't count.
do $$ begin perform pg_temp.done(pg_temp.check_in('e3', '89000000-0000-4000-8000-000000000003', (select kojo from ct), '2026-11-25 06:50+00', true)); end $$;
select is(
  (select row(v -> 'crew_cluster' ->> 'check_ins', v -> 'crew_cluster' ->> 'people')::text
   from (select pg_temp.read_as('e1', '2026-11-25 06:55+00', $q$ select public.site_pin_review('67000000-0000-4000-8000-000000000001') $q$) as v) s),
  row('3', '2')::text,
  'a check-in held for review doesn''t count'
);
-- The client makes Esi the site lead: Ama, who proposed the pin, is still the one left out.
do $$
begin
  perform pg_temp.done(pg_temp.as_person('e1', '2026-11-25 06:56+00', format(
    $q$ select public.set_site_lead('67000000-0000-4000-8000-000000000001', %L, 'c6000000-0000-4000-8000-000000000005', %L) $q$, (select ama from ct), (select esi from ct))));
end
$$;
select is(
  (select row(v -> 'crew_cluster' ->> 'check_ins', v -> 'crew_cluster' ->> 'people')::text
   from (select pg_temp.read_as('e1', '2026-11-25 06:57+00', $q$ select public.site_pin_review('67000000-0000-4000-8000-000000000001') $q$) as v) s),
  row('3', '2')::text,
  'whoever proposed the pin is left out, not whoever leads the site now'
);

-- 10. A photo of a held check-in shows the admin its own flags. Ama, held for a test location on
-- Tuesday, photographs the wall at 15:00 and sends it on Wednesday morning, so the photo is late.
do $$
begin
  perform pg_temp.done(pg_temp.as_person('e2', '2026-11-25 07:00+00', format(
    $q$ select * from public.begin_photo('ab000000-0000-4000-8000-000000000001', '88000000-0000-4000-8000-000000000002', '96000000-0000-4000-8000-000000000001',
          '2026-11-24 15:00+00', 78500000, null, null, null, 180000, %L, 1600::smallint, 1200::smallint, null) $q$, repeat('b', 64))));
  perform pg_temp.stored('ab000000-0000-4000-8000-000000000001');
  perform pg_temp.done(pg_temp.complete('e2', 'ab000000-0000-4000-8000-000000000001', 136100000, '2026-11-25 07:00:10+00', '2026-11-25 07:00:10+00'));
end
$$;
select is((select count(*) from public.review_items where photo_id = 'ab000000-0000-4000-8000-000000000001'), 0::bigint,
  'the photo rides with its held check-in, with no review item of its own');
select is(
  (select 'late' = any (array(select jsonb_array_elements_text(e -> 'flags')))
   from public.review_items r, jsonb_array_elements(private.review_capture(r) -> 'photos') e
   where r.check_in_id = '88000000-0000-4000-8000-000000000002' and e ->> 'id' = 'ab000000-0000-4000-8000-000000000001'),
  true,
  'and the check-in''s review shows the admin that photo''s own flags'
);

-- 11. A contract's end stops its open check-in; a capture made before the end, arriving after, is
-- taken and held for the admin. Esi checks in on Wednesday at 07:10; the contract ends at 10:00.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('e4', '8a000000-0000-4000-8000-000000000005', (select esi from ct), '2026-11-25 07:10+00'));
  perform set_config('app.now', '2026-11-25 10:00+00', true);
  perform pg_temp.done(pg_temp.as_admin(format($q$ select public.end_contract(%L, 'completed', 'The block work is done.') $q$, (select esi from ct))));
end
$$;
select is(
  (select row(out_device_at, photo_window_ends_at)::text from public.check_ins where id = '8a000000-0000-4000-8000-000000000005'),
  row('2026-11-25 10:00+00'::timestamptz, '2026-11-25 10:00+00'::timestamptz)::text,
  'the check-in open when the contract ended stops at its end, and so does its photo window'
);
update public.contracts set ended_at = '2026-11-25 12:00+00' where id = (select esi from ct);
select is(pg_temp.check_in('e4', '8a000000-0000-4000-8000-000000000002', (select esi from ct), '2026-11-25 07:30+00'),
  'ok 1', 'a check-in made before the contract ended is taken when it arrives after');
select is(
  (select row(i.review_status, i.photo_window_ends_at, r.reasons)::text
   from public.check_ins i join public.review_items r on r.check_in_id = i.id where i.id = '8a000000-0000-4000-8000-000000000002'),
  row('held'::public.capture_review_status, '2026-11-25 12:00+00'::timestamptz, array['after_contract_end'])::text,
  'held for the admin, with its window stopping at the end'
);
select is(pg_temp.check_in('e4', '8a000000-0000-4000-8000-000000000003', (select esi from ct), '2026-11-26 07:30+00'),
  'contract_not_live', 'one made after the end is refused');
-- A photo taken at 09:30 during the check-in that ended at 10:00, begun only at 13:00.
do $$
begin
  perform pg_temp.done(pg_temp.begin_photo('e4', 'ac000000-0000-4000-8000-000000000001', '8a000000-0000-4000-8000-000000000005',
    '96000000-0000-4000-8000-000000000001', '2026-11-25 09:30+00', 140, '2026-11-25 13:00+00'));
  perform pg_temp.stored('ac000000-0000-4000-8000-000000000001');
  perform pg_temp.done(pg_temp.complete('e4', 'ac000000-0000-4000-8000-000000000001', 71010000, '2026-11-25 13:00:10+00', '2026-11-25 13:00:10+00'));
end
$$;
select is((select 'after_contract_end' = any (r.reasons) from public.review_items r where r.photo_id = 'ac000000-0000-4000-8000-000000000001'), true,
  'a photo begun after its contract ended is held for the admin too');

select * from finish();
rollback;
