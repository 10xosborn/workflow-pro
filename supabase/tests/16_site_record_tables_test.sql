-- The site record's tables (supabase/migrations/20261121090100_site_record_tables.sql; P3 build
-- sheet, step 1): every table locked until step 2's access rules, the defaults from `settings`,
-- each rule the tables hold themselves, and the seeded transitions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000075', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- One statement as the tables' owner, returning 'ok' or the SQLSTATE it raised.
create function pg_temp.try(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'ok';
exception
  when others then
    return sqlstate;
end;
$$;

-- 71 the client; 72 a crew member; 75 the platform admin.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000071', '233200900071', now()),
  ('00000000-0000-4000-8000-000000000072', '233200900072', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000075', 'admin7@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Ama Owusu' where id = '00000000-0000-4000-8000-000000000071';
update public.profiles set is_worker = true, active_role = 'worker' where id = '00000000-0000-4000-8000-000000000072';
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000075');

-- The client's pilot project, with 72 recorded and confirmed, so a pilot contract is active.
do $$
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000071', format(
    $q$ select public.create_project('61000000-0000-4000-8000-000000000001', 'Shop at Weija', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$,
    (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1)
  ));
  perform pg_temp.as_admin($q$ select public.set_project_pilot('61000000-0000-4000-8000-000000000001', true) $q$);
  perform pg_temp.as_admin(format(
    $q$ select public.invite_crew_member('71000000-0000-4000-8000-000000000001', '61000000-0000-4000-8000-000000000001', '+233200900072', 'Kojo Asante', %L, 'weekly', null, 45000, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
    (select id from public.trades where slug = 'mason')));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000072', $q$ select public.confirm_crew_invite('71000000-0000-4000-8000-000000000001') $q$);
end
$$;
create temporary table fixture on commit drop as
select c.id as contract_id, c.project_id from public.contracts c where c.crew_invite_id = '71000000-0000-4000-8000-000000000001';

-- A check-in as record_check_in will write it (step 3): open, passed, not held.
create function pg_temp.check_in_sql(p_id text, p_passed boolean, p_review text) returns text
language sql
as $$
  select format(
    $q$ insert into public.check_ins (id, contract_id, worker_id, project_id, device_at, photo_window_ends_at, ghana_date, passed, review_status, payload_hash)
        values (%L, %L, '00000000-0000-4000-8000-000000000072', %L, '2026-11-23 07:05+00', '2026-11-23 16:00+00', '2026-11-23', %L, %L, repeat('a', 64)) $q$,
    p_id, (select contract_id from fixture), (select project_id from fixture), p_passed, p_review)
$$;

-- 1. RLS is on for every new table, and no Data API role writes one directly: the commands do.
select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relrowsecurity and c.relname in (
     'site_pin_changes', 'check_ins', 'capture_flags', 'photo_spots', 'photos', 'photo_spot_references', 'review_items',
     'site_pin_transitions', 'photo_spot_transitions', 'spot_reference_transitions', 'review_item_transitions', 'capture_review_transitions')),
  12::bigint,
  'RLS is on for every site-record table'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000071', $$ delete from public.check_ins $$),
  '42501',
  'no signed-in user writes check-ins directly'
);

-- 2. A project takes its limits from `settings`: marked for the pilot, the pilot geofence.
select is(
  (select row(geofence_m, accuracy_threshold_m, site_pin_status, pin_version)::text from public.projects where id = '61000000-0000-4000-8000-000000000001'),
  '(50,30,none,0)',
  'a pilot project starts with the pilot geofence, the settings'' accuracy limit, and no pin'
);
select is(
  pg_temp.try($$ update public.projects set site_pin_status = 'confirmed' where id = '61000000-0000-4000-8000-000000000001' $$),
  '23514',
  'a pin can''t be proposed or confirmed without its point and accuracy'
);
select is(
  pg_temp.try($$ update public.projects set site_pin_status = 'proposed', site_point = 'SRID=4326;POINT(-0.3 5.5)', site_pin_accuracy_m = 6.5 where id = '61000000-0000-4000-8000-000000000001' $$),
  'ok',
  'a proposed pin keeps its point and accuracy on the project'
);

-- 3. Check-ins: one open per contract, and passing agrees with the review state.
select is(pg_temp.try(pg_temp.check_in_sql('81000000-0000-4000-8000-000000000001', true, 'none')), 'ok', 'an open check-in that passed');
select is(pg_temp.try(pg_temp.check_in_sql('81000000-0000-4000-8000-000000000002', true, 'none')), '23505', 'a second open check-in on the same contract is refused');
update public.check_ins set out_kind = 'manual', out_device_at = '2026-11-23 16:00+00', out_received_at = '2026-11-23 16:01+00'
 where id = '81000000-0000-4000-8000-000000000001';
