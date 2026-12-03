-- Organisations (combined slice 1, part 1; PLAN.md sections 4.1 and 8; SUPER_PROMPT 5.3's steps 1
-- and 2): setting up a company or an individual, the profile and when it locks, the employer card,
-- the team's reads by role, logos, and projects made by a team's editors with an end date.
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

-- As in 27_documents_test.sql: one statement as a Data API role. Returns 'ok' and the row count, a
-- wfp_refuse code, or the SQLSTATE of any other error.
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

-- The organisation a person owns.
create function pg_temp.org_of(p_who text) returns uuid
language sql
as $$
  select m.org_id from public.org_members m
  where m.profile_id = ('00000000-0000-4000-8000-000000000' || p_who)::uuid and m.role = 'owner'
$$;

-- A file in a company's logos folder, put there as the bucket's owner would.
create function pg_temp.logo(p_org uuid, p_file text, p_age interval default '0') returns text
language sql
as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata, created_at)
  values ('logos', p_org::text || '/' || p_file || '.png', null, '{"size": 20000, "mimetype": "image/png"}', now() - p_age)
  returning name;
$$;

-- The people:
--   281 Ama, who sets up a company        282 Kwame, an individual employer
--   283 Esi, Ama's hiring manager          284 Kojo, Ama's site supervisor
--   285 Yaw, a worker outside both
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000281', '233200928001', now()),
  ('00000000-0000-4000-8000-000000000282', '233200928002', now()),
  ('00000000-0000-4000-8000-000000000283', '233200928003', now()),
  ('00000000-0000-4000-8000-000000000284', '233200928004', now()),
  ('00000000-0000-4000-8000-000000000285', '233200928005', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Ama Owusu' where id = pg_temp.uid('281');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Kwame Asare' where id = pg_temp.uid('282');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Esi Darko' where id = pg_temp.uid('283');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Kojo Antwi' where id = pg_temp.uid('284');
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Yaw Mensah' where id = pg_temp.uid('285');

-- 1. Setting up (SUPER_PROMPT 5.3, step 1).
select is(pg_temp.as_user('285', $$ select public.set_up_organization('company', 'Yaw Ltd') $$), 'employer_required', 'a worker sets up no organisation');
select is(pg_temp.as_user('281', $$ select public.set_up_organization('company', '  ') $$), 'company_name_invalid', 'a company needs its name');
select is(pg_temp.as_user('281', $$ select public.set_up_organization('company', repeat('B', 121)) $$), 'company_name_invalid', 'of at most 120 characters');
select is(pg_temp.as_user('281', $$ select public.set_up_organization('company', 'Owusu Builders Ltd') $$), 'ok 1', 'Ama sets up her company');
select is(
  (select o.type::text || ' ' || o.name || ' ' || o.verification_status::text from public.organizations o where o.id = pg_temp.org_of('281')),
  'company Owusu Builders Ltd unverified',
  'the company is unverified, with Ama as its owner'
);
select is(pg_temp.as_user('281', $$ select public.set_up_organization('company', 'Owusu Builders Ltd') $$), 'ok 1', 'setting up again with the same answers is safe');
select is((select count(*)::int from public.org_members m where m.profile_id = pg_temp.uid('281')), 1, 'and makes no second organisation');
select is(pg_temp.as_user('282', $$ select public.set_up_organization('individual', 'ignored') $$), 'ok 1', 'Kwame sets up as an individual');
select is((select o.name from public.organizations o where o.id = pg_temp.org_of('282')), null, 'an individual organisation keeps no name of its own');

-- 2. The card (section 4.1's org_cards).
select is(
  (select c.type::text || ' ' || c.name || ' ' || c.verified::text from public.org_cards c where c.org_id = pg_temp.org_of('281')),
  'company Owusu Builders Ltd false',
  'the company card carries its name, unverified'
);
select is((select c.name from public.org_cards c where c.org_id = pg_temp.org_of('282')), 'Kwame Asare', 'an individual card carries their name');
update public.profiles set full_name = 'Kwame K. Asare' where id = pg_temp.uid('282');
select is((select c.name from public.org_cards c where c.org_id = pg_temp.org_of('282')), 'Kwame K. Asare', 'and follows a change of name');
select is(pg_temp.as_user('285', format('select 1 from public.org_cards where org_id = %L', pg_temp.org_of('281'))), 'ok 1', 'any signed-in user reads a card');
select is(pg_temp.as_user('285', format('select 1 from public.organizations where id = %L', pg_temp.org_of('281'))), 'ok 0', 'but not the organisation behind it');
select is(
  pg_temp.run_as('anon', null, format('select 1 from public.org_cards where org_id = %L', pg_temp.org_of('281'))),
  '42501',
  'someone signed out reads no card'
);

-- 3. The profile (SUPER_PROMPT 5.3, step 2).
select is(
  pg_temp.as_user('281', format($$ select public.update_organization(%L, 'Owusu Builders Ltd', 'Construction', 'eleven_to_fifty', '12 Ring Road, Kasoa', null,
    'https://owusubuilders.com.gh', 'Houses and shops in the Central Region.', array['houses', 'commercial', 'houses']::public.org_project_type[], 'cs123456789', 'c0012345678') $$, pg_temp.org_of('281'))),
  'ok 1',
  'Ama saves the profile'
);
select is(
  (select o.registration_number || ' ' || o.tin || ' ' || array_to_string(o.project_types, ',') from public.organizations o where o.id = pg_temp.org_of('281')),
  'CS123456789 C0012345678 houses,commercial',
  'business numbers in capitals, project types once each'
);
select is(
  pg_temp.as_user('281', format($$ select public.update_organization(%L, 'Owusu Builders Ltd', null, null, null, null, null, null, null, null, 'C123') $$, pg_temp.org_of('281'))),
  '23514',
  'a TIN that is not a letter and ten digits is refused'
);
select is(
  pg_temp.as_user('281', format($$ select public.update_organization(%L, 'Owusu Builders Ltd', null, null, null, null, 'owusubuilders', null, null, null, null) $$, pg_temp.org_of('281'))),
  '23514',
  'so is a website without its address scheme'
);
select is(
  pg_temp.as_user('285', format($$ select public.update_organization(%L, 'Taken Over', null, null, null, null, null, null, null, null, null) $$, pg_temp.org_of('281'))),
  'organization_missing',
  'someone outside the organisation changes nothing'
);
select is(
  pg_temp.as_user('282', format($$ select public.update_organization(%L, 'A Name', 'Construction', 'one', null, null, null, 'Small jobs around Kasoa.', null, 'BN1234', null) $$, pg_temp.org_of('282'))),
  'ok 1',
  'Kwame saves his note'
);
select is(
  (select coalesce(o.industry, '-') || ' ' || coalesce(o.registration_number, '-') || ' ' || o.description from public.organizations o where o.id = pg_temp.org_of('282')),
  '- - Small jobs around Kasoa.',
  'an individual keeps their note, and no company fields'
);

-- Once a check is pending, the name and business numbers it looks at stay as submitted.
update public.organizations set verification_status = 'pending' where id = pg_temp.org_of('281');
select is(
  pg_temp.as_user('281', format($$ select public.update_organization(%L, 'Another Name Ltd', 'Construction', 'eleven_to_fifty', '12 Ring Road, Kasoa', null,
    'https://owusubuilders.com.gh', 'Houses and shops.', array['houses']::public.org_project_type[], 'CS123456789', 'C0012345678') $$, pg_temp.org_of('281'))),
  'organization_locked',
  'a pending company keeps its name'
);
select is(
  pg_temp.as_user('281', format($$ select public.update_organization(%L, 'Owusu Builders Ltd', 'Construction', 'eleven_to_fifty', '12 Ring Road, Kasoa', null,
    'https://owusubuilders.com.gh', 'Houses and shops.', array['houses']::public.org_project_type[], 'CS123456789', 'C0012345678') $$, pg_temp.org_of('281'))),
  'ok 1',
  'but its description still changes'
);
select is(pg_temp.as_user('281', $$ select public.set_up_organization('individual') $$), 'organization_locked', 'and its type stays');
update public.organizations set verification_status = 'unverified' where id = pg_temp.org_of('281');

-- 4. The team reads by role (section 8). Invites arrive in part 2; here the members are added directly.
insert into public.org_members (org_id, profile_id, role) values
  (pg_temp.org_of('281'), pg_temp.uid('283'), 'hiring_manager'),
  (pg_temp.org_of('281'), pg_temp.uid('284'), 'site_supervisor');
select is(pg_temp.as_user('283', format('select 1 from public.org_members where org_id = %L', pg_temp.org_of('281'))), 'ok 3', 'the hiring manager reads the whole team');
select is(pg_temp.as_user('284', format('select 1 from public.org_members where org_id = %L', pg_temp.org_of('281'))), 'ok 1', 'the site supervisor reads only their own row');
select is(pg_temp.as_user('285', format('select 1 from public.org_members where org_id = %L', pg_temp.org_of('281'))), 'ok 0', 'someone outside reads none');
select is(pg_temp.as_user('281', $$ select public.set_up_organization('individual') $$), 'organization_has_team', 'a company with a team stays a company');

-- 5. Logos (section 4.1's buckets).
select is(
  pg_temp.as_user('281', format($$ select public.set_organization_logo(%L, %L) $$, pg_temp.org_of('281'), pg_temp.org_of('281') || '/2c1f6b8e-6d4c-4f1a-9a37-3f0c1e2d4b51.png')),
  'logo_not_uploaded',
  'a logo has to be uploaded first'
);
select pg_temp.logo(pg_temp.org_of('281'), '2c1f6b8e-6d4c-4f1a-9a37-3f0c1e2d4b51');
select is(
  pg_temp.as_user('281', format($$ select public.set_organization_logo(%L, %L) $$, pg_temp.org_of('281'), pg_temp.org_of('281') || '/2c1f6b8e-6d4c-4f1a-9a37-3f0c1e2d4b51.png')),
  'ok 1',
  'the owner names an uploaded logo'
);
select is((select c.logo_path from public.org_cards c where c.org_id = pg_temp.org_of('281')), pg_temp.org_of('281') || '/2c1f6b8e-6d4c-4f1a-9a37-3f0c1e2d4b51.png', 'and the card shows it');
select pg_temp.logo(pg_temp.org_of('281'), '7d9e1a2b-3c4d-4e5f-8a6b-9c0d1e2f3a4b');
select is(
  pg_temp.as_user('281', format($$ select public.set_organization_logo(%L, %L) $$, pg_temp.org_of('281'), pg_temp.org_of('281') || '/7d9e1a2b-3c4d-4e5f-8a6b-9c0d1e2f3a4b.png')),
  'ok 1',
  'a new logo replaces it'
);
select is(
  (select s.reason from private.storage_deletions s where s.bucket_id = 'logos' and s.name = pg_temp.org_of('281') || '/2c1f6b8e-6d4c-4f1a-9a37-3f0c1e2d4b51.png'),
  'logo_replaced',
  'and the old one goes to storage-sweep'
);
select is(
  pg_temp.as_user('282', format($$ select public.set_organization_logo(%L, null) $$, pg_temp.org_of('282'))),
  'company_required',
  'an individual has no logo'
);
select is(
  pg_temp.as_user('281', format($$ insert into storage.objects (bucket_id, name, owner_id) values ('logos', %L, %L) $$,
    pg_temp.org_of('281') || '/4e5f6a7b-8c9d-4e0f-a1b2-c3d4e5f6a7b8.jpg', pg_temp.uid('281'))),
  'ok 1',
  'the owner uploads to the company''s logos folder'
);
select is(
  pg_temp.as_user('283', format($$ insert into storage.objects (bucket_id, name, owner_id) values ('logos', %L, %L) $$,
    pg_temp.org_of('281') || '/5f6a7b8c-9d0e-4f1a-b2c3-d4e5f6a7b8c9.jpg', pg_temp.uid('283'))),
  '42501',
  'the hiring manager does not'
);
select is(
  pg_temp.as_user('281', format($$ insert into storage.objects (bucket_id, name, owner_id) values ('logos', %L, %L) $$,
    pg_temp.org_of('282') || '/6a7b8c9d-0e1f-4a2b-c3d4-e5f6a7b8c9d0.jpg', pg_temp.uid('281'))),
  '42501',
  'nor into another organisation''s folder'
);
select pg_temp.logo(pg_temp.org_of('281'), '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1e', '2 days');
select private.logos_unused_cleanup();
select is(
  (select s.reason from private.storage_deletions s where s.bucket_id = 'logos' and s.name = pg_temp.org_of('281') || '/8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1e.png'),
  'logo_unused',
  'a logo no card names after a day goes to storage-sweep'
);
select is(
  (select count(*)::int from private.storage_deletions s where s.bucket_id = 'logos' and s.name = pg_temp.org_of('281') || '/7d9e1a2b-3c4d-4e5f-8a6b-9c0d1e2f3a4b.png'),
  0,
  'the named one stays'
);

-- 6. Projects (1.5): made by the team's editors in their organisation, with an end date. Esi has no
-- name yet, so the form asks for it, and it's kept (/qa ISSUE-003, 3 Dec 2026).
update public.profiles set full_name = null where id = pg_temp.uid('283');
select is(
  pg_temp.as_user('283', format($$ select public.create_project_v2('9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d', 'Shops at Kasoa', null, null, null, 31::smallint, '07:00', '17:00',
    '2027-01-04', ' Esi Darko ', '2027-03-31', %L) $$, pg_temp.org_of('281'))),
  'ok 1',
  'the hiring manager makes a project in the company'
);
select is(
  (select p.org_id::text || ' ' || p.end_date::text from public.projects p where p.id = '9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d'),
  pg_temp.org_of('281')::text || ' 2027-03-31',
  'in Ama''s organisation, with its end date'
);
select is((select count(*)::int from public.org_members m where m.profile_id = pg_temp.uid('283')), 1, 'and without an organisation of her own');
-- Regression: ISSUE-003 — a team member's name given with their first project was dropped
-- Found by /qa on 2026-12-03
select is((select p.full_name from public.profiles p where p.id = pg_temp.uid('283')), 'Esi Darko', 'the name she gave with it is kept');
select is(
  pg_temp.as_user('284', format($$ select public.create_project_v2('0b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e', 'Not Mine', null, null, null, 31::smallint, '07:00', '17:00',
    null, null, null, %L) $$, pg_temp.org_of('281'))),
  'organization_missing',
  'the site supervisor makes none'
);
select is(
  pg_temp.as_user('283', $$ select public.update_project_v2('9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d', 'Shops at Kasoa', null, null, null, 31::smallint, '07:00', '17:00', '2027-01-04', '2026-12-31') $$),
  '23514',
  'an end date before the start is refused'
);
-- PLAN.md rule 7: the app already in the field edits with update_project, which knows no end date.
select is(
  pg_temp.as_user('283', $$ select public.update_project('9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d', 'Shops at Kasoa Junction', null, null, null, 31::smallint, '07:00', '17:00', '2027-01-04') $$),
  'ok 1',
  'the app in the field renames the project'
);
select is(
  (select p.name || ' ' || p.end_date from public.projects p where p.id = '9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d'),
  'Shops at Kasoa Junction 2027-03-31',
  'and leaves its end date alone'
);
select is(pg_temp.as_user('284', $$ select 1 from public.projects where id = '9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d' $$), 'ok 1', 'the site supervisor reads the company''s project');

select * from finish();
rollback;
