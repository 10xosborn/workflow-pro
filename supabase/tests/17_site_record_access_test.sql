-- Who reads the site record, and the commands for the site lead, the site pin and consent
-- (supabase/migrations/20261121090200_site_record_access.sql; P3 build sheet, step 2).
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000085', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- The count a Data API role sees for a query, or the SQLSTATE it raised.
create function pg_temp.count_as(p_sub uuid, p_sql text, p_claims jsonb default '{}') returns text
language plpgsql
as $$
declare
  v_count bigint;
begin
  perform set_config('request.jwt.claims', (jsonb_build_object('role', 'authenticated', 'sub', p_sub, 'aal', 'aal1') || p_claims)::text, true);
  set local role authenticated;
  execute 'select count(*) from (' || p_sql || ') q' into v_count;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_count::text;
exception
  when others then
    reset role;
    return sqlstate;
end;
$$;

-- The people:
--   81 client A (owner)   86 a site supervisor in A's organisation   87 client B (owner of B and C)
--   82 a crew member on A (made A's site lead)   83 a crew member on A and on C (C's site lead)
--   84 a crew member on B   85 the platform admin
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000081', '233200900081', now()),
  ('00000000-0000-4000-8000-000000000082', '233200900082', now()),
  ('00000000-0000-4000-8000-000000000083', '233200900083', now()),
  ('00000000-0000-4000-8000-000000000084', '233200900084', now()),
  ('00000000-0000-4000-8000-000000000086', '233200900086', now()),
  ('00000000-0000-4000-8000-000000000087', '233200900087', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000085', 'admin8@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Client ' || right(id::text, 2)
 where id in ('00000000-0000-4000-8000-000000000081', '00000000-0000-4000-8000-000000000086', '00000000-0000-4000-8000-000000000087');
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-000000000082', '00000000-0000-4000-8000-000000000083', '00000000-0000-4000-8000-000000000084');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000085');

