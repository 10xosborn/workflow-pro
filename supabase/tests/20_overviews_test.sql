-- One read per busy screen (supabase/migrations/20261121090500_overviews.sql; P3 build sheet, step 3;
-- CEO-21): project_overview() for the client's project screen and contract_overview() for the
-- worker's active contract.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000d5', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

create function pg_temp.as_person(p_who text, p_now text, p_sql text) returns text
language plpgsql
as $$
begin
  perform set_config('app.now', p_now, true);
  return pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || p_who)::uuid, p_sql);
end;
$$;

create function pg_temp.done(p_result text) returns void
language plpgsql
as $$
begin
  if p_result is distinct from 'ok 1' then
    raise exception 'a setup step answered %', p_result;
  end if;
end;
$$;

-- An overview as a signed-in person would read it, with the server's clock at p_now.
create function pg_temp.project_view(p_who text, p_now text, p_day date default null) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
begin
  perform set_config('app.now', p_now, true);
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', '00000000-0000-4000-8000-0000000000' || p_who, 'aal', 'aal1')::text, true);
  set local role authenticated;
  v := public.project_overview('66000000-0000-4000-8000-000000000001', p_day);
  reset role;
  return v;
end;
$$;
create function pg_temp.contract_view(p_who text, p_now text, p_contract uuid) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
begin
  perform set_config('app.now', p_now, true);
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', '00000000-0000-4000-8000-0000000000' || p_who, 'aal', 'aal1')::text, true);
  set local role authenticated;
  v := public.contract_overview(p_contract);
  reset role;
  return v;
end;
$$;

-- A check-in at the project's approximate point, sent at once.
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

create function pg_temp.stored(p_photo text) returns void
language sql
as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  select 'site-photos', f.storage_path, c.worker_id::text, jsonb_build_object('size', f.bytes, 'mimetype', 'image/jpeg')
  from public.photos f join public.contracts c on c.id = f.contract_id
  where f.id = p_photo::uuid
$$;

