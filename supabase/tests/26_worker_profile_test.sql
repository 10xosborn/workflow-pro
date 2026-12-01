-- The worker's profile (slice 1.2, steps 1 to 3 and 6; PLAN.md sections 4.1, 4.2, 8, 9.5 and 13):
-- the worker's own rows and the writes they may not make, the skills list, the completeness meter,
-- publishing, the card and who reads it, availability, the portraits bucket, and account deletion.
begin;
create extension if not exists pgtap with schema extensions;
select plan(101);

-- As in 05_accounts_test.sql: one statement as a Data API role. Returns 'ok' and the row count, a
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

-- One of this test's people, by the last three digits of their id.
create function pg_temp.as_user(p_who text, p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-000000000' || p_who)::uuid, p_sql) $$;

-- The admin, as the panel calls: a two-factor session with the admin claim.
create function pg_temp.as_admin(p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000265', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- The params a refusal carries, for one statement as one of this test's people.
create function pg_temp.refusal_params(p_who text, p_sql text) returns jsonb
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', '00000000-0000-4000-8000-000000000' || p_who, 'aal', 'aal1')::text, true);
  set local role authenticated;
  execute p_sql;
  reset role;
  return null;
exception when sqlstate 'PGRST' then
  return (sqlerrm::jsonb ->> 'details')::jsonb -> 'params';
end;
$$;

-- The people:
--   261 Ama, a worker who builds and publishes her profile     262 Yaw, another worker
--   263 Efua, owner of a verified organisation                  264 Kojo, owner of an unverified one
--   265 the platform admin                                      266 Abena, the verified organisation's site supervisor
--   267 Kwesi, its hiring manager                               268 Esi, a client whose pilot project Ama works on
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000261', '233200926001', now()),
  ('00000000-0000-4000-8000-000000000262', '233200926002', now()),
  ('00000000-0000-4000-8000-000000000263', '233200926003', now()),
  ('00000000-0000-4000-8000-000000000264', '233200926004', now()),
  ('00000000-0000-4000-8000-000000000266', '233200926006', now()),
  ('00000000-0000-4000-8000-000000000267', '233200926007', now()),
  ('00000000-0000-4000-8000-000000000268', '233200926008', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000265', 'admin26@example.com', now());
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Ama Owusu' where id = '00000000-0000-4000-8000-000000000261';
update public.profiles set is_worker = true, active_role = 'worker' where id = '00000000-0000-4000-8000-000000000262';
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Efua Asante' where id = '00000000-0000-4000-8000-000000000263';
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Kojo Badu' where id = '00000000-0000-4000-8000-000000000264';
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Abena Ofori' where id = '00000000-0000-4000-8000-000000000266';
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Kwesi Arthur' where id = '00000000-0000-4000-8000-000000000267';
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Esi Quaye' where id = '00000000-0000-4000-8000-000000000268';
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000265');

-- Organisation verification is 1.4, so the test sets both organisations up as it would leave them.
insert into public.organizations (id, type, name, verification_status, verified_at, created_by) values
  ('61000000-0000-4000-8000-000000000001', 'company', 'Asante Builders', 'approved', now(), '00000000-0000-4000-8000-000000000263'),
  ('61000000-0000-4000-8000-000000000002', 'company', 'Badu Homes', 'unverified', null, '00000000-0000-4000-8000-000000000264');
insert into public.org_members (org_id, profile_id, role) values
  ('61000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000263', 'owner'),
  ('61000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000266', 'site_supervisor'),
  ('61000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000267', 'hiring_manager'),
  ('61000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000264', 'owner');

create temporary table ids on commit drop as
select
  (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1) as kasoa,
  (select id from public.trades where slug = 'mason') as mason,
  (select id from public.trades where slug = 'carpenter') as carpenter,
  (select id from public.trades where slug = 'tiler') as tiler,
  (select id from public.trades where slug = 'painter') as painter,
  (select id from public.trades where slug = 'welder') as welder,
  (select id from public.skills where name_key = 'skill.mason.blockLaying') as block_laying,
  (select id from public.skills where name_key = 'skill.tiler.floors') as tile_floors,
  (select id from public.skills where name_key = 'skill.welder.arcWelding') as arc_welding;

-- The Ghana clock stands at Monday 30 Nov 2026, 09:00, until the portraits job below.
do $$ begin perform set_config('app.now', '2026-11-30 09:00+00', true); end $$;

-- 1. The card's columns, and the skills list (step 2).
select columns_are(
  'public', 'worker_cards',
  array['worker_id', 'full_name', 'portrait_path', 'area_label', 'trades', 'skills', 'years_experience', 'languages', 'badges',
        'other_certificates', 'rating_average', 'rating_count', 'completed_contracts', 'published', 'updated_at'],
  'the card holds only its listed columns: no phone, point, document or expected rate'
);
select is(
  (select count(*) from public.trades t where t.active and (select count(*) from public.skills s where s.trade_id = t.id and not s.is_custom) < 6),
  0::bigint,
  'every trade has its skills, six or more'
);
select is((select count(*) from public.skills where not is_custom), 71::bigint, 'the list seeds 71 skills, each under the trade its key names');

-- 2. The worker's own profile row, the meter on it, and the writes nobody may make.
select is(pg_temp.as_user('262', $$ insert into public.worker_profiles (profile_id) values (auth.uid()) $$), 'ok 1', 'a worker starts their profile');
select is(
  (select completeness_pct || ' ' || array_to_string(missing, ',') from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000262'),
  '0 name,area,portrait,primary_trade,skills,years,languages,working_days,job_types,daily_rate,travel_radius,available_from,work_history',
  'an empty profile is 0% filled, with all thirteen fields missing, in order'
);
select is(
  pg_temp.as_user('261', $$ insert into public.worker_profiles (profile_id, years_experience, job_types) values (auth.uid(), 6, '{contract,day_labour,contract}') $$),
  'ok 1',
  'Ama starts hers with her years and job types'
);
select is(
  (select job_types::text from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261'),
  '{contract,day_labour}',
  'each job type is kept once, in the order chosen'
);
select is(
  (select completeness_pct || ' ' || array_to_string(missing, ',') from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261'),
  '23 area,portrait,primary_trade,skills,languages,working_days,daily_rate,travel_radius,available_from,work_history',
  'a partial profile counts its name, years and job types: 3 of 13'
);
select is(pg_temp.as_user('261', $$ update public.worker_profiles set published_at = now() where profile_id = auth.uid() $$), '42501', 'a worker can''t set published_at');
select is(pg_temp.as_user('261', $$ update public.worker_profiles set completeness_pct = 100 where profile_id = auth.uid() $$), '42501', 'nor completeness_pct');
select is(pg_temp.as_user('261', $$ update public.worker_profiles set missing = '{}' where profile_id = auth.uid() $$), '42501', 'nor the list of what''s missing');
select is(
  pg_temp.as_user('261', $$ update public.worker_profiles set availability = 'busy_until', busy_until = '2026-12-07' where profile_id = auth.uid() $$),
  '42501',
  'nor the availability, which has its own command'
);
select is(pg_temp.as_user('261', $$ insert into public.worker_profiles (profile_id) values ('00000000-0000-4000-8000-000000000262') $$), '42501', 'nor start another worker''s profile');
select is(pg_temp.as_user('261', $$ update public.worker_profiles set years_experience = 1 where profile_id = '00000000-0000-4000-8000-000000000262' $$), 'ok 0', 'nor change one');
select is(pg_temp.as_user('261', $$ update public.worker_profiles set travel_radius_km = 0 where profile_id = auth.uid() $$), '23514', 'a travel radius under 1 km is refused');
select is(pg_temp.as_user('261', $$ update public.worker_profiles set travel_radius_km = 201 where profile_id = auth.uid() $$), '23514', 'and one over 200 km');
select is(pg_temp.as_user('261', $$ update public.worker_profiles set expected_daily_pesewas = -15000 where profile_id = auth.uid() $$), '23514', 'and a negative amount');
select is(pg_temp.as_user('263', $$ insert into public.worker_profiles (profile_id) values (auth.uid()) $$), '42501', 'someone who isn''t a worker can''t start one');
select is(pg_temp.as_user('261', $$ delete from public.worker_profiles where profile_id = auth.uid() $$), '42501', 'the profile row isn''t deleted directly');

-- 3. Trades: a primary and up to two more.
select is(pg_temp.as_user('261', format($$ insert into public.worker_trades (worker_id, trade_id, is_primary) values (auth.uid(), %L, true) $$, (select mason from ids))), 'ok 1', 'Ama''s primary trade is mason');
select is(pg_temp.as_user('261', format($$ insert into public.worker_trades (worker_id, trade_id, is_primary) values (auth.uid(), %L, true) $$, (select carpenter from ids))), '23505', 'a second primary trade is refused');
select is(
  pg_temp.as_user('261', format($$ insert into public.worker_trades (worker_id, trade_id, is_primary) values (auth.uid(), %L, false), (auth.uid(), %L, false) $$, (select carpenter from ids), (select tiler from ids))),
  'ok 2',
  'she adds two more'
);
select is(pg_temp.as_user('261', format($$ insert into public.worker_trades (worker_id, trade_id, is_primary) values (auth.uid(), %L, false) $$, (select painter from ids))), 'trade_limit', 'a third secondary trade is refused');
select is(pg_temp.as_user('261', $$ insert into public.worker_trades (worker_id, trade_id, is_primary) values (auth.uid(), gen_random_uuid(), false) $$), 'trade_unknown', 'a trade that isn''t on the list is refused');
select is(pg_temp.as_user('261', format($$ insert into public.worker_trades (worker_id, trade_id, is_primary) values ('00000000-0000-4000-8000-000000000262', %L, true) $$, (select mason from ids))), '42501', 'nobody adds a trade to another worker');
select is(pg_temp.as_admin(format($$ insert into public.worker_trades (worker_id, trade_id, is_primary) values ('00000000-0000-4000-8000-000000000261', %L, false) $$, (select painter from ids))), '42501', 'the admin reads the rows but doesn''t write them');
do $$
begin
  perform pg_temp.as_user('261', format($q$ update public.worker_trades set is_primary = false where worker_id = auth.uid() and trade_id = %L $q$, (select mason from ids)));
  perform pg_temp.as_user('261', format($q$ update public.worker_trades set is_primary = true where worker_id = auth.uid() and trade_id = %L $q$, (select carpenter from ids)));
end
$$;
select is(
  (select string_agg(t.slug || case when wt.is_primary then '*' else '' end, ',' order by t.sort)
   from public.worker_trades wt join public.trades t on t.id = wt.trade_id where wt.worker_id = '00000000-0000-4000-8000-000000000261'),
  'mason,carpenter*,tiler',
  'the primary moves to another of her trades in two writes, with three trades held'
);
do $$
begin
  perform pg_temp.as_user('261', format($q$ update public.worker_trades set is_primary = false where worker_id = auth.uid() and trade_id = %L $q$, (select carpenter from ids)));
  perform pg_temp.as_user('261', format($q$ update public.worker_trades set is_primary = true where worker_id = auth.uid() and trade_id = %L $q$, (select mason from ids)));
end
$$;

-- 4. Skills: from her trades' lists, and her own, waiting for review.
select is(pg_temp.as_user('261', format($$ insert into public.worker_skills (worker_id, skill_id) values (auth.uid(), %L) $$, (select block_laying from ids))), 'ok 1', 'Ama lists block laying');
select is(pg_temp.as_user('261', format($$ insert into public.worker_skills (worker_id, skill_id) values (auth.uid(), %L) $$, (select arc_welding from ids))), 'skill_not_allowed', 'a skill from a trade she doesn''t have is refused');
select is(pg_temp.as_user('261', format($$ select public.add_custom_skill(%L, '  Kerb   laying ') $$, (select mason from ids))), 'ok 1', 'she adds a skill of her own');
select is(
  (select s.custom_name || ' ' || s.moderation_status || ' ' || exists (select from public.worker_skills ws where ws.skill_id = s.id and ws.worker_id = s.created_by)::text
   from public.skills s where s.is_custom and s.created_by = '00000000-0000-4000-8000-000000000261'),
  'Kerb laying pending true',
  'it is saved tidied, waiting for review, and on her profile'
);
do $$ begin perform pg_temp.as_user('261', format($q$ select public.add_custom_skill(%L, 'KERB LAYING') $q$, (select mason from ids))); end $$;
select is((select count(*) from public.skills where is_custom and created_by = '00000000-0000-4000-8000-000000000261'), 1::bigint, 'the same name again, in any case, is the one she has');
select is(pg_temp.as_user('261', format($$ select public.add_custom_skill(%L, 'x') $$, (select mason from ids))), 'custom_skill_invalid', 'a name under 2 characters is refused');
select is(pg_temp.as_user('261', format($$ select public.add_custom_skill(%L, 'Gates') $$, (select welder from ids))), 'trade_unknown', 'and one for a trade she doesn''t have');
do $$
begin
  perform pg_temp.as_user('261', format($q$ select public.add_custom_skill(%L, 'Mosaic') $q$, (select tiler from ids)));
  perform pg_temp.as_user('261', format($q$ select public.add_custom_skill(%L, 'Arches') $q$, (select mason from ids)));
  perform pg_temp.as_user('261', format($q$ select public.add_custom_skill(%L, 'Chimneys') $q$, (select mason from ids)));
  perform pg_temp.as_user('261', format($q$ select public.add_custom_skill(%L, 'Staircases') $q$, (select carpenter from ids)));
end
$$;
select is(pg_temp.as_user('261', format($$ select public.add_custom_skill(%L, 'Wells') $$, (select mason from ids))), 'custom_skill_limit', 'five may wait at once');
select is(pg_temp.as_user('262', $$ select 1 from public.skills where is_custom $$), 'ok 0', 'another worker doesn''t see her waiting skills');
do $$ begin perform pg_temp.as_user('262', format($q$ insert into public.worker_trades (worker_id, trade_id, is_primary) values (auth.uid(), %L, true) $q$, (select mason from ids))); end $$;
select is(
  pg_temp.as_user('262', format($$ insert into public.worker_skills (worker_id, skill_id) values (auth.uid(), %L) $$, (select id from public.skills where custom_name = 'Kerb laying'))),
  'skill_not_allowed',
  'nor lists one, though he is a mason too'
);
select is(
  pg_temp.as_user('261', format($$ delete from public.worker_skills where worker_id = auth.uid() and skill_id = %L $$, (select id from public.skills where custom_name = 'Arches'))),
  'ok 1',
  'she takes a skill off her profile'
);
select is((select count(*) from public.skills where custom_name = 'Arches'), 0::bigint, 'a waiting custom skill she no longer lists goes');
do $$ begin perform pg_temp.as_user('261', format($q$ insert into public.worker_skills (worker_id, skill_id) values (auth.uid(), %L) $q$, (select tile_floors from ids))); end $$;
select is(pg_temp.as_user('261', format($$ delete from public.worker_trades where worker_id = auth.uid() and trade_id = %L $$, (select tiler from ids))), 'ok 1', 'she drops tiling');
select is(
  array[
    (select count(*) from public.worker_skills ws join public.skills s on s.id = ws.skill_id
     where ws.worker_id = '00000000-0000-4000-8000-000000000261' and s.trade_id = (select tiler from ids)),
    (select count(*) from public.skills where custom_name = 'Mosaic')
  ],
  array[0, 0]::bigint[],
  'a trade that goes takes its skills with it, and its waiting custom skill'
);

-- 5. Work history: up to 20 jobs.
select is(
  pg_temp.as_user('261', $$ insert into public.work_history (worker_id, role, company_or_project, years, town) values (auth.uid(), 'Mason', 'Kasoa market stalls', 2, 'Kasoa') $$),
  'ok 1',
  'Ama adds a job to her history'
);
select is(
  pg_temp.as_user('261', $$ insert into public.work_history (worker_id, role, company_or_project, years) select auth.uid(), 'Mason', 'Job ' || n, 1 from generate_series(1, 19) n $$),
  'ok 19',
  'up to 20 in all'
);
select is(
  pg_temp.as_user('261', $$ insert into public.work_history (worker_id, role, company_or_project, years) values (auth.uid(), 'Mason', 'One more', 1) $$),
  'work_history_limit',
  'a 21st is refused'
);
select is(pg_temp.as_user('261', $$ delete from public.work_history where worker_id = auth.uid() and company_or_project like 'Job %' $$), 'ok 19', 'she deletes jobs from it');
select is(pg_temp.as_user('261', $$ update public.work_history set years = 3 where worker_id = auth.uid() $$), 'ok 1', 'and edits one');
select is(pg_temp.as_user('262', $$ update public.work_history set years = 9 $$), 'ok 0', 'another worker can''t change her history');
select is(
  pg_temp.as_user('262', $$ insert into public.work_history (worker_id, role, company_or_project, years) values ('00000000-0000-4000-8000-000000000261', 'Mason', 'Not mine', 1) $$),
  '42501',
  'nor add to it'
);

-- 6. The profile's own columns: languages, the area and its point.
select is(
  pg_temp.as_user('261', format($$ update public.profiles set languages = '{twi,english,twi}', area_place_id = %L where id = auth.uid() $$, (select kasoa from ids))),
  'ok 1',
  'Ama sets her languages and her area'
);
select is((select languages::text from public.profiles where id = '00000000-0000-4000-8000-000000000261'), '{twi,english}', 'each language is kept once, in the order chosen');
select is(
  (select extensions.st_astext(home_point) from public.profiles where id = '00000000-0000-4000-8000-000000000261'),
  (select extensions.st_astext(point) from public.places where id = (select kasoa from ids)),
  'the point distances are measured from is the area''s'
);
select is(pg_temp.as_user('261', $$ update public.profiles set languages = '{french}' where id = auth.uid() $$), '23514', 'a language that isn''t on the list is refused');
select is(pg_temp.as_user('261', $$ update public.profiles set home_point = null where id = auth.uid() $$), '42501', 'the point isn''t the client''s to write');

-- 7. Publishing needs the fields matching can't work without, and names the ones missing.
select is(pg_temp.as_user('261', $$ select public.publish_worker_profile() $$), 'profile_incomplete', 'a profile missing a required field isn''t published');
select is(
  pg_temp.refusal_params('261', $$ select public.publish_worker_profile() $$),
  '{"missing": ["working_days", "travel_radius", "daily_rate"]}'::jsonb,
  'and the refusal names what''s missing'
);
select is(
  pg_temp.as_user('261', $$ update public.worker_profiles set working_days = 31, travel_radius_km = 15, expected_daily_pesewas = 15000, available_from = '2026-12-01' where profile_id = auth.uid() $$),
  'ok 1',
  'she adds her days, radius, daily rate and start date'
);
select is(
  (select completeness_pct || ' ' || array_to_string(missing, ',') from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261'),
  '92 portrait',
  'the meter counts 12 of 13, with only the portrait missing'
);
select is(pg_temp.as_user('263', $$ select public.publish_worker_profile() $$), 'worker_required', 'only a worker publishes');
select is(pg_temp.as_user('261', $$ select public.publish_worker_profile() $$), 'ok 1', 'she publishes');
select is(
  (select full_name || ' | ' || area_label || ' | ' || published::text || ' | ' || languages::text || ' | ' || years_experience || ' | ' || badges::text || ' | ' || completed_contracts
   from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261'),
  'Ama Owusu | Kasoa, Central | true | {twi,english} | 6 | {} | 0',
  'her card is published, with the place''s name and region, never its point'
);
select is(
  (select string_agg((e ->> 'slug') || case when (e ->> 'primary')::boolean then '*' else '' end, ',')
   from public.worker_cards c, jsonb_array_elements(c.trades) e where c.worker_id = '00000000-0000-4000-8000-000000000261'),
  'mason*,carpenter',
  'the card lists her trades, primary first'
);
select is(
  (select string_agg(coalesce(e ->> 'name_key', e ->> 'custom_name'), ',')
   from public.worker_cards c, jsonb_array_elements(c.skills) e where c.worker_id = '00000000-0000-4000-8000-000000000261'),
  'skill.mason.blockLaying',
  'and her approved skills only: her own wait for review'
);
do $$
begin
  perform set_config('app.now', '2026-11-30 10:00+00', true);
  perform pg_temp.as_user('261', $q$ select public.publish_worker_profile() $q$);
  perform set_config('app.now', '2026-11-30 09:00+00', true);
end
$$;
select is(
  (select published_at from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261'),
  '2026-11-30 09:00+00'::timestamptz,
  'publishing again changes nothing'
);

-- 8. Who reads the card (section 8): the worker, the admin, and a verified organisation's owners,
-- admins and hiring managers. Nobody reads the rows behind it but the worker and the admin.
select is(
  array[
    pg_temp.as_user('261', $$ select 1 from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.as_admin($$ select 1 from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.as_user('263', $$ select 1 from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.as_user('267', $$ select 1 from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.as_user('266', $$ select 1 from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.as_user('264', $$ select 1 from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.as_user('262', $$ select 1 from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.run_as('anon', null, $$ select 1 from public.worker_cards $$)
  ],
  array['ok 1', 'ok 1', 'ok 1', 'ok 1', 'ok 0', 'ok 0', 'ok 0', '42501'],
  'the card is read by its worker, the admin, a verified organisation''s owner and hiring manager; not its site supervisor, an unverified organisation, another worker or anyone signed out'
);
select is(
  array[
    pg_temp.as_user('263', $$ select 1 from public.worker_profiles $$),
    pg_temp.as_user('263', $$ select 1 from public.worker_trades $$),
    pg_temp.as_user('263', $$ select 1 from public.worker_skills $$),
    pg_temp.as_user('263', $$ select 1 from public.work_history $$),
    pg_temp.as_user('263', $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.as_admin($$ select 1 from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261' $$),
    pg_temp.as_admin($$ select 1 from public.work_history where worker_id = '00000000-0000-4000-8000-000000000261' $$)
  ],
  array['ok 0', 'ok 0', 'ok 0', 'ok 0', 'ok 0', 'ok 1', 'ok 1'],
  'an organisation reads the card alone, not the rate, trades, skills, history or profile row behind it; the admin reads them'
);
select is(pg_temp.as_user('261', $$ update public.worker_cards set full_name = 'Someone else' where worker_id = auth.uid() $$), '42501', 'nobody writes a card');
select is(pg_temp.as_user('261', $$ select public.unpublish_worker_profile() $$), 'ok 1', 'she unpublishes');
select is(
  array[
    (select published::text from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261'),
    pg_temp.as_user('263', $$ select 1 from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261' $$)
  ],
  array['false', 'ok 0'],
  'an unpublished card is hidden from organisations'
);
do $$ begin perform pg_temp.as_user('261', $q$ select public.publish_worker_profile() $q$); end $$;
do $$ begin perform pg_temp.as_user('261', $q$ update public.worker_profiles set travel_radius_km = null where profile_id = auth.uid() $q$); end $$;
select is((select published from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261'), false, 'a published card hides while a field publishing needs is missing');
do $$ begin perform pg_temp.as_user('261', $q$ update public.worker_profiles set travel_radius_km = 15 where profile_id = auth.uid() $q$); end $$;
select is((select published from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261'), true, 'and shows again once it''s back');

-- 9. Availability: "Available now", or "Busy until" a day from tomorrow to a year ahead.
select is(pg_temp.as_user('261', $$ select public.set_availability('busy_until', '2026-12-07') $$), 'ok 1', 'Ama is busy until Monday week');
select is(
  (select availability || ' ' || busy_until from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261'),
  'busy_until 2026-12-07',
  'and it is saved'
);
select is(
  array[
    pg_temp.as_user('261', $$ select public.set_availability('busy_until', '2026-11-30') $$),
    pg_temp.as_user('261', $$ select public.set_availability('busy_until', '2027-12-01') $$),
    pg_temp.as_user('261', $$ select public.set_availability('busy_until', null) $$),
    pg_temp.as_user('261', $$ select public.set_availability(null, null) $$)
  ],
  array['busy_until_invalid', 'busy_until_invalid', 'busy_until_invalid', 'busy_until_invalid'],
  'busy until today, more than a year ahead, or no day is refused'
);
select is(pg_temp.as_user('261', $$ select public.set_availability('available_now', '2026-12-07') $$), 'ok 1', 'she is available again');
select is(
  (select availability || ' ' || coalesce(busy_until::text, '-') from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261'),
  'available_now -',
  'with no day kept'
);
select is(pg_temp.as_user('263', $$ select public.set_availability('available_now', null) $$), 'worker_required', 'only a worker sets their availability');

-- 10. Portraits (step 6): written only to the worker's own folder, read by them, the admin and,
-- for a published card's portrait, a verified organisation's hiring members.
select is(
  pg_temp.as_user('261', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', auth.uid() || '/80000000-0000-4000-8000-000000000001.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $$),
  'ok 1',
  'Ama uploads a portrait to her own folder'
);
select is(
  pg_temp.as_user('261', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', '00000000-0000-4000-8000-000000000262/80000000-0000-4000-8000-000000000004.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'not to another worker''s'
);
select is(
  pg_temp.as_user('261', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', auth.uid() || '/portrait.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'nor under a name of her own making'
);
select is(
  pg_temp.as_user('263', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', auth.uid() || '/80000000-0000-4000-8000-000000000005.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'and someone who isn''t a worker uploads none'
);
select is(
  pg_temp.as_user('261', $$ update public.profiles set portrait_path = auth.uid() || '/80000000-0000-4000-8000-000000000009.jpg' where id = auth.uid() $$),
  'portrait_not_uploaded',
  'a portrait names a file that has been uploaded'
);
do $$
begin
  perform pg_temp.as_user('262', $q$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', auth.uid() || '/80000000-0000-4000-8000-000000000006.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $q$);
end
$$;
select is(
  pg_temp.as_user('261', $$ update public.profiles set portrait_path = '00000000-0000-4000-8000-000000000262/80000000-0000-4000-8000-000000000006.jpg' where id = auth.uid() $$),
  '23514',
  'in her own folder: never another worker''s, even one uploaded'
);
select is(
  pg_temp.as_user('261', $$ update public.profiles set portrait_path = auth.uid() || '/80000000-0000-4000-8000-000000000001.jpg' where id = auth.uid() $$),
  'ok 1',
  'she makes it her portrait'
);
select is(
  (select completeness_pct || ' ' || cardinality(missing) from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261'),
  '100 0',
  'a full profile is 100% filled, with nothing missing'
);
select is(
  (select portrait_path from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261'),
  '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg',
  'and the card carries it'
);
do $$
begin
  perform pg_temp.as_user('261', $q$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', auth.uid() || '/80000000-0000-4000-8000-000000000003.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $q$);
end
$$;
select is(
  array[
    pg_temp.as_user('261', $$ select 1 from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg' $$),
    pg_temp.as_admin($$ select 1 from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg' $$),
    pg_temp.as_user('263', $$ select 1 from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg' $$),
    pg_temp.as_user('267', $$ select 1 from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg' $$),
    pg_temp.as_user('266', $$ select 1 from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg' $$),
    pg_temp.as_user('264', $$ select 1 from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg' $$),
    pg_temp.as_user('262', $$ select 1 from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg' $$),
    pg_temp.as_user('263', $$ select 1 from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000003.jpg' $$)
  ],
  array['ok 1', 'ok 1', 'ok 1', 'ok 1', 'ok 0', 'ok 0', 'ok 0', 'ok 0'],
  'her portrait is read by her, the admin and the verified organisation''s owner and hiring manager; her other files by none of them'
);
do $$
begin
  perform pg_temp.as_user('261', $q$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', auth.uid() || '/80000000-0000-4000-8000-000000000002.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $q$);
  perform pg_temp.as_user('261', $q$ update public.profiles set portrait_path = auth.uid() || '/80000000-0000-4000-8000-000000000002.jpg' where id = auth.uid() $q$);
end
$$;
select is(
  (select reason from private.storage_deletions where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000001.jpg'),
  'portrait_replaced',
  'a replaced portrait''s file is marked for storage-sweep'
);
select is(
  pg_temp.as_user('261', $$ update public.profiles set portrait_path = auth.uid() || '/80000000-0000-4000-8000-000000000001.jpg' where id = auth.uid() $$),
  'portrait_not_uploaded',
  'and can''t be named again'
);
-- The objects were stored at the real time, so the job runs two days after it.
do $$
begin
  perform set_config('app.now', (now() + interval '2 days')::text, true);
  perform private.portraits_unused_cleanup();
end
$$;
select is(
  array(select reason || ' ' || right(name, 6) from private.storage_deletions where bucket_id = 'portraits' order by name),
  array['portrait_replaced 01.jpg', 'portrait_unused 03.jpg', 'portrait_unused 06.jpg'],
  'a file no profile names a day after its upload is marked too, Ama''s and Yaw''s; the portrait in use isn''t'
);
select ok(exists (select from cron.job where jobname = 'portraits_unused_cleanup' and schedule = '50 2 * * *'), 'that job runs daily at 02:50');

-- A worker holds at most 10 portrait files at once (the owner's answer of 29 Nov 2026), so one
-- account can't grow the bucket without bound: Yaw has one file, then nine more.
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'portraits', '00000000-0000-4000-8000-000000000262/81000000-0000-4000-8000-00000000000' || n || '.jpg', '00000000-0000-4000-8000-000000000262', '{"size": 90000, "mimetype": "image/jpeg"}'
from generate_series(1, 9) n;
select is(
  pg_temp.as_user('262', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', auth.uid() || '/81000000-0000-4000-8000-000000000010.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'a worker holds at most 10 portrait files at once'
);
do $$
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000262/81000000-0000-4000-8000-000000000001.jpg';
  perform set_config('storage.allow_delete_query', 'false', true);
end
$$;
select is(
  pg_temp.as_user('262', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('portraits', auth.uid() || '/81000000-0000-4000-8000-000000000010.jpg', auth.uid()::text, '{"size": 90000, "mimetype": "image/jpeg"}') $$),
  'ok 1',
  'a file storage-sweep deletes makes room for the next'
);

-- The daily cleanup marks every file due, not just a thousand: 1,001 unused files from one folder.
insert into storage.objects (bucket_id, name, owner_id, metadata, created_at)
select 'portraits', '00000000-0000-4000-8000-000000000269/' || gen_random_uuid() || '.jpg', '00000000-0000-4000-8000-000000000269', '{"size": 1, "mimetype": "image/jpeg"}', now() - interval '3 days'
from generate_series(1, 1001);
do $$ begin perform private.portraits_unused_cleanup(); end $$;
select is(
  (select count(*) from private.storage_deletions where bucket_id = 'portraits' and name like '00000000-0000-4000-8000-000000000269/%'),
  1001::bigint,
  'the daily cleanup marks every file due in one run'
);

-- 11. A completed contract counts on the card.
do $$
begin
  perform pg_temp.as_user('268', format(
    $q$ select public.create_project('62000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$,
    (select kasoa from ids)));
  perform pg_temp.as_admin($q$ select public.set_project_pilot('62000000-0000-4000-8000-000000000001', true) $q$);
  perform pg_temp.as_admin(format(
    $q$ select public.invite_crew_member('63000000-0000-4000-8000-000000000001', '62000000-0000-4000-8000-000000000001', '+233200926001', 'Ama Owusu', %L, 'daily', 15000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
    (select mason from ids)));
  perform pg_temp.as_user('261', $q$ select public.confirm_crew_invite('63000000-0000-4000-8000-000000000001') $q$);
end
$$;
select is((select completed_contracts from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261'), 0, 'an active contract doesn''t count yet');
do $$
begin
  perform pg_temp.as_admin(format($q$ select public.end_contract(%L, 'completed', 'The walls are done.') $q$,
    (select id from public.contracts where crew_invite_id = '63000000-0000-4000-8000-000000000001')));
end
$$;
select is((select completed_contracts from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261'), 1, 'a completed one does');

-- 12. A suspended worker writes nothing.
update public.profiles set status = 'suspended' where id = '00000000-0000-4000-8000-000000000262';
select is(
  pg_temp.as_user('262', $$ insert into public.work_history (worker_id, role, company_or_project, years) values (auth.uid(), 'Mason', 'A job', 1) $$),
  '42501',
  'a suspended worker can''t change their profile'
);

-- 13. Account deletion leaves nothing personal (section 5.10): the worker's rows, history, card,
-- the custom skills nobody else uses and the portrait's file. An approved one stays on the list.
update public.skills set moderation_status = 'approved' where custom_name = 'Chimneys';
select is(
  (select count(*) from public.worker_cards c, jsonb_array_elements(c.skills) e
   where c.worker_id = '00000000-0000-4000-8000-000000000261' and e ->> 'custom_name' = 'Chimneys'),
  1::bigint,
  'a custom skill the admin approves joins the card'
);
do $$ begin perform private.anonymise_profile('00000000-0000-4000-8000-000000000261'); end $$;
select is(
  array[
    (select count(*) from public.worker_profiles where profile_id = '00000000-0000-4000-8000-000000000261'),
    (select count(*) from public.worker_trades where worker_id = '00000000-0000-4000-8000-000000000261'),
    (select count(*) from public.worker_skills where worker_id = '00000000-0000-4000-8000-000000000261'),
    (select count(*) from public.work_history where worker_id = '00000000-0000-4000-8000-000000000261'),
    (select count(*) from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000261'),
    (select count(*) from public.skills where created_by = '00000000-0000-4000-8000-000000000261'),
    (select count(*) from public.skills where custom_name in ('Kerb laying', 'Staircases'))
  ],
  array[0, 0, 0, 0, 0, 0, 0]::bigint[],
  'a deleted account leaves no profile rows, history, card or waiting custom skill'
);
select is(
  (select count(*) from public.skills where custom_name = 'Chimneys' and moderation_status = 'approved' and created_by is null),
  1::bigint,
  'an approved custom skill stays on the list, without its author'
);
select is(
  (select row(languages, area_place_id, home_point, portrait_path)::text from public.profiles where id = '00000000-0000-4000-8000-000000000261'),
  '({},,,)',
  'the profile keeps no languages, area, point or portrait'
);
select is(
  (select reason from private.storage_deletions where bucket_id = 'portraits' and name = '00000000-0000-4000-8000-000000000261/80000000-0000-4000-8000-000000000002.jpg'),
  'account_deleted',
  'and the portrait''s file is marked for storage-sweep'
);

select * from finish();
rollback;