-- Project A (client 81) with 82 and 83; project B (client 87) with 84; project C (client 87) with 83.
do $$
declare
  v_place uuid := (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1);
  v_mason uuid := (select id from public.trades where slug = 'mason');
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081', format(
    $q$ select public.create_project('62000000-0000-4000-8000-00000000000a', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000087', format(
    $q$ select public.create_project('62000000-0000-4000-8000-00000000000b', 'Shop at Weija', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000087', format(
    $q$ select public.create_project('62000000-0000-4000-8000-00000000000c', 'Wall at Tema', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place));
  perform pg_temp.as_admin($q$ select public.set_project_pilot('62000000-0000-4000-8000-00000000000a', true) $q$);
  perform pg_temp.as_admin($q$ select public.set_project_pilot('62000000-0000-4000-8000-00000000000b', true) $q$);
  perform pg_temp.as_admin($q$ select public.set_project_pilot('62000000-0000-4000-8000-00000000000c', true) $q$);
  perform pg_temp.as_admin(format($q$ select public.invite_crew_member('72000000-0000-4000-8000-000000000082', '62000000-0000-4000-8000-00000000000a', '+233200900082', 'Kofi', %L, 'weekly', null, 45000, 31::smallint, '07:00', '16:00', '2026-11-23') $q$, v_mason));
  perform pg_temp.as_admin(format($q$ select public.invite_crew_member('72000000-0000-4000-8000-000000000083', '62000000-0000-4000-8000-00000000000a', '+233200900083', 'Yaw', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$, v_mason));
  perform pg_temp.as_admin(format($q$ select public.invite_crew_member('72000000-0000-4000-8000-000000000084', '62000000-0000-4000-8000-00000000000b', '+233200900084', 'Ama', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$, v_mason));
  perform pg_temp.as_admin(format($q$ select public.invite_crew_member('72000000-0000-4000-8000-0000000000c3', '62000000-0000-4000-8000-00000000000c', '+233200900083', 'Yaw', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$, v_mason));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000082', $q$ select public.confirm_crew_invite('72000000-0000-4000-8000-000000000082') $q$);
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000083', $q$ select public.confirm_crew_invite('72000000-0000-4000-8000-000000000083') $q$);
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000084', $q$ select public.confirm_crew_invite('72000000-0000-4000-8000-000000000084') $q$);
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000083', $q$ select public.confirm_crew_invite('72000000-0000-4000-8000-0000000000c3') $q$);
end
$$;
create temporary table ct on commit drop as
select
  (select id from public.contracts where crew_invite_id = '72000000-0000-4000-8000-000000000082') as a82,
  (select id from public.contracts where crew_invite_id = '72000000-0000-4000-8000-000000000083') as a83,
  (select id from public.contracts where crew_invite_id = '72000000-0000-4000-8000-000000000084') as b84,
  (select id from public.contracts where crew_invite_id = '72000000-0000-4000-8000-0000000000c3') as c83;
-- The site supervisor joins A's organisation.
insert into public.org_members (org_id, profile_id, role, status)
select org_id, '00000000-0000-4000-8000-000000000086', 'site_supervisor', 'active' from public.projects where id = '62000000-0000-4000-8000-00000000000a';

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

-- An open check-in, as record_check_in will write it (step 3).
create function pg_temp.open_check_in(p_id text, p_contract uuid, p_worker text, p_project text, p_passed boolean) returns void
language sql
as $$
  insert into public.check_ins (id, contract_id, worker_id, project_id, device_at, photo_window_ends_at, ghana_date, passed, review_status, payload_hash)
  values (p_id::uuid, p_contract, p_worker::uuid, p_project::uuid, '2026-11-23 07:05+00', '2026-11-23 16:00+00', '2026-11-23', p_passed,
          case when p_passed then 'none' else 'held' end::public.capture_review_status, repeat('a', 64));
$$;

-- 1. The site lead (SR-17): the organisation's owner or admin names one of the project's active contracts.
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000086', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000a', null, 'c2000000-0000-4000-8000-000000000001', %L) $$, (select a82 from ct))),
  'org_approver_required', 'a site supervisor can''t name the site lead');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000084', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000a', null, 'c2000000-0000-4000-8000-000000000002', %L) $$, (select a82 from ct))),
  'project_missing', 'nor can someone outside the organisation');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000a', %L, 'c2000000-0000-4000-8000-000000000003', %L) $$, (select a83 from ct), (select a82 from ct))),
  'state_changed', 'a lead the screen showed but that isn''t current answers state_changed');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000a', null, null, %L) $$, (select a82 from ct))),
  'command_id_required', 'a command carries its id');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000a', null, 'c2000000-0000-4000-8000-000000000004', %L) $$, (select b84 from ct))),
  'contract_missing', 'another project''s contract can''t lead this one');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000a', null, 'c2000000-0000-4000-8000-000000000005', %L) $$, (select a82 from ct))),
  'ok 1', 'the owner names the site lead');
select is((select site_lead_contract_id from public.projects where id = '62000000-0000-4000-8000-00000000000a'), (select a82 from ct), 'the project records it');
select is(
  (select row(count(*), min(actor_kind::text), min(array_to_string(changed_columns, ',')))::text from public.audit_log
   where entity = 'projects' and entity_id = '62000000-0000-4000-8000-00000000000a' and action = 'site_lead_set'),
  '(1,user,site_lead_contract_id)', 'audited, with the column''s name and no value');
select is((select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-000000000082' and type = 'site_lead.assigned'), 1::bigint,
  'the new site lead is told');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000a', null, 'c2000000-0000-4000-8000-000000000005', %L) $$, (select a82 from ct))),
  'ok 1', 'the same command again is a replay');
select is((select count(*) from public.audit_log where entity_id = '62000000-0000-4000-8000-00000000000a' and action = 'site_lead_set'), 1::bigint,
  'and changes nothing more');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000a', null, 'c2000000-0000-4000-8000-000000000005', %L) $$, (select a83 from ct))),
  'command_id_reused', 'the same id with another payload is refused');

-- 2. The pin (section 5.10; R3-46; SR-26): the site lead proposes it during their own open check-in.
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000082',
  $$ select public.propose_site_pin('62000000-0000-4000-8000-00000000000a', 0, 'c3000000-0000-4000-8000-000000000001', 5.55, -0.35, 6.5, 4::smallint) $$),
  'check_in_required', 'the site lead proposes the pin only while checked in');
