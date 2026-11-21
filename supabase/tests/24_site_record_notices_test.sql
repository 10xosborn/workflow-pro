-- The site record's last notices (supabase/migrations/20261121090900_site_record_notices.sql; P3
-- build sheet, step 9; SR-61, ENG-21).
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000d9', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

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

-- A check-in reporting a test location, so it's held, sent at once at p_at.
create function pg_temp.held_check_in(p_who text, p_id text, p_contract uuid, p_at text) returns text
language plpgsql
as $$
declare
  v_at timestamptz := p_at::timestamptz;
  v_point extensions.geography := (select p.approx_point from public.contracts c join public.projects p on p.id = c.project_id where c.id = p_contract);
begin
  return pg_temp.as_person(p_who, (v_at + interval '3 seconds')::text, format(
    $q$ select * from public.record_check_in(%L::uuid, %L::uuid, %L::timestamptz, %L::timestamptz, %L::float8, %L::float8, 6, true,
          50000000, 50003000, %L::timestamptz, %L::timestamptz, %L::timestamptz, 49400000, null) $q$,
    p_id, p_contract, v_at, v_at, extensions.st_y(v_point::extensions.geometry), extensions.st_x(v_point::extensions.geometry),
    v_at + interval '3 seconds', v_at - interval '10 minutes', v_at - interval '10 minutes'));
end;
$$;

-- The people: d7 the client (owner of projects P and Q), d8 and da crew on P, db crew on Q, d9 the admin.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000d7', '233200900711', now()),
  ('00000000-0000-4000-8000-0000000000d8', '233200900722', now()),
  ('00000000-0000-4000-8000-0000000000da', '233200900733', now()),
  ('00000000-0000-4000-8000-0000000000db', '233200900744', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000d9', 'admin24@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Efua Mensah' where id = '00000000-0000-4000-8000-0000000000d7';
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-0000000000d8', '00000000-0000-4000-8000-0000000000da', '00000000-0000-4000-8000-0000000000db');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000d9');
do $$
declare
  v_place uuid := (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1);
  v_mason uuid := (select id from public.trades where slug = 'mason');
  v_crew record;
  v_point extensions.geography;
