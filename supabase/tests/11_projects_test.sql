-- Places, trades, organisations and projects (P2 project and crew, step 1; PLAN.md sections 4.1 to
-- 4.3, 8 and 10.1): the reference lists, making and changing a project, the organisation a
-- client's first project makes, who reads what, and the admin's pilot mark.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

-- As in 05_accounts_test.sql: one statement as a Data API role, the way PostgREST runs it. Returns
-- 'ok' and the row count, a wfp_refuse code, or the SQLSTATE of any other error.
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

-- The people:
--   21 the client, an employer with no name yet     24 a crew member (worker)
--   22 another employer                             25 the platform admin
--   23 an employer who already has a name
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000021', '233200900021', now()),
  ('00000000-0000-4000-8000-000000000022', '233200900022', now()),
  ('00000000-0000-4000-8000-000000000023', '233200900023', now()),
  ('00000000-0000-4000-8000-000000000024', '233200900024', now());
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-000000000025', 'admin2@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer'
 where id in ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000023');
update public.profiles set full_name = 'Ama Owusu' where id = '00000000-0000-4000-8000-000000000023';
update public.profiles set is_worker = true, active_role = 'worker' where id = '00000000-0000-4000-8000-000000000024';
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000025');

-- The places and trades every signed-in user reads.
select ok((select count(*) from public.places) > 15000, 'Ghana''s populated places are seeded');
select is(
  (select region from public.places where name = 'Kasoa' and kind = 'town' limit 1),
  'Central',
  'Kasoa is in the Central region'
);
select matches(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ select 1 from public.places where name ilike '%kaso%' $$),
  '^ok [1-9]',
  'a signed-in user finds Kasoa by part of its name'
);
select ok(exists (select from pg_indexes where indexname = 'places_name_trgm_idx'), 'place names have a trigram index');
select is(pg_temp.run_as('anon', null, $$ select 1 from public.places limit 1 $$), '42501', 'anon reads no places');
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000024', $$ select 1 from public.trades where active $$),
  'ok 11',
  'a signed-in user reads the 11 trades'
);
select is(
  (select array_agg(glyph_key order by sort) from public.trades),
  array['mason', 'foreman', 'labourer', 'steelBender', 'carpenter', 'plumber', 'electrician', 'painter', 'tiler', 'welder', 'surveyor'],
  'the trades carry the app''s trade keys'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ insert into public.trades (slug, name_key, glyph_key, sort) values ('x', 'trade.x', 'x', 1) $$),
  '42501',
  'a user can''t add a trade'
);

-- A project, made by the client (21), who has no name yet.
create temporary table kasoa_place on commit drop as select id, point from public.places where name = 'Kasoa' and kind = 'town' limit 1;

select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', format(
    $$ select public.create_project('10000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, 'GA-543-0125', 31::smallint, '07:00', '16:00', '2026-11-23') $$,
    (select id from kasoa_place)
  )),
  'name_required',
  'a client without a name is asked for the one the crew will see'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', format(
    $$ select public.create_project('10000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, 'GA-543-0125', 31::smallint, '07:00', '16:00', '2026-11-23', 'Akosua Mensah') $$,
    (select id from kasoa_place)
  )),
  'ok 1',
  'the client makes their project'
);
select is(
  (select row(o.type, o.name, m.role, m.status)::text
   from public.projects p join public.organizations o on o.id = p.org_id join public.org_members m on m.org_id = o.id
   where p.id = '10000000-0000-4000-8000-000000000001'),
  '(individual,,owner,active)',
  'the first project makes the client''s individual organisation, with them as its owner and no name of its own'
);
select is((select full_name from public.profiles where id = '00000000-0000-4000-8000-000000000021'), 'Akosua Mensah', 'the client''s profile takes the name they gave');
select ok(
  (select extensions.st_equals(p.approx_point::extensions.geometry, k.point::extensions.geometry) from public.projects p, kasoa_place k where p.id = '10000000-0000-4000-8000-000000000001'),
  'the approximate site point is the chosen place''s point'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', format(
    $$ select public.create_project('10000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, 'GA-543-0125', 31::smallint, '07:00', '16:00', '2026-11-23', 'Akosua Mensah') $$,
    (select id from kasoa_place)
  )),
  'ok 1',
  'the same create again is a replay'
);
select is((select count(*) from public.projects where org_id in (select org_id from public.org_members where profile_id = '00000000-0000-4000-8000-000000000021')), 1::bigint, 'the replay made no second project');
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select public.create_project('10000000-0000-4000-8000-000000000001', 'Mine', null, null, null, 31::smallint, '07:00', '16:00', null, 'Kwesi') $$),
  'command_id_reused',
  'another employer can''t reuse the id'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ select public.create_project('10000000-0000-4000-8000-000000000002', 'Shop in Weija', null, null, null, 63::smallint, '08:00', '17:00', null) $$),
  'ok 1',
  'the client makes a second project without a place'
);
select is(
  (select count(distinct org_id) from public.projects where created_by = '00000000-0000-4000-8000-000000000021'),
  1::bigint,
  'both projects belong to the same organisation'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000023', $$ select public.create_project('10000000-0000-4000-8000-000000000003', 'Flat', null, null, null, 31::smallint, '07:00', '16:00', null) $$),
  'ok 1',
  'an employer who has a name needn''t give one'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000024', $$ select public.create_project('10000000-0000-4000-8000-000000000004', 'Mine', null, null, null, 31::smallint, '07:00', '16:00', null, 'Kofi') $$),
  'employer_required',
  'a worker can''t make a project'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select public.create_project('10000000-0000-4000-8000-000000000005', 'Mine', gen_random_uuid(), null, null, 31::smallint, '07:00', '16:00', null, 'Kwesi') $$),
  'place_unknown',
  'an unknown place is refused'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select public.create_project(null, 'Mine', null, null, null, 31::smallint, '07:00', '16:00', null, 'Kwesi') $$),
  'command_id_required',
  'a create needs its id'
);

