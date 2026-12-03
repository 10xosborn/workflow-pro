-- The team as the people who run it see it (combined slice 1, part 5; PLAN.md section 8): the owner,
-- admins and hiring managers read the active members' names and roles, owner first; a site
-- supervisor and anyone outside read nothing; someone removed is gone.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

-- As in 27_documents_test.sql.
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

-- The team, as the caller reads it, as 'name:role' in order.
create function pg_temp.team(p_who text, p_org uuid) returns text
language plpgsql
as $$
declare
  v_line text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', pg_temp.uid(p_who))::text, true);
  set local role authenticated;
  select coalesce(string_agg(coalesce(t.full_name, '-') || ':' || t.role, ', '), '') into v_line from public.org_team(p_org) t;
  reset role;
  return v_line;
end;
$$;

-- The people:
--   321 Adwoa, who owns the company     322 Kojo, its admin
--   323 Ama, its hiring manager          324 Yaw, its site supervisor
--   325 Esi, removed from the team       326 Kwesi, outside the company
insert into auth.users (id, phone, phone_confirmed_at)
select ('00000000-0000-4000-8000-000000000' || n)::uuid, '2332009320' || lpad((n - 320)::text, 2, '0'), now()
from generate_series(321, 326) n;
update public.profiles p
   set is_employer = true, active_role = 'employer',
       full_name = case p.id
         when pg_temp.uid('321') then 'Adwoa Mensah' when pg_temp.uid('322') then 'Kojo Asante' when pg_temp.uid('323') then 'Ama Owusu'
         when pg_temp.uid('324') then 'Yaw Boateng' when pg_temp.uid('325') then 'Esi Quaye' else 'Kwesi Ofori' end
 where p.id in (select pg_temp.uid(n::text) from generate_series(321, 326) n);
select is(pg_temp.as_user('321', $$ select public.set_up_organization('company', 'Mensah Builders Ltd') $$), 'ok 1', 'Adwoa sets up her company');
create temp table team_org as select m.org_id from public.org_members m where m.profile_id = pg_temp.uid('321');
grant select on team_org to authenticated;
insert into public.org_members (org_id, profile_id, role, status) values
  ((select org_id from team_org), pg_temp.uid('322'), 'admin', 'active'),
  ((select org_id from team_org), pg_temp.uid('323'), 'hiring_manager', 'active'),
  ((select org_id from team_org), pg_temp.uid('324'), 'site_supervisor', 'active'),
  ((select org_id from team_org), pg_temp.uid('325'), 'admin', 'removed');

select is(
  pg_temp.team('321', (select org_id from team_org)),
  'Adwoa Mensah:owner, Kojo Asante:admin, Ama Owusu:hiring_manager, Yaw Boateng:site_supervisor',
  'the owner reads the active team, owner first, and not Esi, who was removed'
);
select is(pg_temp.team('322', (select org_id from team_org)), pg_temp.team('321', (select org_id from team_org)), 'an admin reads the same');
select is(pg_temp.team('323', (select org_id from team_org)), pg_temp.team('321', (select org_id from team_org)), 'and so does the hiring manager');
select is(pg_temp.team('324', (select org_id from team_org)), '', 'the site supervisor reads none of it');
select is(pg_temp.team('326', (select org_id from team_org)), '', 'nor does someone outside the company');
select is(pg_temp.team('325', (select org_id from team_org)), '', 'nor does someone removed from it');

select * from finish();
rollback;