select pg_temp.open_check_in('82000000-0000-4000-8000-000000000082', (select a82 from ct), '00000000-0000-4000-8000-000000000082', '62000000-0000-4000-8000-00000000000a', true);
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000083',
  $$ select public.propose_site_pin('62000000-0000-4000-8000-00000000000a', 0, 'c3000000-0000-4000-8000-000000000002', 5.55, -0.35, 6.5, 4::smallint) $$),
  'site_lead_required', 'another crew member can''t');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000082',
  $$ select public.propose_site_pin('62000000-0000-4000-8000-00000000000a', 0, 'c3000000-0000-4000-8000-000000000003', 5.55, -0.35, 6.5, 2::smallint) $$),
  'pin_capture_weak', 'fewer than 3 good readings aren''t a pin');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000082',
  $$ select public.propose_site_pin('62000000-0000-4000-8000-00000000000a', 0, 'c3000000-0000-4000-8000-000000000004', 95, -0.35, 6.5, 4::smallint) $$),
  'point_invalid', 'nor is a point off the globe');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000082',
  $$ select public.propose_site_pin('62000000-0000-4000-8000-00000000000a', 0, 'c3000000-0000-4000-8000-000000000005', 5.55, -0.35, 6.54, 4::smallint) $$),
  'ok 1', 'the site lead proposes the pin');
select is((select row(site_pin_status, pin_version, site_pin_accuracy_m)::text from public.projects where id = '62000000-0000-4000-8000-00000000000a'),
  '(proposed,1,6.5)', 'proposed, version 1, with its median accuracy');
-- The client checks it (20261123090000_client_reviews.sql; DS-17).
select is(
  (select row(r ->> 'status', r ->> 'version', r ->> 'accuracy_m', r ->> 'method', r ->> 'fix_count', r ->> 'proposed_by', r -> 'area' ->> 'name', r ->> 'has_site_lead')::text
   from (select pg_temp.read_as('00000000-0000-4000-8000-000000000081', $q$ select public.site_pin_review('62000000-0000-4000-8000-00000000000a') $q$) as r) x),
  row('proposed', '1', '6.5', 'gps', '4', 'Kofi', 'Kasoa', 'true')::text,
  'the client reads the proposed pin: its accuracy, its readings, who proposed it and the area chosen'
);
select ok(
  (select (r ->> 'distance_m')::numeric > 0 and r -> 'nearest' ->> 'name' is not null
   from (select pg_temp.read_as('00000000-0000-4000-8000-000000000081', $q$ select public.site_pin_review('62000000-0000-4000-8000-00000000000a') $q$) as r) x),
  'with its distance from the area''s point and the nearest place'
);
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000086', $$ select public.site_pin_review('62000000-0000-4000-8000-00000000000a') $$),
  'ok 1', 'a site supervisor in the organisation reads it too');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000083', $$ select public.site_pin_review('62000000-0000-4000-8000-00000000000a') $$),
  'project_missing', 'a crew member doesn''t');
select is((select row(count(*), min(method::text), bool_and(proposed_by = '00000000-0000-4000-8000-000000000082'))::text from public.site_pin_changes
           where project_id = '62000000-0000-4000-8000-00000000000a'), '(1,gps,t)', 'the pin''s history records the proposal');
select is((select string_agg(right(recipient_id::text, 2), ',' order by recipient_id) from public.notifications where type = 'site_pin.proposed'
           and payload ->> 'project_id' = '62000000-0000-4000-8000-00000000000a'), '81,83', 'the owner and the other crew member are told; the site lead isn''t');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000082',
  $$ select public.propose_site_pin('62000000-0000-4000-8000-00000000000a', 1, 'c3000000-0000-4000-8000-000000000006', 5.55, -0.35, 6.5, 4::smallint) $$),
  'transition_not_allowed', 'a proposed pin can''t be proposed again');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000086',
  $$ select public.confirm_site_pin('62000000-0000-4000-8000-00000000000a', 1, 'c3000000-0000-4000-8000-000000000007') $$),
  'org_approver_required', 'a site supervisor can''t confirm it');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081',
  $$ select public.confirm_site_pin('62000000-0000-4000-8000-00000000000a', 0, 'c3000000-0000-4000-8000-000000000008') $$),
  'state_changed', 'an old version answers state_changed');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081',
  $$ select public.confirm_site_pin('62000000-0000-4000-8000-00000000000a', 1, 'c3000000-0000-4000-8000-000000000009') $$),
  'ok 1', 'the owner confirms it');
