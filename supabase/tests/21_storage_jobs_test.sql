-- Who may upload and read site photos, and the site record's jobs
-- (supabase/migrations/20261121090600_storage_jobs.sql; P3 build sheet, step 4). Uploads are rows in
-- storage.objects written as the signed-in person, as Storage writes them under their session.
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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000e5', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

create function pg_temp.as_person(p_who text, p_now text, p_sql text) returns text
language plpgsql
as $$
begin
  perform set_config('app.now', p_now, true);
  return pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || p_who)::uuid, p_sql);
end;
$$;

-- How many site-photos files at a path a person sees, with optional extra claims.
create function pg_temp.sees(p_who text, p_path text, p_claims jsonb default '{}') returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  perform set_config('request.jwt.claims', (jsonb_build_object('role', 'authenticated', 'sub', '00000000-0000-4000-8000-0000000000' || p_who, 'aal', 'aal1') || p_claims)::text, true);
  set local role authenticated;
  select count(*) into v_count from storage.objects o where o.bucket_id = 'site-photos' and o.name = p_path;
  reset role;
  return v_count;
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

-- A check-in at the project's approximate point, sent at once.
create function pg_temp.check_in(p_who text, p_id text, p_contract uuid, p_at text) returns text
language plpgsql
as $$
declare
  v_at timestamptz := p_at::timestamptz;
  v_point extensions.geography := (select p.approx_point from public.contracts c join public.projects p on p.id = c.project_id where c.id = p_contract);
begin
  return pg_temp.as_person(p_who, (v_at + interval '3 seconds')::text, format(
    $q$ select * from public.record_check_in(%L::uuid, %L::uuid, %L::timestamptz, %L::timestamptz, %L::float8, %L::float8, 6, false,
          50000000, 50003000, %L::timestamptz, %L::timestamptz, %L::timestamptz, 49400000, null) $q$,
    p_id, p_contract, v_at, v_at, extensions.st_y(v_point::extensions.geometry), extensions.st_x(v_point::extensions.geometry),
    v_at + interval '3 seconds', v_at - interval '10 minutes', v_at - interval '10 minutes'));
end;
$$;

-- begin_photo, sent at once after its capture, with the uptime its check-in's would give.
create function pg_temp.begin_photo(p_who text, p_id text, p_check_in text, p_spot text, p_at text, p_check_in_at text) returns text
language sql
as $$
  select pg_temp.as_person(p_who, (p_at::timestamptz + interval '5 seconds')::text, format(
    $q$ select * from public.begin_photo(%L::uuid, %L::uuid, %L::uuid, %L::timestamptz, %s, null, null, null, 180000, %L, 1600::smallint, 1200::smallint, null) $q$,
    p_id, p_check_in, p_spot, p_at,
    50000000 + (extract(epoch from p_at::timestamptz - p_check_in_at::timestamptz) * 1000)::bigint, repeat('b', 64)))
$$;

-- A file uploaded as a person: the row Storage writes under their session.
create function pg_temp.upload_as(p_who text, p_path text) returns text
language sql
as $$
  select pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || p_who)::uuid, format(
    $q$ insert into storage.objects (bucket_id, name, owner_id, metadata) values ('site-photos', %L, %L, '{"size": 180000, "mimetype": "image/jpeg"}') $q$,
    p_path, '00000000-0000-4000-8000-0000000000' || p_who))
$$;

create function pg_temp.path_of(p_photo text) returns text
language sql
as $$ select storage_path from public.photos where id = p_photo::uuid $$;