-- The people: d1 the client (owner of project P), d2 Kwame (P's site lead), d3 Kofi (crew on P),
-- d6 another client, d5 the platform admin. Both crew members work Monday to Friday, 07:00 to 16:00,
-- from Monday 23 November.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000d1', '233200900411', now()),
  ('00000000-0000-4000-8000-0000000000d2', '233200900422', now()),
  ('00000000-0000-4000-8000-0000000000d3', '233200900433', now()),
  ('00000000-0000-4000-8000-0000000000d6', '233200900466', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000d5', 'admin20@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Client ' || right(id::text, 2)
 where id in ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000d6');
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000d3');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000d5');
do $$
declare
  v_place uuid := (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1);
  v_mason uuid := (select id from public.trades where slug = 'mason');
  v_crew record;
begin
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000d1', format(
    $q$ select public.create_project('66000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000d6', format(
    $q$ select public.create_project('66000000-0000-4000-8000-000000000002', 'Shop at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('66000000-0000-4000-8000-000000000001', true) $q$));
  for v_crew in select * from (values ('d2', 'Kwame'), ('d3', 'Kofi')) as v (who, name) loop
    perform pg_temp.done(pg_temp.as_admin(format(
      $q$ select public.invite_crew_member(%L, '66000000-0000-4000-8000-000000000001', %L, %L, %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
      '75000000-0000-4000-8000-0000000000' || v_crew.who, '+2332009004' || right(v_crew.who, 1) || right(v_crew.who, 1), v_crew.name, v_mason)));
    perform pg_temp.done(pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || v_crew.who)::uuid,
      format($q$ select public.confirm_crew_invite(%L) $q$, '75000000-0000-4000-8000-0000000000' || v_crew.who)));
  end loop;
end
$$;
create temporary table ct on commit drop as
select
  (select id from public.contracts where crew_invite_id = '75000000-0000-4000-8000-0000000000d2') as w,
  (select id from public.contracts where crew_invite_id = '75000000-0000-4000-8000-0000000000d3') as x;
insert into public.consents (profile_id, kind, version)
select p, k::public.consent_kind, 1
from unnest(array['00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000d3']::uuid[]) p,
     unnest(array['location_at_check_in', 'site_photos']) k;
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';

-- Monday: Kwame checks in, is made site lead, proposes "Front wall" and the pin; the client
-- approves both. Kofi checks in at 07:20, before the pin, and photographs the wall at 09:00.
do $$
declare
  v_point extensions.geography := (select approx_point from public.projects where id = '66000000-0000-4000-8000-000000000001');
begin
  perform pg_temp.done(pg_temp.check_in('d2', '86000000-0000-4000-8000-000000000001', (select w from ct), '2026-11-23 07:05+00'));
  perform pg_temp.done(pg_temp.as_person('d1', '2026-11-23 07:06+00', format(
    $q$ select public.set_site_lead('66000000-0000-4000-8000-000000000001', null, 'c5000000-0000-4000-8000-000000000001', %L) $q$, (select w from ct))));
  perform pg_temp.done(pg_temp.as_person('d2', '2026-11-23 07:10+00',
    $q$ select public.propose_photo_spot('95000000-0000-4000-8000-000000000001', '66000000-0000-4000-8000-000000000001', 'Front wall') $q$));
  perform pg_temp.done(pg_temp.as_person('d2', '2026-11-23 07:15+00',
    $q$ select * from public.begin_reference_photo('a6000000-0000-4000-8000-000000000001', '95000000-0000-4000-8000-000000000001', '2026-11-23 07:15+00', 1000, null, null, null, 180000, repeat('c', 64), 1600::smallint, 1200::smallint) $q$));
  perform pg_temp.stored('a6000000-0000-4000-8000-000000000001');
  perform pg_temp.done(pg_temp.as_person('d2', '2026-11-23 07:15:10+00',
    $q$ select * from public.complete_photo('a6000000-0000-4000-8000-000000000001', 11000, '2026-11-23 07:15:10+00') $q$));
  perform pg_temp.done(pg_temp.as_person('d1', '2026-11-23 07:16+00',
    $q$ select public.approve_photo_spot('95000000-0000-4000-8000-000000000001', 'proposed', 'c5000000-0000-4000-8000-000000000002') $q$));
  perform pg_temp.done(pg_temp.check_in('d3', '87000000-0000-4000-8000-000000000001', (select x from ct), '2026-11-23 07:20+00'));
  perform pg_temp.done(pg_temp.as_person('d2', '2026-11-23 07:30+00', format(
    $q$ select public.propose_site_pin('66000000-0000-4000-8000-000000000001', 0, 'c5000000-0000-4000-8000-000000000003', %s, %s, 5, 4::smallint) $q$,
    extensions.st_y(v_point::extensions.geometry), extensions.st_x(v_point::extensions.geometry))));
  perform pg_temp.done(pg_temp.as_person('d1', '2026-11-23 07:35+00',
    $q$ select public.confirm_site_pin('66000000-0000-4000-8000-000000000001', 1, 'c5000000-0000-4000-8000-000000000004') $q$));
  perform pg_temp.done(pg_temp.as_person('d3', '2026-11-23 09:00:05+00', format(
    $q$ select * from public.begin_photo('a7000000-0000-4000-8000-000000000001', '87000000-0000-4000-8000-000000000001', '95000000-0000-4000-8000-000000000001',
          '2026-11-23 09:00+00', 56000000, null, null, null, 180000, %L, 1600::smallint, 1200::smallint, null) $q$, repeat('b', 64))));
  perform pg_temp.stored('a7000000-0000-4000-8000-000000000001');
  perform pg_temp.done(pg_temp.as_person('d3', '2026-11-23 09:00:10+00',
    $q$ select * from public.complete_photo('a7000000-0000-4000-8000-000000000001', 56010000, '2026-11-23 09:00:10+00') $q$));
end
$$;

-- 1. Who reads the project overview: its organisation and the admin.
select is(pg_temp.as_person('d3', '2026-11-23 09:30+00', $$ select public.project_overview('66000000-0000-4000-8000-000000000001', null) $$),
  'project_missing', 'a crew member reads no project overview: their own contract has its own');
select is(pg_temp.as_person('d6', '2026-11-23 09:30+00', $$ select public.project_overview('66000000-0000-4000-8000-000000000001', null) $$),
  'project_missing', 'nor does another client');
select is(pg_temp.as_admin($$ select public.project_overview('66000000-0000-4000-8000-000000000001', '2026-11-23') $$), 'ok 1', 'the admin does');

-- 2. Monday at 09:30, from the client's side.
create temporary table monday on commit drop as select pg_temp.project_view('d1', '2026-11-23 09:30+00') as v;
select is(
  (select row(v ->> 'day', v ->> 'day_kind', v ->> 'work_starts_at')::text from monday),
  row('2026-11-23', 'today', '07:00:00')::text,
  'once the working hours have begun, the overview shows today'
);
select is(
  array(select (e ->> 'name') || ' ' || (e ->> 'state') || ' ' || (e ->> 'in_since') || ' ' || (e ->> 'is_site_lead')
        from monday, jsonb_array_elements(v -> 'crew') e order by e ->> 'name'),
  array['Kofi in 2026-11-23T07:20:00+00:00 false', 'Kwame in 2026-11-23T07:05:00+00:00 true'],
  'who''s on site: both in, with when, and the site lead marked'
);
select is(
  (select row(e ->> 'name', e -> 'reference' ->> 'photo_id', e -> 'photo' ->> 'photo_id', e -> 'photo' ->> 'state',
              e -> 'photo' ->> 'worker_name', e -> 'photo' -> 'check_in' ->> 'device_at', e -> 'photo' -> 'check_in' ->> 'pin_status')::text
   from monday, jsonb_array_elements(v -> 'spots') e),
  row('Front wall', 'a6000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', 'counts', 'Kofi',
      '2026-11-23T07:20:00+00:00', null::text)::text,
  'photos by spot: the reference and the day''s photo, with the check-in its place comes from, taken before any pin'
);
select is(
  (select row(v -> 'setup' ->> 'has_site_lead', v -> 'setup' ->> 'live_spots', v -> 'setup' ->> 'any_check_in',
              v -> 'waiting' ->> 'pin_proposed', jsonb_array_length(v -> 'waiting' -> 'spots'), v -> 'project' ->> 'site_pin_status')::text from monday),
  row('true', '1', 'true', 'false', 0, 'confirmed')::text,
  'setup is done, and nothing waits for the client'
);
select is(
  (select array_agg((e ->> 'day') || ' ' || (e ->> 'scheduled') || ' ' || (e ->> 'crew_checked_in') || '/' || (e ->> 'crew_scheduled')
                    || ' ' || (e ->> 'spots_photographed') || '/' || (e ->> 'spots_total') || ' ' || coalesce(e ->> 'gap', '-') || ' ' || (e ->> 'future')
                    order by e ->> 'day')
   from monday, jsonb_array_elements(v -> 'week') e where e ->> 'day' <= '2026-11-24'),
  array['2026-11-23 true 2/2 1/1 - false', '2026-11-24 true 0/2 0/1 - true'],
  'this week''s days: Monday with both in and 1 of 1 spots photographed; Tuesday still ahead'
);
select is(
  (select row(v ->> 'day', v ->> 'day_kind')::text from (select pg_temp.project_view('d1', '2026-11-23 06:30+00') as v) s),
  row('2026-11-23', 'today')::text,
  'before the first working day''s hours there is no last working day, so it shows today'
);
-- Kofi's own overview at 09:30, kept for section 4 (an overview reads the data as it is when read).
create temporary table kofi on commit drop as select pg_temp.contract_view('d3', '2026-11-23 09:30+00', (select x from ct)) as v;
-- Kwame proposes "Back wall" at 09:40: it waits for the client only once its reference is uploaded.
do $$
begin
  perform pg_temp.done(pg_temp.as_person('d2', '2026-11-23 09:40+00',
    $q$ select public.propose_photo_spot('95000000-0000-4000-8000-000000000002', '66000000-0000-4000-8000-000000000001', 'Back wall') $q$));
  perform pg_temp.done(pg_temp.as_person('d2', '2026-11-23 09:45+00',
    $q$ select * from public.begin_reference_photo('a6000000-0000-4000-8000-000000000002', '95000000-0000-4000-8000-000000000002', '2026-11-23 09:45+00', 2000, null, null, null, 180000, repeat('c', 64), 1600::smallint, 1200::smallint) $q$));
end
$$;
select is(
  (select jsonb_array_length(v -> 'waiting' -> 'spots') from (select pg_temp.project_view('d1', '2026-11-23 09:50+00') as v) s),
  0,
  'a proposed spot whose reference photo hasn''t uploaded doesn''t wait for the client yet'
);
do $$
begin
  perform pg_temp.stored('a6000000-0000-4000-8000-000000000002');
  perform pg_temp.done(pg_temp.as_person('d2', '2026-11-23 09:45:10+00',
    $q$ select * from public.complete_photo('a6000000-0000-4000-8000-000000000002', 12000, '2026-11-23 09:45:10+00') $q$));
end
$$;
select is(
  (select (v -> 'waiting' -> 'spots' -> 0 ->> 'name') || ' ' || (v -> 'waiting' -> 'spots' -> 0 ->> 'rebase')
   from (select pg_temp.project_view('d1', '2026-11-23 09:50+00') as v) s),
  'Back wall false',
  'once it has, the new spot waits for the client'
);

-- 3. The rest of the week. Kofi checked out at 16:00 and Kwame was checked out at the day's end;
-- on Tuesday Kofi's check-in reports a test location and is held, and Kwame doesn't come.
do $$
begin
  perform pg_temp.done(pg_temp.as_person('d3', '2026-11-23 16:00:02+00',
    $q$ select * from public.record_check_out('87000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000005', '2026-11-23 16:00+00') $q$));
end
$$;
update public.check_ins set out_kind = 'auto_end_of_hours', out_device_at = '2026-11-23 16:00+00', out_received_at = '2026-11-23 16:02+00'
 where id = '86000000-0000-4000-8000-000000000001';
select is(
  (select row(v ->> 'day', v ->> 'day_kind')::text from (select pg_temp.project_view('d1', '2026-11-24 06:30+00') as v) s),
  row('2026-11-23', 'last_working_day')::text,
  'on Tuesday before 07:00 it shows the last working day'
);
do $$ begin perform pg_temp.done(pg_temp.check_in('d3', '87000000-0000-4000-8000-000000000002', (select x from ct), '2026-11-24 07:10+00', true)); end $$;
create temporary table tuesday on commit drop as select pg_temp.project_view('d1', '2026-11-24 10:00+00') as v;
select is(
  array(select (e ->> 'name') || ' ' || (e ->> 'state') from tuesday, jsonb_array_elements(v -> 'crew') e order by e ->> 'name'),
  array['Kofi held', 'Kwame not_in'],
  'on Tuesday at 10:00: Kofi is being checked and Kwame is not in yet'
);
select is(
  (select array_agg((e ->> 'day') || ' ' || coalesce(e ->> 'gap', '-') || ' ' || (e ->> 'crew_held') order by e ->> 'day')
   from tuesday, jsonb_array_elements(v -> 'week') e where e ->> 'day' <= '2026-11-24'),
  array['2026-11-23 - 0', '2026-11-24 under_review 1'],
  'a day whose only check-in is held reads "Check-in under review"'
);
-- Kofi's Tuesday check-in closes at the end of the working day, as checkins_autoclose will close it (step 4).
update public.check_ins set out_kind = 'auto_end_of_hours', out_device_at = '2026-11-24 16:00+00', out_received_at = '2026-11-24 16:02+00'
 where id = '87000000-0000-4000-8000-000000000002';
select is(
  (select e ->> 'gap' from (select pg_temp.project_view('d1', '2026-11-25 10:00+00') as v) s, jsonb_array_elements(s.v -> 'week') e
   where e ->> 'day' = '2026-11-25'),
  'no_check_in',
  'a scheduled day with no check-in reads "No check-in received"'
);
select is(
  (select row(v ->> 'day', v ->> 'day_kind')::text from (select pg_temp.project_view('d1', '2026-11-28 10:00+00') as v) s),
  row('2026-11-27', 'last_working_day')::text,
  'on Saturday, which no contract works, it shows Friday'
);
select is(
  (select array_agg((e ->> 'name') || ' ' || (e ->> 'state') || ' ' || (e ->> 'out_at') order by e ->> 'name')
   from (select pg_temp.project_view('d1', '2026-11-28 10:00+00', '2026-11-23') as v) s, jsonb_array_elements(s.v -> 'crew') e),
  array['Kofi out 2026-11-23T16:00:00+00:00', 'Kwame out 2026-11-23T16:00:00+00:00'],
  'a chosen day shows that day: both checked out at 16:00 on Monday'
);

-- 4. The worker's active contract.
select is(pg_temp.as_person('d3', '2026-11-23 09:30+00', format($$ select public.contract_overview(%L) $$, (select w from ct))),
  'contract_missing', 'a crew member reads only their own contract''s overview');
select is(
  (select row(v -> 'check_in' ->> 'id', v ->> 'works_today', v ->> 'next_working_day', v -> 'consents' ->> 'location', v -> 'consents' ->> 'photos',
              v -> 'contract' ->> 'is_site_lead', v ->> 'site_lead')::text from kofi),
  row('87000000-0000-4000-8000-000000000001', 'true', '2026-11-24', 'true', 'true', 'false', null::text)::text,
  'Kofi''s contract on Monday: checked in, a working day, Tuesday next, both consents given, not the site lead'
);
select is(
  (select row(e ->> 'name', e -> 'reference' ->> 'photo_id', e -> 'overlay' ->> 'photo_id', e ->> 'taken_today')::text
   from kofi, jsonb_array_elements(v -> 'spots') e),
  row('Front wall', 'a6000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', 'true')::text,
  'the spot''s overlay is his own last photo since the reference, and it''s photographed today'
);
select is(
  (select row(v -> 'rules' -> 'pin' ->> 'status', v -> 'rules' -> 'pin' ->> 'method', v -> 'rules' ->> 'geofence_m',
              v -> 'rules' ->> 'accuracy_threshold_m', v -> 'rules' ->> 'lenient_week',
              round((v -> 'rules' -> 'pin' ->> 'lat')::numeric, 6) = round(extensions.st_y(p.site_point::extensions.geometry)::numeric, 6))::text
   from kofi, public.projects p where p.id = '66000000-0000-4000-8000-000000000001'),
  row('confirmed', 'gps', '50', '30', 'false', true)::text,
  'the check-in screen gets the confirmed pin, its 50 m ring and the 30 m accuracy limit'
);
select is(
  (select row(v -> 'site_lead' ->> 'pin_status', v -> 'site_lead' ->> 'capture_failed',
              (select array_agg((e.spot ->> 'name') || ' ' || (e.spot ->> 'status') order by e.n)
               from jsonb_array_elements(v -> 'site_lead' -> 'spots') with ordinality as e (spot, n)))::text
   from (select pg_temp.contract_view('d2', '2026-11-23 09:55+00', (select w from ct)) as v) s),
  row('confirmed', 'false', array['Front wall live', 'Back wall proposed'])::text,
  'the site lead''s overview carries their tasks: the pin and their spots, in order'
);
select is(
  (select row(v ->> 'check_in', v ->> 'works_today', v ->> 'next_working_day')::text
   from (select pg_temp.contract_view('d3', '2026-11-28 10:00+00', (select x from ct)) as v) s),
  row(null::text, 'false', '2026-11-30')::text,
  'on Saturday: no check-in to show, not a working day, Monday next'
);
-- A public holiday isn't a working day (section 9.4): Christmas falls on a Friday.
select is(
  (select v ->> 'next_working_day' from (select pg_temp.contract_view('d3', '2026-12-24 10:00+00', (select x from ct)) as v) s),
  '2026-12-28',
  'after Thursday 24 December, the next working day skips Christmas and Boxing Day and the weekend'
);
select is(
  (select count(*) from kofi, jsonb_each(v) e where e.key in ('flags', 'capture_flags')) + (select count(*) from kofi where v::text like '%clock_skew%'),
  0::bigint,
  'the worker''s overview carries no capture flags'
);
select is(
  (select count(*) from pg_indexes where schemaname = 'public' and tablename = 'photos' and indexname = 'photos_project_date_idx'),
  1::bigint,
  'a project''s photos for one day are indexed'
);

select * from finish();
rollback;