select is((select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-000000000082' and type = 'site_pin.confirmed'), 1::bigint,
  'the site lead is told');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081',
  $$ select public.place_pin_by_hand('62000000-0000-4000-8000-00000000000a', 1, 'c3000000-0000-4000-8000-00000000000a', 5.55, -0.35) $$),
  'transition_not_allowed', 'a confirmed pin isn''t placed again by hand');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081',
  $$ select public.move_site_pin('62000000-0000-4000-8000-00000000000a', 1, 'c3000000-0000-4000-8000-00000000000b', 5.56, -0.35, ' ') $$),
  'reason_required', 'moving it needs a reason');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000081',
  $$ select public.move_site_pin('62000000-0000-4000-8000-00000000000a', 1, 'c3000000-0000-4000-8000-00000000000c', 5.56, -0.35, 'The gate was the wrong corner.') $$),
  'ok 1', 'the owner moves it with a reason');
select is((select row(site_pin_status, pin_version, site_pin_accuracy_m)::text from public.projects where id = '62000000-0000-4000-8000-00000000000a'),
  '(confirmed,2,25.0)', 'still confirmed, the next version, with the map''s accuracy');

-- 3. Placing the pin by hand (P-19, the owner's answer P3-5) and rejecting a proposal.
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000087',
  $$ select public.place_pin_by_hand('62000000-0000-4000-8000-00000000000b', 0, 'c4000000-0000-4000-8000-000000000001', 5.6, -0.3) $$),
  'ok 1', 'with no site lead, the owner places the pin by hand');
select is((select row(site_pin_status, pin_version, site_pin_accuracy_m)::text from public.projects where id = '62000000-0000-4000-8000-00000000000b'),
  '(confirmed,1,25.0)', 'confirmed at once, with the map''s accuracy');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000087', format(
  $$ select public.set_site_lead('62000000-0000-4000-8000-00000000000c', null, 'c4000000-0000-4000-8000-000000000002', %L) $$, (select c83 from ct))),
  'ok 1', 'project C gets its site lead');
select pg_temp.open_check_in('82000000-0000-4000-8000-0000000000c3', (select c83 from ct), '00000000-0000-4000-8000-000000000083', '62000000-0000-4000-8000-00000000000c', true);
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000083',
  $$ select public.propose_site_pin('62000000-0000-4000-8000-00000000000c', 0, 'c4000000-0000-4000-8000-000000000003', 5.7, -0.2, 8, 3::smallint) $$),
  'ok 1', 'C''s site lead proposes a pin');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000087',
  $$ select public.reject_site_pin('62000000-0000-4000-8000-00000000000c', 1, 'c4000000-0000-4000-8000-000000000004', 'It''s on the neighbour''s plot.') $$),
  'ok 1', 'the owner rejects it with a reason');
select is((select row(site_pin_status, site_point is null, (select reason from public.site_pin_changes where project_id = '62000000-0000-4000-8000-00000000000c' and rejected_by is not null))::text
           from public.projects where id = '62000000-0000-4000-8000-00000000000c'),
  '(none,t,"It''s on the neighbour''s plot.")', 'back to no pin, with the reason kept');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000087',
  $$ select public.place_pin_by_hand('62000000-0000-4000-8000-00000000000c', 1, 'c4000000-0000-4000-8000-000000000005', 5.7, -0.2) $$),
  'pin_by_hand_not_allowed', 'with a site lead, not by hand until their capture has failed');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000083',
  $$ select public.record_failed_pin_capture('62000000-0000-4000-8000-00000000000c', 'c4000000-0000-4000-8000-000000000006', 24, 1::smallint) $$),
  'ok 1', 'the site lead''s weak capture is recorded');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000087',
  $$ select public.place_pin_by_hand('62000000-0000-4000-8000-00000000000c', 1, 'c4000000-0000-4000-8000-000000000007', 5.7, -0.2) $$),
  'ok 1', 'then the owner places it by hand');

