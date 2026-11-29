-- Site photos and photo spots (supabase/migrations/20261121090400_photos_spots.sql; P3 build sheet,
-- step 3; PLAN.md sections 5.10 and 9.3; ENG-11, SR-38, SR-74). Uploads are stood in for by rows in
-- storage.objects, as Storage writes them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(58);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000c5', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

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
create function pg_temp.read_as(p_sub text, p_sql text) returns jsonb
language plpgsql
as $fn$
declare
  v_answer jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', p_sub, 'aal', 'aal1')::text, true);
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

-- A check-in at the project's approximate point (no pin yet, so it's judged on accuracy, mock and
-- times), sent at once, with uptime 50,000,000 ms at capture.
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

-- begin_photo for a 180,000-byte, 1600 by 1200 photo with no anchor.
create function pg_temp.begin_photo(p_who text, p_id text, p_check_in text, p_spot text, p_device_at text, p_uptime bigint, p_now text, p_caption text default null) returns text
language sql
as $$
  select pg_temp.as_person(p_who, p_now, format(
    $q$ select * from public.begin_photo(%L::uuid, %L::uuid, %L::uuid, %L::timestamptz, %L::bigint, null, null, null, 180000, %L, 1600::smallint, 1200::smallint, %L) $q$,
    p_id, p_check_in, p_spot, p_device_at, p_uptime, repeat('b', 64), p_caption))
$$;

-- begin_reference_photo, taken and sent at once.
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

-- The file Storage holds once the phone has uploaded it, as its worker, at the given size.
create function pg_temp.stored(p_photo text, p_size integer default 180000) returns void
language sql
as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  select 'site-photos', f.storage_path, c.worker_id::text, jsonb_build_object('size', p_size, 'mimetype', 'image/jpeg')
  from public.photos f join public.contracts c on c.id = f.contract_id
  where f.id = p_photo::uuid
$$;

create function pg_temp.card(p_id text) returns text
language sql
as $$ select row(c.upload_status, c.review_status, c.notices)::text from private.photo_card(p_id::uuid) c $$;

-- The people: c1 the client (owner of project P), c2 W (P's site lead), c3 X (crew on P), c6 another
-- client (owner of project Q), c4 Y (crew on Q), c5 the platform admin.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000c1', '233200900311', now()),
  ('00000000-0000-4000-8000-0000000000c2', '233200900322', now()),
  ('00000000-0000-4000-8000-0000000000c3', '233200900333', now()),
  ('00000000-0000-4000-8000-0000000000c4', '233200900344', now()),
  ('00000000-0000-4000-8000-0000000000c6', '233200900366', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000c5', 'admin19@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Client ' || right(id::text, 2)
 where id in ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000c6');
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000c4');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000c5');

do $$
declare
  v_place uuid := (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1);
  v_mason uuid := (select id from public.trades where slug = 'mason');
  v_crew record;
begin
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000c1', format(
    $q$ select public.create_project('65000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000c6', format(
    $q$ select public.create_project('65000000-0000-4000-8000-000000000002', 'Shop at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('65000000-0000-4000-8000-000000000001', true) $q$));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('65000000-0000-4000-8000-000000000002', true) $q$));
  for v_crew in select * from (values ('c2', '1'), ('c3', '1'), ('c4', '2')) as v (who, project) loop
    perform pg_temp.done(pg_temp.as_admin(format(
      $q$ select public.invite_crew_member(%L, %L, %L, 'Crew member', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
      '74000000-0000-4000-8000-0000000000' || v_crew.who, '65000000-0000-4000-8000-00000000000' || v_crew.project,
      '+2332009003' || right(v_crew.who, 1) || right(v_crew.who, 1), v_mason)));
    perform pg_temp.done(pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || v_crew.who)::uuid,
      format($q$ select public.confirm_crew_invite(%L) $q$, '74000000-0000-4000-8000-0000000000' || v_crew.who)));
  end loop;
end
$$;
create temporary table ct on commit drop as
select
  (select id from public.contracts where crew_invite_id = '74000000-0000-4000-8000-0000000000c2') as w,
  (select id from public.contracts where crew_invite_id = '74000000-0000-4000-8000-0000000000c3') as x,
  (select id from public.contracts where crew_invite_id = '74000000-0000-4000-8000-0000000000c4') as y;
-- Everyone has agreed to location at check-in; W and Y to site photos too, X not yet.
insert into public.consents (profile_id, kind, version)
select p, k::public.consent_kind, 1
from unnest(array['00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000c4']::uuid[]) p,
     unnest(array['location_at_check_in', 'site_photos']) k
where not (p = '00000000-0000-4000-8000-0000000000c3' and k = 'site_photos');
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';
do $$
begin
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000c1', format(
    $q$ select public.set_site_lead('65000000-0000-4000-8000-000000000001', null, 'c4000000-0000-4000-8000-000000000001', %L) $q$, (select w from ct))));
