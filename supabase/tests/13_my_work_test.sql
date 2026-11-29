-- A worker's My work (P2 project and crew, step 4): their own active engagements, with the client's
-- name read live, and nobody else's.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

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

-- The client (41), the admin (45), a crew member (43) and another worker (46).
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000041', '233200900041', now()),
  ('00000000-0000-4000-8000-000000000043', '233200900043', now()),
  ('00000000-0000-4000-8000-000000000046', '233200900046', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000045', 'admin4@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Akosua Mensah' where id = '00000000-0000-4000-8000-000000000041';
update public.profiles set is_worker = true, active_role = 'worker' where id in ('00000000-0000-4000-8000-000000000043', '00000000-0000-4000-8000-000000000046');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000045');

-- The client's pilot project, and 43 confirming the record the admin made.
do $$
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000041', format(
    $q$ select public.create_project('40000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 63::smallint, '07:00', '16:00', null) $q$,
    (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1)
  ));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000045',
    $q$ select public.set_project_pilot('40000000-0000-4000-8000-000000000001', true) $q$, '{"aal": "aal2", "wfp_admin": true}');
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000045', format(
    $q$ select public.invite_crew_member('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '+233200900043', 'Kofi Mensah', %L, 'weekly', null, 45000, 63::smallint, '07:00', '16:00', '2026-11-23') $q$,
    (select id from public.trades where slug = 'mason')
  ), '{"aal": "aal2", "wfp_admin": true}');
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000043',
    $q$ select public.confirm_crew_invite('50000000-0000-4000-8000-000000000001') $q$);
end
$$;

select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000043', $$ select 1 from public.my_work() $$), 'ok 1', 'the crew member sees their engagement');
do $$ begin perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-8000-000000000043", "role": "authenticated"}', true); end $$;
select is(
  (select row(project_name, place_name, region, client_name, trade_key, mode, pay_basis, weekly_wage_pesewas, working_days, start_date)::text from public.my_work()),
  '("House at Kasoa",Kasoa,Central,"Akosua Mensah",mason,pilot,weekly,45000,63,2026-11-23)',
  'with the project, its area, the client''s name, the trade and the terms'
);
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000046', $$ select 1 from public.my_work() $$), 'ok 0', 'another worker sees nothing of it');
select is(pg_temp.run_as('anon', null, $$ select 1 from public.my_work() $$), '42501', 'anon can''t call it');

-- The client deletes their account: the engagement stays, without their name.
do $$ begin perform private.anonymise_profile('00000000-0000-4000-8000-000000000041'); perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-8000-000000000043", "role": "authenticated"}', true); end $$;
select is((select client_name from public.my_work()), null, 'once the client deletes their account, no name is left to show');

select * from finish();
rollback;