begin
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000d7', format(
    $q$ select public.create_project('69000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000d7', format(
    $q$ select public.create_project('69000000-0000-4000-8000-000000000002', 'Wall at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('69000000-0000-4000-8000-000000000001', true) $q$));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('69000000-0000-4000-8000-000000000002', true) $q$));
  -- Project Q's pin is placed by hand before anyone joins: it has no site lead to wait for.
  v_point := (select approx_point from public.projects where id = '69000000-0000-4000-8000-000000000002');
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000d7', format(
    $q$ select public.place_pin_by_hand('69000000-0000-4000-8000-000000000002', 0, 'c9000000-0000-4000-8000-000000000001', %s, %s) $q$,
    extensions.st_y(v_point::extensions.geometry), extensions.st_x(v_point::extensions.geometry))));
  for v_crew in select * from (values ('d8', '1', '2'), ('da', '1', '3'), ('db', '2', '4')) as v (who, project, digit) loop
    perform pg_temp.done(pg_temp.as_admin(format(
      $q$ select public.invite_crew_member(%L, %L, %L, 'Crew member', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
      '78000000-0000-4000-8000-0000000000' || v_crew.who, '69000000-0000-4000-8000-00000000000' || v_crew.project,
      '+2332009007' || v_crew.digit || v_crew.digit, v_mason)));
  end loop;
end
$$;

-- 1. The first contract active with no site lead and no pin asks the client to name one (SR-61).
do $$ begin perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000d8', $q$ select public.confirm_crew_invite('78000000-0000-4000-8000-0000000000d8') $q$)); end $$;
select is(
  (select array_agg(dedupe_key) from public.notifications where type = 'project.site_lead_needed'),
  array['project.site_lead_needed:69000000-0000-4000-8000-000000000001:00000000-0000-4000-8000-0000000000d7'],
  'when the first crew member confirms, the client''s owner is asked to name a site lead'
);
do $$ begin perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000da', $q$ select public.confirm_crew_invite('78000000-0000-4000-8000-0000000000da') $q$)); end $$;
select is((select count(*) from public.notifications where type = 'project.site_lead_needed'), 1::bigint, 'the second crew member doesn''t ask again');
do $$ begin perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000db', $q$ select public.confirm_crew_invite('78000000-0000-4000-8000-0000000000db') $q$)); end $$;
select is((select count(*) from public.notifications where type = 'project.site_lead_needed' and payload ->> 'project_id' = '69000000-0000-4000-8000-000000000002'), 0::bigint,
  'a project whose pin was placed by hand doesn''t ask');

-- 2. The admin's email when captures wait (ENG-21): one in each 15-minute window, counting.
insert into public.consents (profile_id, kind, version)
select p, 'location_at_check_in', 1 from unnest(array['00000000-0000-4000-8000-0000000000d8', '00000000-0000-4000-8000-0000000000da']::uuid[]) p;
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';
do $$
begin
  perform pg_temp.done(pg_temp.held_check_in('d8', '8e000000-0000-4000-8000-000000000001', (select id from public.contracts where crew_invite_id = '78000000-0000-4000-8000-0000000000d8'), '2026-11-23 07:05+00'));
  perform pg_temp.done(pg_temp.held_check_in('da', '8e000000-0000-4000-8000-000000000002', (select id from public.contracts where crew_invite_id = '78000000-0000-4000-8000-0000000000da'), '2026-11-23 07:08+00'));
end
$$;
select is(
  (select array_agg(row(dedupe_key, payload ->> 'count', email_status, push_status)::text) from public.notifications where type = 'admin.review_waiting' and recipient_id = '00000000-0000-4000-8000-0000000000d9'),
  array[row('admin.review_waiting:00000000-0000-4000-8000-0000000000d9:2026-11-23T07:00', '2', 'pending', 'none')::text],
  'two items opening in one window make one email to the admin, counting both'
);
-- notify-dispatch sends it (stood in for); an item opening later in the same window adds nothing to an email already sent.
update public.notifications set email_status = 'sent' where type = 'admin.review_waiting' and recipient_id = '00000000-0000-4000-8000-0000000000d9';
do $$
begin
  update public.check_ins set out_kind = 'manual', out_device_at = '2026-11-23 07:10+00', out_received_at = '2026-11-23 07:10+00' where id = '8e000000-0000-4000-8000-000000000001';
  perform pg_temp.done(pg_temp.held_check_in('d8', '8e000000-0000-4000-8000-000000000003', (select id from public.contracts where crew_invite_id = '78000000-0000-4000-8000-0000000000d8'), '2026-11-23 07:12+00'));
end
$$;
select is((select payload ->> 'count' from public.notifications where type = 'admin.review_waiting' and recipient_id = '00000000-0000-4000-8000-0000000000d9'), '2', 'an email already sent isn''t changed');
do $$
begin
  update public.check_ins set out_kind = 'manual', out_device_at = '2026-11-23 07:15+00', out_received_at = '2026-11-23 07:15+00' where id = '8e000000-0000-4000-8000-000000000002';
  perform pg_temp.done(pg_temp.held_check_in('da', '8e000000-0000-4000-8000-000000000004', (select id from public.contracts where crew_invite_id = '78000000-0000-4000-8000-0000000000da'), '2026-11-23 07:20+00'));
end
$$;
select is(
  (select array_agg(row(dedupe_key, payload ->> 'count', email_status)::text order by dedupe_key) from public.notifications where type = 'admin.review_waiting' and recipient_id = '00000000-0000-4000-8000-0000000000d9'),
  array[
    row('admin.review_waiting:00000000-0000-4000-8000-0000000000d9:2026-11-23T07:00', '2', 'sent')::text,
    row('admin.review_waiting:00000000-0000-4000-8000-0000000000d9:2026-11-23T07:15', '1', 'pending')::text
  ],
  'an item in the next window makes the next email'
);
select is(
  (select count(*) from public.notifications where type = 'admin.review_waiting' and recipient_id = '00000000-0000-4000-8000-0000000000d9' and payload::text ~ '[0-9]{3}-[0-9]{3}|Kasoa|Efua'),
  0::bigint,
  'the email carries a count only: no name, number or place'
);

select * from finish();
rollback;