select is(pg_temp.try(pg_temp.check_in_sql('81000000-0000-4000-8000-000000000003', false, 'none')), '23514', 'a check-in that didn''t pass must be held or decided');
select is(pg_temp.try(pg_temp.check_in_sql('81000000-0000-4000-8000-000000000004', false, 'held')), 'ok', 'once the first is closed, a held one may open');
select is(
  pg_temp.try($$ update public.check_ins set out_kind = 'manual' where id = '81000000-0000-4000-8000-000000000004' $$),
  '23514',
  'a check-out records when it was captured and received'
);

-- 4. Spots and photos.
insert into public.photo_spots (id, project_id, name, proposed_by)
values ('91000000-0000-4000-8000-000000000001', (select project_id from fixture), 'Front wall', '00000000-0000-4000-8000-000000000072');
select is(
  pg_temp.try(format($$ insert into public.photo_spots (project_id, name, proposed_by) values (%L, 'front wall', '00000000-0000-4000-8000-000000000072') $$, (select project_id from fixture))),
  '23505',
  'two spots in play can''t share a name'
);
select is(
  pg_temp.try(format(
    $$ insert into public.photos (id, check_in_id, contract_id, project_id, spot_id, storage_path, bytes, sha256, width, height, device_at, ghana_date, payload_hash)
       values ('a1000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000004', %L, %L, '91000000-0000-4000-8000-000000000001', 'elsewhere/a.jpg', 180000, repeat('b', 64), 1600, 1200, '2026-11-23 07:10+00', '2026-11-23', repeat('c', 64)) $$,
    (select contract_id from fixture), (select project_id from fixture))),
  '23514',
  'a photo''s file sits under its contract''s path'
);
select is(
  pg_temp.try(format(
    $$ insert into public.photos (id, check_in_id, contract_id, project_id, spot_id, is_reference, storage_path, bytes, sha256, width, height, device_at, ghana_date, payload_hash)
       values ('a1000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000004', %L, %L, '91000000-0000-4000-8000-000000000001', true,
               'projects/' || %L || '/spots/91000000-0000-4000-8000-000000000001/a1000000-0000-4000-8000-000000000002.jpg',
               180000, repeat('b', 64), 1600, 1200, '2026-11-23 07:10+00', '2026-11-23', repeat('c', 64)) $$,
    (select contract_id from fixture), (select project_id from fixture), (select project_id from fixture))),
  'ok',
  'a reference photo sits under the project''s spot path'
);
select is(
  pg_temp.try($$ insert into public.photo_spot_references (spot_id, photo_id, status) values ('91000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'approved') $$),
  '23514',
  'an approved reference records who approved it and from when'
);

-- 5. Review items: one per subject, naming only its own subject, decided with who and when.
select is(
  pg_temp.try(format($$ insert into public.review_items (subject, check_in_id, contract_id, project_id, reasons) values ('check_in', '81000000-0000-4000-8000-000000000004', %L, %L, '{late}') $$,
    (select contract_id from fixture), (select project_id from fixture))),
  'ok',
  'a held check-in opens a review item'
);
select is(
  pg_temp.try(format($$ insert into public.review_items (subject, check_in_id, contract_id, project_id, reasons) values ('check_in', '81000000-0000-4000-8000-000000000004', %L, %L, '{far_from_site}') $$,
    (select contract_id from fixture), (select project_id from fixture))),
  '23505',
  'a check-in has one review item'
);
select is(
  pg_temp.try($$ update public.review_items set status = 'accepted' where check_in_id = '81000000-0000-4000-8000-000000000004' $$),
  '23514',
  'a decision records who made it and when'
);

-- 6. Capture flags keep a fixed form, and the transitions are seeded.
select is(
  pg_temp.try($$ insert into public.capture_flags (subject, subject_id, flags) values ('check_in', '81000000-0000-4000-8000-000000000004', '{Clock changed}') $$),
  '23514',
  'a flag is a lower-case name'
);
select is(
  (select row(
     (select count(*) from public.site_pin_transitions),
     (select count(*) from public.photo_spot_transitions),
     (select count(*) from public.spot_reference_transitions),
     (select count(*) from public.review_item_transitions),
     (select count(*) from public.capture_review_transitions))::text),
  '(5,3,2,6,6)',
  'each machine''s moves are seeded'
);

select * from finish();
rollback;