end
$$;

-- 1. The bucket (section 4's storage buckets).
select is(
  (select row(public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'site-photos'),
  row(false, 1048576::bigint, array['image/jpeg'])::text,
  'site-photos is private, JPEG only, up to 1 MB'
);

-- 2. Proposing a spot: the site lead, during their own open check-in (SR-74).
select is(pg_temp.as_person('c3', '2026-11-23 07:00+00', $$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000001', 'Front wall') $$),
  'site_lead_required', 'a crew member who isn''t the site lead can''t propose a spot');
select is(pg_temp.as_person('c2', '2026-11-23 07:00+00', $$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000001', 'Front wall') $$),
  'check_in_required', 'nor can the site lead before checking in');
do $$
begin
  perform pg_temp.done(pg_temp.check_in('c2', '82000000-0000-4000-8000-000000000001', (select w from ct), '2026-11-23 07:05+00'));
end
$$;
select is(pg_temp.as_person('c2', '2026-11-23 07:10+00', $$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000001', 'Front wall') $$),
  'ok 1', 'the site lead proposes a spot during their check-in');
-- A command's effects are read in the next statement: one statement sees the data as it began.
select is(pg_temp.as_person('c2', '2026-11-23 07:10+00', $$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000001', 'Front wall') $$),
  'ok 1', 'proposing again with the same id answers again');
select is((select count(*) from public.photo_spots where project_id = '65000000-0000-4000-8000-000000000001'), 1::bigint, 'and adds nothing');
select is(pg_temp.as_person('c2', '2026-11-23 07:10+00', $$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000001', 'Gate') $$),
  'command_id_reused', 'the same id with another name is refused');
select is(pg_temp.as_person('c2', '2026-11-23 07:11+00', $$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000002', '65000000-0000-4000-8000-000000000001', ' front WALL ') $$),
  'spot_name_taken', 'two spots in play can''t share a name, whatever its case');
select is(pg_temp.as_person('c2', '2026-11-23 07:11+00', $$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000002', '65000000-0000-4000-8000-000000000001', '  ') $$),
  'spot_name_invalid', 'a spot needs a name');

-- 3. Its reference photo, then the client's approval (sections 5.10 and 9.3).
select is(pg_temp.begin_reference('c3', 'a4000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001', '2026-11-23 07:15+00'),
  'site_lead_required', 'only the site lead takes a reference photo');
select is(pg_temp.begin_reference('c2', 'a4000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001', '2026-11-23 07:15+00'),
  'ok 1', 'the site lead begins the spot''s reference photo');
select is(
  (select row(f.is_reference, f.storage_path, f.upload_status, r.status)::text
   from public.photos f join public.photo_spot_references r on r.photo_id = f.id where f.id = 'a4000000-0000-4000-8000-000000000001'),
  row(true, 'projects/65000000-0000-4000-8000-000000000001/spots/94000000-0000-4000-8000-000000000001/a4000000-0000-4000-8000-000000000001.jpg',
      'pending', 'proposed')::text,
  'it goes under the project''s spot folder, waiting for its upload, as the spot''s proposed reference'
);
select is(pg_temp.as_person('c1', '2026-11-23 07:17+00', $$ select public.approve_photo_spot('94000000-0000-4000-8000-000000000001', 'proposed', 'c4000000-0000-4000-8000-000000000002') $$),
  'reference_not_uploaded', 'the client can''t approve a spot before its reference photo is uploaded');
select is(pg_temp.complete('c2', 'a4000000-0000-4000-8000-000000000001', 11000, '2026-11-23 07:15:10+00', '2026-11-23 07:15:10+00'),
  'photo_object_missing', 'completing before Storage holds the file is refused');
do $$ begin perform pg_temp.stored('a4000000-0000-4000-8000-000000000001'); end $$;
select is(pg_temp.complete('c2', 'a4000000-0000-4000-8000-000000000001', 11000, '2026-11-23 07:15:10+00', '2026-11-23 07:15:10+00'),
  'ok 1', 'once it does, the reference photo completes');
-- Once uploaded, it waits for the client, one at a time. (One still uploading gives way to a new
-- one: 25_p3_review_fixes_test.sql.)
select is(pg_temp.begin_reference('c2', 'a4000000-0000-4000-8000-000000000002', '94000000-0000-4000-8000-000000000001', '2026-11-23 07:16+00'),
  'spot_reference_waiting', 'one reference waits for the client at a time');
-- The client sees the spot with its reference waiting (20261123090000_client_reviews.sql).
select is(
  (select row(s ->> 'name', s ->> 'status', s -> 'waiting' ->> 'photo_id', s -> 'waiting' ->> 'path', s -> 'waiting' ->> 'taken_by', s -> 'current' is null or jsonb_typeof(s -> 'current') = 'null')::text
   from jsonb_array_elements(pg_temp.read_as('00000000-0000-4000-8000-0000000000c1', $q$ select public.spot_reviews('65000000-0000-4000-8000-000000000001') $q$)) as s),
  row('Front wall', 'proposed', 'a4000000-0000-4000-8000-000000000001',
      'projects/65000000-0000-4000-8000-000000000001/spots/94000000-0000-4000-8000-000000000001/a4000000-0000-4000-8000-000000000001.jpg',
      'Crew member', true)::text,
  'the client reads the proposed spot with its reference photo waiting, who took it, and no current reference'
);
select is(pg_temp.as_person('c3', '2026-11-23 07:16+00', $$ select public.spot_reviews('65000000-0000-4000-8000-000000000001') $$),
  'project_missing', 'a crew member doesn''t read the spots waiting for the client');
select is(
  (select count(*) from public.notifications
   where recipient_id = '00000000-0000-4000-8000-0000000000c1' and type = 'photo_spot.proposed'
     and dedupe_key = 'photo_spot.proposed:a4000000-0000-4000-8000-000000000001:00000000-0000-4000-8000-0000000000c1'),
  1::bigint,
  'and the client is told a spot is waiting'
);
select is(pg_temp.as_person('c3', '2026-11-23 07:20+00', $$ select public.approve_photo_spot('94000000-0000-4000-8000-000000000001', 'proposed', 'c4000000-0000-4000-8000-000000000003') $$),
  'project_missing', 'a crew member can''t approve a spot');
select is(pg_temp.as_person('c1', '2026-11-23 07:20+00', $$ select public.approve_photo_spot('94000000-0000-4000-8000-000000000001', 'proposed', 'c4000000-0000-4000-8000-000000000004') $$),
  'ok 1', 'the client approves the spot');
select is(
  (select row(s.status, s.current_reference_id = r.id, r.status, r.valid_from)::text
   from public.photo_spots s join public.photo_spot_references r on r.spot_id = s.id where s.id = '94000000-0000-4000-8000-000000000001'),
  row('live', true, 'approved', '2026-11-23 07:20+00'::timestamptz)::text,
  'the spot is live, with its reference current from the approval'
);
select is(
  (select row(s ->> 'status', s -> 'current' ->> 'photo_id', jsonb_typeof(s -> 'waiting'))::text
   from jsonb_array_elements(pg_temp.read_as('00000000-0000-4000-8000-0000000000c1', $q$ select public.spot_reviews('65000000-0000-4000-8000-000000000001') $q$)) as s),
  row('live', 'a4000000-0000-4000-8000-000000000001', 'null')::text,
  'once approved, the client reads it live with its current reference and nothing waiting'
);
select is(
  (select array_agg(recipient_id::text order by recipient_id) from public.notifications
   where type = 'photo_spot.live' and dedupe_key like 'photo_spot.live:94000000-0000-4000-8000-000000000001:%'),
  array['00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000c3'],
  'the project''s workers are told it''s live, and the client who approved it isn''t'
);
select is(pg_temp.as_person('c1', '2026-11-23 07:21+00', $$ select public.approve_photo_spot('94000000-0000-4000-8000-000000000001', 'proposed', 'c4000000-0000-4000-8000-000000000005') $$),
  'state_changed', 'approving a spot the screen showed as proposed, now live, answers state_changed');

-- 4. Crew photos (section 9.3): the window by capture time, the live spot, the contract.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('c3', '83000000-0000-4000-8000-000000000001', (select x from ct), '2026-11-23 07:05+00'));
  perform pg_temp.done(pg_temp.check_in('c4', '84000000-0000-4000-8000-000000000001', (select y from ct), '2026-11-23 08:00+00'));
  perform pg_temp.done(pg_temp.as_person('c2', '2026-11-23 07:30+00',
    $q$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000002', '65000000-0000-4000-8000-000000000001', 'Back wall') $q$));
end
$$;
select is(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    '2026-11-23 09:00+00', 56900000, '2026-11-23 09:00:05+00'),
  'photo_consent_required', 'without consent to site photos, a photo is refused');
insert into public.consents (profile_id, kind, version) values ('00000000-0000-4000-8000-0000000000c3', 'site_photos', 1);
select is(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    '2026-11-23 09:00+00', 56900000, '2026-11-23 09:00:05+00'),
  'ok 1', 'a crew member begins a photo of a live spot during their check-in');
select is(
  (select row(storage_path, upload_status, ghana_date)::text from public.photos where id = 'a3000000-0000-4000-8000-000000000001'),
  row((select x from ct)::text || '/a3000000-0000-4000-8000-000000000001.jpg', 'pending', '2026-11-23'::date)::text,
  'it goes under their contract''s folder, waiting for its upload'
);
select is(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    '2026-11-23 09:00+00', 56900000, '2026-11-23 09:00:20+00'),
  'ok 1', 'beginning it again answers again');
select is((select count(*) from public.photos where contract_id = (select x from ct)), 1::bigint, 'and adds nothing');
select is(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    '2026-11-23 09:00+00', 56900000, '2026-11-23 09:00:20+00', 'Second course'),
  'command_id_reused', 'the same id with another capture is refused');
select is(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000002', '83000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000002',
    '2026-11-23 09:10+00', 57500000, '2026-11-23 09:10:05+00'),
  'spot_not_live', 'a spot the client hasn''t approved takes no photos');
select is(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000002', '83000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    '2026-11-23 07:00+00', 49700000, '2026-11-23 09:10:05+00'),
  'photo_window_closed', 'a photo from before the check-in is refused');
select is(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000002', '83000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    '2026-11-23 16:30+00', 83500000, '2026-11-23 16:30:05+00'),
  'photo_window_closed', 'so is one from after the working day''s end');
select is(pg_temp.begin_photo('c4', 'a3000000-0000-4000-8000-000000000002', '83000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    '2026-11-23 09:10+00', 57500000, '2026-11-23 09:10:05+00'),
  'check_in_missing', 'a photo goes only under your own check-in');
select is(pg_temp.begin_photo('c4', 'a3000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    '2026-11-23 09:10+00', 57500000, '2026-11-23 09:10:05+00'),
  'spot_missing', 'and only of your own project''s spots');

-- 5. Completing: the file Storage holds must match what was begun (ENG-11), and the time rules
-- judge the photo (SR-38).
do $$ begin perform pg_temp.stored('a3000000-0000-4000-8000-000000000001', 180001); end $$;
select is(pg_temp.complete('c2', 'a3000000-0000-4000-8000-000000000001', 56910000, '2026-11-23 09:00:10+00', '2026-11-23 09:00:10+00'),
  'photo_missing', 'only the photo''s own worker completes it');
select is(pg_temp.complete('c3', 'a3000000-0000-4000-8000-000000000001', 56910000, '2026-11-23 09:00:10+00', '2026-11-23 09:00:10+00'),
  'photo_object_mismatch', 'a file whose size differs from the one begun is refused');
do $$
begin
  perform pg_temp.done(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000003', '83000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001', '2026-11-23 09:30+00', 58700000, '2026-11-23 09:30:05+00'));
  perform pg_temp.stored('a3000000-0000-4000-8000-000000000003');
end
$$;
select is(pg_temp.complete('c3', 'a3000000-0000-4000-8000-000000000003', 58710000, '2026-11-23 09:30:10+00', '2026-11-23 09:30:10+00'),
  'ok 1', 'a matching file completes the photo');
select is(
  pg_temp.card('a3000000-0000-4000-8000-000000000003') || ' ' || (select received_at from public.photos where id = 'a3000000-0000-4000-8000-000000000003')::text,
  row('complete', 'none', '{}'::text[])::text || ' 2026-11-23 09:30:10+00',
  'sent at once with the clock right, it counts, received when it completed'
);
select is(pg_temp.complete('c3', 'a3000000-0000-4000-8000-000000000003', 58720000, '2026-11-23 09:30:20+00', '2026-11-23 09:30:20+00'),
  'ok 1', 'completing it again answers again');
select is(
  (select row(f.received_at, (select count(*) from public.capture_flags c where c.subject = 'photo' and c.subject_id = f.id))::text
   from public.photos f where f.id = 'a3000000-0000-4000-8000-000000000003'),
  row('2026-11-23 09:30:10+00'::timestamptz, 1::bigint)::text,
  'and changes nothing: the photo is judged once, at its first completion'
);

-- The check-out comes automatically at the end of the working day (step 4's job, stood in for).
update public.check_ins set out_kind = 'auto_end_of_hours', out_device_at = '2026-11-23 16:00+00', out_received_at = '2026-11-23 16:02+00'
 where id = '83000000-0000-4000-8000-000000000001';
-- A photo dated 15:30, but 10 h 30 min of uptime after the 07:05 check-in: the clock was set back to
-- fit the window. Sent at 18:00, with the clock still back.
do $$
begin
  perform pg_temp.done(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000004', '83000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001', '2026-11-23 15:30+00', 87800000, '2026-11-23 18:00+00'));
  perform pg_temp.stored('a3000000-0000-4000-8000-000000000004');
  perform pg_temp.done(pg_temp.complete('c3', 'a3000000-0000-4000-8000-000000000004', 89310000, '2026-11-23 15:55:10+00', '2026-11-23 18:00:10+00'));
end
$$;
select is(
  (select row(f.review_status, c.flags, r.reasons)::text from public.photos f
   join public.capture_flags c on c.subject = 'photo' and c.subject_id = f.id
   join public.review_items r on r.photo_id = f.id
   where f.id = 'a3000000-0000-4000-8000-000000000004'),
  row('held', array['no_clock_anchor', 'clock_set_back'], array['clock_set_back'])::text,
  'a photo whose clock went back since its check-in is held under its own review item'
);
select is(pg_temp.card('a3000000-0000-4000-8000-000000000004'), row('complete', 'held', array['held'])::text,
  'and the worker is told only that it will be checked');
-- A photo taken at 15:00 in the window and sent the next morning.
do $$
begin
  perform pg_temp.done(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000005', '83000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001', '2026-11-23 15:00+00', 78500000, '2026-11-24 07:00+00'));
  perform pg_temp.stored('a3000000-0000-4000-8000-000000000005');
  perform pg_temp.done(pg_temp.complete('c3', 'a3000000-0000-4000-8000-000000000005', 136110000, '2026-11-24 07:00:10+00', '2026-11-24 07:00:10+00'));
end
$$;
select is(
  (select row(f.device_at, f.review_status, r.reasons)::text from public.photos f join public.review_items r on r.photo_id = f.id
   where f.id = 'a3000000-0000-4000-8000-000000000005'),
  row('2026-11-23 15:00+00'::timestamptz, 'held', array['late'])::text,
  'taken in its window and sent after its day, it keeps its capture time and is held as late'
);
select is(pg_temp.card('a3000000-0000-4000-8000-000000000005'), row('complete', 'held', array['late'])::text,
  'and the worker is told it was sent after its day');
-- A held check-in's photos are held with it, under its review item.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('c3', '83000000-0000-4000-8000-000000000002', (select x from ct), '2026-11-24 07:05+00', true));
  perform pg_temp.done(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000006', '83000000-0000-4000-8000-000000000002',
    '94000000-0000-4000-8000-000000000001', '2026-11-24 08:00+00', 53300000, '2026-11-24 08:00:05+00'));
  perform pg_temp.stored('a3000000-0000-4000-8000-000000000006');
  perform pg_temp.done(pg_temp.complete('c3', 'a3000000-0000-4000-8000-000000000006', 53310000, '2026-11-24 08:00:10+00', '2026-11-24 08:00:10+00'));
end
$$;
select is(
  pg_temp.card('a3000000-0000-4000-8000-000000000006') || ' ' || (select count(*) from public.review_items where photo_id = 'a3000000-0000-4000-8000-000000000006'),
  row('complete', 'held', array['held'])::text || ' 0',
  'a photo of a held check-in is held with it, with no review item of its own'
);

-- 6. Rejecting, re-basing and retiring spots (section 5.10).
select is(pg_temp.as_person('c1', '2026-11-24 09:00+00', $$ select public.reject_photo_spot('94000000-0000-4000-8000-000000000002', 'proposed', 'c4000000-0000-4000-8000-000000000006', null) $$),
  'reason_required', 'rejecting a spot needs a reason');
-- A command's effects are read in the next statement: one statement sees the data as it began.
select is(pg_temp.as_person('c1', '2026-11-24 09:00+00', $$ select public.reject_photo_spot('94000000-0000-4000-8000-000000000002', 'proposed', 'c4000000-0000-4000-8000-000000000007', 'Too close to the gate') $$),
  'ok 1', 'the client rejects a proposed spot with a reason');
select is(
  (select row(status, reason)::text from public.photo_spots where id = '94000000-0000-4000-8000-000000000002')
    || ' ' || (select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-0000000000c2' and type = 'photo_spot.rejected'),
  '(rejected,"Too close to the gate") 1',
  'the row stays with its reason, and the site lead is told'
);
-- W's Monday check-in closed at the end of the working day, like X's.
update public.check_ins set out_kind = 'auto_end_of_hours', out_device_at = '2026-11-23 16:00+00', out_received_at = '2026-11-23 16:02+00'
 where id = '82000000-0000-4000-8000-000000000001';
do $$
begin
  perform pg_temp.done(pg_temp.check_in('c2', '82000000-0000-4000-8000-000000000002', (select w from ct), '2026-11-24 07:05+00'));
  perform pg_temp.done(pg_temp.begin_reference('c2', 'a4000000-0000-4000-8000-000000000003', '94000000-0000-4000-8000-000000000001', '2026-11-24 10:00+00'));
  perform pg_temp.stored('a4000000-0000-4000-8000-000000000003');
  perform pg_temp.done(pg_temp.complete('c2', 'a4000000-0000-4000-8000-000000000003', 11000, '2026-11-24 10:00:10+00', '2026-11-24 10:00:10+00'));
end
$$;
select is(pg_temp.as_person('c1', '2026-11-24 10:05+00', format(
    $$ select public.approve_spot_reference(%L, 'proposed', 'c4000000-0000-4000-8000-000000000008') $$,
    (select id from public.photo_spot_references where photo_id = 'a4000000-0000-4000-8000-000000000003'))),
  'ok 1', 'the client approves a live spot''s new reference');
select is(
  (select array_agg(row(f.id, r.status, r.valid_to)::text order by r.valid_from)
   from public.photo_spot_references r join public.photos f on f.id = r.photo_id where r.spot_id = '94000000-0000-4000-8000-000000000001')
    || array[(select (s.current_reference_id = r.id)::text from public.photo_spots s join public.photo_spot_references r on r.photo_id = 'a4000000-0000-4000-8000-000000000003' where s.id = '94000000-0000-4000-8000-000000000001')],
  array[
    row('a4000000-0000-4000-8000-000000000001'::uuid, 'approved', '2026-11-24 10:05+00'::timestamptz)::text,
    row('a4000000-0000-4000-8000-000000000003'::uuid, 'approved', null::timestamptz)::text,
    'true'
  ],
  'the re-base closes the old reference and makes the new one current'
);
do $$
begin
  perform pg_temp.done(pg_temp.begin_reference('c2', 'a4000000-0000-4000-8000-000000000004', '94000000-0000-4000-8000-000000000001', '2026-11-24 11:00+00'));
  perform pg_temp.stored('a4000000-0000-4000-8000-000000000004');
  perform pg_temp.done(pg_temp.complete('c2', 'a4000000-0000-4000-8000-000000000004', 11000, '2026-11-24 11:00:10+00', '2026-11-24 11:00:10+00'));
end
$$;
select is(pg_temp.as_person('c1', '2026-11-24 11:05+00', format(
    $$ select public.reject_spot_reference(%L, 'proposed', 'c4000000-0000-4000-8000-000000000009', 'Too dark') $$,
    (select id from public.photo_spot_references where photo_id = 'a4000000-0000-4000-8000-000000000004'))),
  'ok 1', 'the client rejects a re-base with a reason');
select is(
  (select row(r.status, r.reason)::text from public.photo_spot_references r where r.photo_id = 'a4000000-0000-4000-8000-000000000004')
    || ' ' || (select (s.current_reference_id = r.id)::text from public.photo_spots s join public.photo_spot_references r on r.photo_id = 'a4000000-0000-4000-8000-000000000003' where s.id = '94000000-0000-4000-8000-000000000001'),
  '(rejected,"Too dark") true',
  'the rejected reference keeps its reason, and the current one stays'
);
do $$
begin
  perform pg_temp.done(pg_temp.as_person('c2', '2026-11-24 11:10+00',
    $q$ select public.propose_photo_spot('94000000-0000-4000-8000-000000000003', '65000000-0000-4000-8000-000000000001', 'Side wall') $q$));
  perform pg_temp.done(pg_temp.begin_reference('c2', 'a4000000-0000-4000-8000-000000000005', '94000000-0000-4000-8000-000000000003', '2026-11-24 11:15+00'));
  perform pg_temp.stored('a4000000-0000-4000-8000-000000000005');
  perform pg_temp.done(pg_temp.complete('c2', 'a4000000-0000-4000-8000-000000000005', 11000, '2026-11-24 11:15:10+00', '2026-11-24 11:15:10+00'));
end
$$;
select is(pg_temp.as_person('c1', '2026-11-24 11:20+00', format(
    $$ select public.approve_spot_reference(%L, 'proposed', 'c4000000-0000-4000-8000-00000000000a') $$,
    (select id from public.photo_spot_references where photo_id = 'a4000000-0000-4000-8000-000000000005'))),
  'transition_not_allowed', 'a new spot''s first reference is approved with the spot, not as a re-base');
select is(pg_temp.as_person('c1', '2026-11-24 12:00+00', $$ select public.retire_photo_spot('94000000-0000-4000-8000-000000000001', 'live', 'c4000000-0000-4000-8000-00000000000b', null) $$),
  'ok 1', 'the client retires a live spot');
select is(
  (select status::text from public.photo_spots where id = '94000000-0000-4000-8000-000000000001')
    || ' ' || (select count(*) from public.notifications where type = 'photo_spot.retired' and dedupe_key like 'photo_spot.retired:94000000-0000-4000-8000-000000000001:%'),
  'retired 2', 'it is retired, and the project''s two workers are told'
);
select is(pg_temp.begin_photo('c3', 'a3000000-0000-4000-8000-000000000007', '83000000-0000-4000-8000-000000000002', '94000000-0000-4000-8000-000000000001',
    '2026-11-24 12:05+00', 70000000, '2026-11-24 12:05:05+00'),
  'spot_not_live', 'a retired spot takes no more photos');

select * from finish();
rollback;