-- The people: e1 the client (owner of project P), e2 Kwame (P's site lead), e3 Kofi (crew on P), e6
-- another client (owner of project Q), e4 Yaw (crew on Q), e5 the platform admin.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000e1', '233200900511', now()),
  ('00000000-0000-4000-8000-0000000000e2', '233200900522', now()),
  ('00000000-0000-4000-8000-0000000000e3', '233200900533', now()),
  ('00000000-0000-4000-8000-0000000000e4', '233200900544', now()),
  ('00000000-0000-4000-8000-0000000000e6', '233200900566', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000e5', 'admin21@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Client ' || right(id::text, 2)
 where id in ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e6');
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e4');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000e5');
do $$
declare
  v_place uuid := (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1);
  v_mason uuid := (select id from public.trades where slug = 'mason');
  v_crew record;
begin
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000e1', format(
    $q$ select public.create_project('67000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000e6', format(
    $q$ select public.create_project('67000000-0000-4000-8000-000000000002', 'Shop at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('67000000-0000-4000-8000-000000000001', true) $q$));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('67000000-0000-4000-8000-000000000002', true) $q$));
  for v_crew in select * from (values ('e2', '1'), ('e3', '1'), ('e4', '2')) as v (who, project) loop
    perform pg_temp.done(pg_temp.as_admin(format(
      $q$ select public.invite_crew_member(%L, %L, %L, 'Crew member', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
      '76000000-0000-4000-8000-0000000000' || v_crew.who, '67000000-0000-4000-8000-00000000000' || v_crew.project,
      '+2332009005' || right(v_crew.who, 1) || right(v_crew.who, 1), v_mason)));
    perform pg_temp.done(pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || v_crew.who)::uuid,
      format($q$ select public.confirm_crew_invite(%L) $q$, '76000000-0000-4000-8000-0000000000' || v_crew.who)));
  end loop;
end
$$;
create temporary table ct on commit drop as
select
  (select id from public.contracts where crew_invite_id = '76000000-0000-4000-8000-0000000000e2') as w,
  (select id from public.contracts where crew_invite_id = '76000000-0000-4000-8000-0000000000e3') as x,
  (select id from public.contracts where crew_invite_id = '76000000-0000-4000-8000-0000000000e4') as y;
insert into public.consents (profile_id, kind, version)
select p, k::public.consent_kind, 1
from unnest(array['00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e4']::uuid[]) p,
     unnest(array['location_at_check_in', 'site_photos']) k;
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';

-- Monday: Kwame checks in, is made site lead and proposes "Front wall"; his reference photo is begun.
-- Kofi and Yaw check in; Kofi begins two photos of the wall once it's live.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('e2', '88000000-0000-4000-8000-000000000001', (select w from ct), '2026-11-23 07:05+00'));
  perform pg_temp.done(pg_temp.as_person('e1', '2026-11-23 07:06+00', format(
    $q$ select public.set_site_lead('67000000-0000-4000-8000-000000000001', null, 'c6000000-0000-4000-8000-000000000001', %L) $q$, (select w from ct))));
  perform pg_temp.done(pg_temp.as_person('e2', '2026-11-23 07:10+00',
    $q$ select public.propose_photo_spot('96000000-0000-4000-8000-000000000001', '67000000-0000-4000-8000-000000000001', 'Front wall') $q$));
  perform pg_temp.done(pg_temp.as_person('e2', '2026-11-23 07:15:05+00',
    $q$ select * from public.begin_reference_photo('a8000000-0000-4000-8000-000000000001', '96000000-0000-4000-8000-000000000001', '2026-11-23 07:15+00', 1000, null, null, null, 180000, repeat('c', 64), 1600::smallint, 1200::smallint) $q$));
end
$$;

-- 1. Uploads: only the worker whose photo row is waiting, at its path (section 8; SR-74).
select is(pg_temp.upload_as('e2', pg_temp.path_of('a8000000-0000-4000-8000-000000000001')), 'ok 1',
  'the site lead uploads the reference photo he began');
do $$
begin
  perform pg_temp.done(pg_temp.as_person('e2', '2026-11-23 07:15:10+00',
    $q$ select * from public.complete_photo('a8000000-0000-4000-8000-000000000001', 11000, '2026-11-23 07:15:10+00') $q$));
  perform pg_temp.done(pg_temp.as_person('e1', '2026-11-23 07:16+00',
    $q$ select public.approve_photo_spot('96000000-0000-4000-8000-000000000001', 'proposed', 'c6000000-0000-4000-8000-000000000002') $q$));
  perform pg_temp.done(pg_temp.check_in('e3', '89000000-0000-4000-8000-000000000001', (select x from ct), '2026-11-23 07:20+00'));
  perform pg_temp.done(pg_temp.check_in('e4', '8a000000-0000-4000-8000-000000000001', (select y from ct), '2026-11-23 07:20+00'));
  perform pg_temp.done(pg_temp.begin_photo('e3', 'a9000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001',
    '96000000-0000-4000-8000-000000000001', '2026-11-23 09:00+00', '2026-11-23 07:20+00'));
  perform pg_temp.done(pg_temp.begin_photo('e3', 'a9000000-0000-4000-8000-000000000002', '89000000-0000-4000-8000-000000000001',
    '96000000-0000-4000-8000-000000000001', '2026-11-23 09:30+00', '2026-11-23 07:20+00'));
end
$$;
select is(pg_temp.upload_as('e3', pg_temp.path_of('a9000000-0000-4000-8000-000000000001')), 'ok 1', 'a crew member uploads his own waiting photo');
select is(pg_temp.upload_as('e4', pg_temp.path_of('a9000000-0000-4000-8000-000000000002')), '42501', 'another project''s worker can''t upload to it');
select is(pg_temp.upload_as('e2', pg_temp.path_of('a9000000-0000-4000-8000-000000000002')), '42501', 'nor can another crew member on the same project');
select is(pg_temp.upload_as('e3', (select x from ct)::text || '/a9000000-0000-4000-8000-0000000000ff.jpg'), '42501',
  'a file with no photo row waiting for it is refused');
do $$
begin
  perform pg_temp.done(pg_temp.as_person('e3', '2026-11-23 09:00:10+00', format(
    $q$ select * from public.complete_photo('a9000000-0000-4000-8000-000000000001', %s, '2026-11-23 09:00:10+00') $q$, 50000000 + 6000000 + 10000)));
end
$$;
select is(pg_temp.upload_as('e3', pg_temp.path_of('a9000000-0000-4000-8000-000000000001')), '42501', 'once a photo is complete, nothing is uploaded at its path again');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000e3', format(
    $$ update storage.objects set metadata = '{"size": 1, "mimetype": "image/jpeg"}' where bucket_id = 'site-photos' and name = %L $$,
    pg_temp.path_of('a9000000-0000-4000-8000-000000000001'))),
  'ok 0', 'and no one changes a file through the API');