-- 4. Who reads the evidence (section 8; ENG-2; SR-14).
select pg_temp.open_check_in('82000000-0000-4000-8000-0000000000a3', (select a83 from ct), '00000000-0000-4000-8000-000000000083', '62000000-0000-4000-8000-00000000000a', false);
insert into public.capture_flags (subject, subject_id, flags) values ('check_in', '82000000-0000-4000-8000-0000000000a3', '{clock_set_back}');
insert into public.review_items (subject, check_in_id, contract_id, project_id, reasons)
values ('check_in', '82000000-0000-4000-8000-0000000000a3', (select a83 from ct), '62000000-0000-4000-8000-00000000000a', '{clock_set_back}');
insert into public.photo_spots (id, project_id, name, status, proposed_by, approved_by)
values ('92000000-0000-4000-8000-000000000001', '62000000-0000-4000-8000-00000000000a', 'Front wall', 'live', '00000000-0000-4000-8000-000000000082', '00000000-0000-4000-8000-000000000081');
insert into public.photos (id, check_in_id, contract_id, project_id, spot_id, is_reference, storage_path, bytes, sha256, width, height, device_at, ghana_date, payload_hash)
select v.id::uuid, '82000000-0000-4000-8000-000000000082', (select a82 from ct), '62000000-0000-4000-8000-00000000000a', '92000000-0000-4000-8000-000000000001', v.ref,
       case when v.ref then 'projects/62000000-0000-4000-8000-00000000000a/spots/92000000-0000-4000-8000-000000000001/' || v.id || '.jpg'
            else (select a82 from ct)::text || '/' || v.id || '.jpg' end,
       180000, repeat('b', 64), 1600, 1200, '2026-11-23 07:10+00', '2026-11-23', repeat('c', 64)
from (values ('a2000000-0000-4000-8000-000000000001', false), ('a2000000-0000-4000-8000-000000000002', true)) as v (id, ref);

select is(pg_temp.count_as('00000000-0000-4000-8000-000000000083', $$ select id from public.check_ins where project_id = '62000000-0000-4000-8000-00000000000a' $$),
  '1', 'a crew member reads only their own check-ins');
select is(pg_temp.count_as('00000000-0000-4000-8000-000000000081', $$ select id from public.check_ins where project_id = '62000000-0000-4000-8000-00000000000a' $$),
  '2', 'the client reads every check-in on their project');
select is(pg_temp.count_as('00000000-0000-4000-8000-000000000086', $$ select id from public.check_ins where project_id = '62000000-0000-4000-8000-00000000000a' $$),
  '2', 'so does a site supervisor in the organisation');
select is(pg_temp.count_as('00000000-0000-4000-8000-000000000084', $$ select id from public.check_ins where project_id = '62000000-0000-4000-8000-00000000000a' $$),
  '0', 'a crew member on another project reads none');
select is(pg_temp.count_as('00000000-0000-4000-8000-000000000083', $$ select subject_id from public.capture_flags $$),
  '0', 'a crew member never reads capture flags, even their own');
select is(pg_temp.count_as('00000000-0000-4000-8000-000000000083', $$ select id from public.photos where project_id = '62000000-0000-4000-8000-00000000000a' $$),
  '1', 'a crew member on the project sees the spot''s reference photo but not another''s photo');
select is(pg_temp.count_as('00000000-0000-4000-8000-000000000081', $$ select id from public.review_items $$),
  '0', 'review items are the admin''s; parties read a status through review_status()');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000083',
  $$ select 1 from public.review_status('check_in', '82000000-0000-4000-8000-0000000000a3') where status = 'open' $$),
  'ok 1', 'the crew member reads their held check-in''s status');

-- 5. Ending the site lead's contract clears the lead, and consent is withdrawn by the worker.
select is(pg_temp.as_admin(format($$ select public.end_contract(%L, 'completed', 'The walls are done.') $$, (select a82 from ct))), 'ok 1', 'the admin ends the site lead''s contract');
select is(
  (select row(p.site_lead_contract_id is null, (select count(*) from public.audit_log a where a.entity_id = p.id::text and a.action = 'site_lead_cleared' and a.reason = 'The contract ended.'))::text
   from public.projects p where p.id = '62000000-0000-4000-8000-00000000000a'),
  '(t,1)', 'the project no longer has a site lead, audited with why');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000083', $$ select public.withdraw_consent('terms') $$),
  'consent_kind_invalid', 'withdrawing terms is account deletion, not this');

select * from finish();
rollback;