-- The table's checks hold even for a caller that skips the app's own validation.
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select public.create_project('10000000-0000-4000-8000-000000000006', 'Mine', null, null, 'GA5430125', 31::smallint, '07:00', '16:00', null, 'Kwesi') $$),
  '23514',
  'a malformed GhanaPost GPS code is refused'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select public.create_project('10000000-0000-4000-8000-000000000006', 'Mine', null, null, null, 31::smallint, '16:00', '07:00', null, 'Kwesi') $$),
  '23514',
  'working hours must end after they start'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select public.create_project('10000000-0000-4000-8000-000000000006', 'Mine', null, null, null, 0::smallint, '07:00', '16:00', null, 'Kwesi') $$),
  '23514',
  'a project works on at least one day'
);

-- Who reads what (section 8).
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ select 1 from public.projects $$),
  'ok 2',
  'the client reads their two projects'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select 1 from public.projects $$),
  'ok 0',
  'another employer reads none of them'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000024', $$ select 1 from public.projects $$),
  'ok 0',
  'a worker with no contract reads none'
);
select is(
  -- This test's own projects only, so rows the local stack already holds don't change the count.
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000025', $$ select 1 from public.projects where id::text like '10000000-0000-4000-8000-%' $$, '{"aal": "aal2", "wfp_admin": true}'),
  'ok 3',
  'the admin reads every project'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ select 1 from public.organizations join public.org_members on org_members.org_id = organizations.id $$),
  'ok 1',
  'the client reads their organisation and its one member'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select 1 from public.organizations $$),
  'ok 0',
  'another employer reads no other organisation'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ update public.projects set is_pilot = true $$),
  '42501',
  'the client can''t write a project directly'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ insert into public.org_members (org_id, profile_id, role) select org_id, '00000000-0000-4000-8000-000000000022', 'admin' from public.org_members $$),
  '42501',
  'the client can''t add a member directly'
);

-- Changing a project.
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', format(
    $$ select public.update_project('10000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, 'Behind the school', 'GA-543-0125', 63::smallint, '07:00', '15:30', '2026-11-23') $$,
    (select id from kasoa_place)
  )),
  'ok 1',
  'the client changes their project'
);
select is(
  (select row(address_text, working_days, working_hours_end)::text from public.projects where id = '10000000-0000-4000-8000-000000000001'),
  '("Behind the school",63,15:30:00)',
  'the change is saved'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000022', $$ select public.update_project('10000000-0000-4000-8000-000000000001', 'Taken', null, null, null, 31::smallint, '07:00', '16:00', null) $$),
  'project_missing',
  'someone else''s project is missing to another employer'
);
update public.projects set status = 'closed' where id = '10000000-0000-4000-8000-000000000002';
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ select public.update_project('10000000-0000-4000-8000-000000000002', 'Shop', null, null, null, 31::smallint, '07:00', '16:00', null) $$),
  'project_closed',
  'a closed project can''t change'
);

-- The admin's pilot mark (section 10.1).
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000021', $$ select public.set_project_pilot('10000000-0000-4000-8000-000000000001', true) $$),
  'admin_required',
  'the client can''t mark their own project for the pilot'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000025', $$ select public.set_project_pilot('10000000-0000-4000-8000-000000000001', true) $$, '{"wfp_admin": true}'),
  'admin_required',
  'an admin on a one-factor session can''t either'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000025', $$ select public.set_project_pilot('10000000-0000-4000-8000-000000000001', true) $$, '{"aal": "aal2", "wfp_admin": true}'),
  'ok 1',
  'the admin marks the project for the pilot'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000025', $$ select public.set_project_pilot(gen_random_uuid(), true) $$, '{"aal": "aal2", "wfp_admin": true}'),
  'project_missing',
  'an unknown project is missing'
);

select * from finish();
rollback;