-- 2. Reads follow the photo rows' own rules (section 8; SR-14).
select is(
  array[
    pg_temp.sees('e3', pg_temp.path_of('a9000000-0000-4000-8000-000000000001')),
    pg_temp.sees('e1', pg_temp.path_of('a9000000-0000-4000-8000-000000000001')),
    pg_temp.sees('e2', pg_temp.path_of('a9000000-0000-4000-8000-000000000001')),
    pg_temp.sees('e4', pg_temp.path_of('a9000000-0000-4000-8000-000000000001'))
  ],
  array[1, 1, 0, 0]::bigint[],
  'a crew photo: its worker and the client read it; another crew member and another project''s worker don''t'
);
select is(
  array[
    pg_temp.sees('e5', pg_temp.path_of('a9000000-0000-4000-8000-000000000001'), '{"aal": "aal2", "wfp_admin": true}'),
    pg_temp.sees('e5', pg_temp.path_of('a9000000-0000-4000-8000-000000000001'), '{"wfp_admin": true}')
  ],
  array[1, 0]::bigint[],
  'the admin reads it with aal2 only'
);
select is(
  array[
    pg_temp.sees('e3', pg_temp.path_of('a8000000-0000-4000-8000-000000000001')),
    pg_temp.sees('e1', pg_temp.path_of('a8000000-0000-4000-8000-000000000001')),
    pg_temp.sees('e4', pg_temp.path_of('a8000000-0000-4000-8000-000000000001'))
  ],
  array[1, 1, 0]::bigint[],
  'a spot''s reference photo: every worker on the project and the client read it; another project''s worker doesn''t'
);

-- 3. checkins_autoclose (section 6; R3-44).
do $$ begin perform set_config('app.now', '2026-11-23 15:00+00', true); perform private.checkins_autoclose(); end $$;
select is((select count(*) from public.check_ins where out_kind is null and project_id in ('67000000-0000-4000-8000-000000000001', '67000000-0000-4000-8000-000000000002')), 3::bigint, 'before the end of the working day, every check-in stays open');
do $$ begin perform set_config('app.now', '2026-11-23 16:05+00', true); perform private.checkins_autoclose(); end $$;
select is(
  (select array_agg(row(out_kind, out_device_at, out_received_at)::text order by id) from public.check_ins
   where project_id in ('67000000-0000-4000-8000-000000000001', '67000000-0000-4000-8000-000000000002')),
  array_fill(row('auto_end_of_hours', '2026-11-23 16:00+00'::timestamptz, '2026-11-23 16:05+00'::timestamptz)::text, array[3]),
  'after it, each closes automatically at the end of the working day, received when the job ran'
);
select is(
  (select row(ok, counts ->> 'closed', counts ->> 'failed')::text from public.job_runs where job = 'checkins_autoclose' order by finished_at desc limit 1),
  row(true, '3', '0')::text,
  'and the job records what it did'
);
do $$ begin perform pg_temp.done(pg_temp.check_in('e3', '89000000-0000-4000-8000-000000000002', (select x from ct), '2026-11-23 17:00+00')); end $$;
do $$ begin perform set_config('app.now', '2026-11-24 05:01+00', true); perform private.checkins_autoclose(); end $$;
select is(
  (select row(out_kind, out_device_at)::text from public.check_ins where id = '89000000-0000-4000-8000-000000000002'),
  row('auto_12h', '2026-11-24 05:00+00'::timestamptz)::text,
  'a check-in after the working day closes 12 hours later'
);
-- A row the job can't close files an ops issue, and the others still close (section 6, Each row
-- on its own). The trigger stands in for any failure.
create function public.test_refuse_one_check_in() returns trigger
language plpgsql
as $$
begin
  if new.id = '89000000-0000-4000-8000-000000000003' then
    raise exception 'test failure';
  end if;
  return new;
end;
$$;
create trigger test_refuse_one_check_in before update on public.check_ins for each row execute function public.test_refuse_one_check_in();
do $$
begin
  perform pg_temp.done(pg_temp.check_in('e3', '89000000-0000-4000-8000-000000000003', (select x from ct), '2026-11-24 07:05+00'));
  perform pg_temp.done(pg_temp.check_in('e4', '8a000000-0000-4000-8000-000000000002', (select y from ct), '2026-11-24 07:05+00'));
end
$$;
do $$ begin perform set_config('app.now', '2026-11-24 16:05+00', true); perform private.checkins_autoclose(); end $$;
select is(
  (select array_agg(row(id, out_kind)::text order by id) from public.check_ins
   where id in ('89000000-0000-4000-8000-000000000003', '8a000000-0000-4000-8000-000000000002')),
  array[row('89000000-0000-4000-8000-000000000003'::uuid, null::public.check_out_kind)::text, row('8a000000-0000-4000-8000-000000000002'::uuid, 'auto_end_of_hours')::text],
  'a check-in the job can''t close stays open, and the next one still closes'
);
select is(
  (select row(source, ref, code, message)::text from public.ops_issues where source = 'checkins_autoclose'),
  row('checkins_autoclose', '89000000-0000-4000-8000-000000000003', 'P0001', null::text)::text,
  'the failure files an ops issue with the row''s id and the code, never the message'
);
select is(
  (select row(ok, error_code, counts ->> 'closed', counts ->> 'failed')::text from public.job_runs where job = 'checkins_autoclose' order by finished_at desc limit 1),
  row(false, 'row_failed', '1', '1')::text,
  'and the run records the failure'
);
drop trigger test_refuse_one_check_in on public.check_ins;
do $$ begin perform set_config('app.now', '2026-11-24 16:10+00', true); perform private.checkins_autoclose(); end $$;
select is(
  (select row(out_kind, out_device_at)::text from public.check_ins where id = '89000000-0000-4000-8000-000000000003'),
  row('auto_end_of_hours', '2026-11-24 16:00+00'::timestamptz)::text,
  'once the cause is gone, the next run closes it at its own end of day'
);

-- 4. photos_pending_cleanup (section 6; CEO-18; ENG-8). Kofi's second photo was begun on Monday at
-- 09:30 and never uploaded; a third is uploaded but never completed; Kwame begins a reference photo
-- for "Back wall" and never uploads it.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('e2', '88000000-0000-4000-8000-000000000002', (select w from ct), '2026-11-25 07:05+00'));
  perform pg_temp.done(pg_temp.as_person('e2', '2026-11-25 07:10+00',
    $q$ select public.propose_photo_spot('96000000-0000-4000-8000-000000000002', '67000000-0000-4000-8000-000000000001', 'Back wall') $q$));
  perform pg_temp.done(pg_temp.as_person('e2', '2026-11-25 07:15:05+00',
    $q$ select * from public.begin_reference_photo('a8000000-0000-4000-8000-000000000002', '96000000-0000-4000-8000-000000000002', '2026-11-25 07:15+00', 1000, null, null, null, 180000, repeat('c', 64), 1600::smallint, 1200::smallint) $q$));
  perform pg_temp.done(pg_temp.check_in('e3', '89000000-0000-4000-8000-000000000004', (select x from ct), '2026-11-25 07:20+00'));
  perform pg_temp.done(pg_temp.begin_photo('e3', 'a9000000-0000-4000-8000-000000000003', '89000000-0000-4000-8000-000000000004',
    '96000000-0000-4000-8000-000000000001', '2026-11-25 09:00+00', '2026-11-25 07:20+00'));
  perform pg_temp.done(pg_temp.upload_as('e3', pg_temp.path_of('a9000000-0000-4000-8000-000000000003')));
end
$$;
do $$ begin perform set_config('app.now', '2026-12-07 09:30+00', true); perform private.photos_pending_cleanup(); end $$;
select is((select count(*) from public.photos where id = 'a9000000-0000-4000-8000-000000000002'), 1::bigint,
  'a photo pending 13 days and 23 hours stays');
do $$ begin perform set_config('app.now', '2026-12-07 09:31+00', true); perform private.photos_pending_cleanup(); end $$;
select is((select count(*) from public.photos where id = 'a9000000-0000-4000-8000-000000000002'), 0::bigint,
  'once pending 14 days with no file uploaded, it goes');
do $$ begin perform set_config('app.now', '2026-12-09 09:01+00', true); perform private.photos_pending_cleanup(); end $$;
select is(
  (select row(
     (select count(*) from public.photos where id = 'a9000000-0000-4000-8000-000000000003'),
     (select reason from private.storage_deletions where name = pg_temp.path_of('a9000000-0000-4000-8000-000000000003')),
     (select count(*) from storage.objects where bucket_id = 'site-photos' and name = pg_temp.path_of('a9000000-0000-4000-8000-000000000003')))::text),
  row(1::bigint, 'photo_pending', 1::bigint)::text,
  'one with a file uploaded has the file marked for storage-sweep, which SQL never deletes, and stays meanwhile'
);
select is(
  (select row(
     (select count(*) from public.photos where id = 'a8000000-0000-4000-8000-000000000002'),
     (select count(*) from public.photo_spot_references where spot_id = '96000000-0000-4000-8000-000000000002'))::text),
  row(0::bigint, 0::bigint)::text,
  'a reference photo never uploaded goes with its waiting reference, so the site lead can take another'
);
-- storage-sweep deletes the file through the Storage API and records it (step 4's function, stood in for).
do $$
declare
  v_path text := (select storage_path from public.photos where id = 'a9000000-0000-4000-8000-000000000003');
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'site-photos' and name = v_path;
  perform set_config('storage.allow_delete_query', 'false', true);
  update private.storage_deletions set deleted_at = '2026-12-09 09:15+00' where name = v_path;
end
$$;
do $$ begin perform set_config('app.now', '2026-12-10 02:45+00', true); perform private.photos_pending_cleanup(); end $$;
select is((select count(*) from public.photos where id = 'a9000000-0000-4000-8000-000000000003'), 0::bigint,
  'once its file is gone, the photo goes at the next run');

-- 5. housekeeping_purge clears the command log after 30 days (ENG-13), and finished deletion marks.
insert into private.command_log (command_id, actor_id, function_name, payload_hash, created_at) values
  ('c6000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e3', 'test', repeat('d', 64), now() - interval '31 days'),
  ('c6000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000e3', 'test', repeat('d', 64), now() - interval '29 days');
do $$ begin perform set_config('app.now', now()::text, true); perform private.housekeeping_purge(); end $$;
select is(
  (select array_agg(command_id::text order by command_id) from private.command_log where function_name = 'test'),
  array['c6000000-0000-4000-8000-0000000000a2'],
  'a command older than 30 days leaves the log, and a newer one stays'
);
select is(
  (select row((counts ->> 'command_log')::integer >= 1, counts ? 'storage_deletions')::text from public.job_runs where job = 'housekeeping_purge' order by finished_at desc limit 1),
  row(true, true)::text,
  'the run records what it removed'
);
select is(
  (select count(*) from cron.job where jobname in ('checkins_autoclose', 'photos_pending_cleanup')),
  2::bigint,
  'both jobs are scheduled'
);

select * from finish();
rollback;
