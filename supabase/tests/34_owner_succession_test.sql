-- When a company's owner deletes their account (the owner's answer of 3 Dec 2026): the admin who joined
-- first takes over, counted from their latest return and leaving out a suspended account, and is
-- told; with no admin the company has no owner, the panel lists it, and Kraphtsmen's team makes a
-- member the owner when one asks. The delete screen names who takes over before anything happens.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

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

create function pg_temp.uid(p_who text) returns uuid
language sql
as $$ select ('00000000-0000-4000-8000-000000000' || p_who)::uuid $$;

create function pg_temp.as_user(p_who text, p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', pg_temp.uid(p_who), p_sql) $$;

create function pg_temp.as_admin(p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', pg_temp.uid('350'), p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

create function pg_temp.delete(p_who text) returns text
language sql
as $$ select pg_temp.run_as('service_role', null, format('select public.delete_account(%L)', pg_temp.uid(p_who))) $$;

create function pg_temp.org_of(p_who text) returns uuid
language sql
as $$ select m.org_id from public.org_members m where m.profile_id = pg_temp.uid(p_who) and m.role = 'owner' $$;

create function pg_temp.set_now(p_at text) returns void
language sql
as $$ select set_config('app.now', p_at, true) $$;

-- The caller's companies as the delete screen reads them: 'company:successor:team', with '-' for no
-- successor and 'alone' for a company with nobody else on its team.
create function pg_temp.handovers(p_who text) returns text
language plpgsql
as $$
declare
  v_line text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', pg_temp.uid(p_who))::text, true);
  set local role authenticated;
  select coalesce(string_agg(
           h.org_name || ':' || coalesce(h.successor_name, '-') || ':' || case when h.has_team then 'team' else 'alone' end,
           ', ' order by h.org_name), '')
    into v_line
  from public.my_company_handovers() h;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_line;
end;
$$;

-- What the admin panel's Companies page reads: 'company:member:role' for each member who could be
-- made its owner, in the order the panel shows them.
create function pg_temp.ownerless(p_claims jsonb) returns text
language plpgsql
as $$
declare
  v_line text;
begin
  perform set_config('request.jwt.claims', (jsonb_build_object('role', 'authenticated', 'aal', 'aal1') || p_claims)::text, true);
  set local role authenticated;
  select coalesce(string_agg(c.org_name || ':' || c.member_name || ':' || c.member_role, ', '), '')
    into v_line
  from public.admin_ownerless_companies() c;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_line;
end;
$$;

-- The people:
--   341 Afua, who owns Darko Works Ltd    342 Kwame and 343 Esi, its admins    344 Abena, its hiring manager
--   345 Kofi, who owns Annor Builders Ltd  346 Yaw, its hiring manager          347 Efua, its admin, suspended
--   348 Ama, who owns Asante Homes Ltd alone                                     349 Kojo, an individual employer
--   350 the platform admin
insert into auth.users (id, phone, phone_confirmed_at)
select pg_temp.uid(n::text), '2332009340' || lpad((n - 340)::text, 2, '0'), now() from generate_series(341, 349) n;
insert into auth.users (id, email, email_confirmed_at) values (pg_temp.uid('350'), 'admin34@example.com', now());
update public.profiles p
   set is_employer = true, active_role = 'employer',
       full_name = case p.id
         when pg_temp.uid('341') then 'Afua Darko' when pg_temp.uid('342') then 'Kwame Nkansah'
         when pg_temp.uid('343') then 'Esi Mensah' when pg_temp.uid('344') then 'Abena Sarpong'
         when pg_temp.uid('345') then 'Kofi Annor' when pg_temp.uid('346') then 'Yaw Boateng'
         when pg_temp.uid('347') then 'Efua Owusu' when pg_temp.uid('348') then 'Ama Asante'
         else 'Kojo Badu' end
 where p.id in (select pg_temp.uid(n::text) from generate_series(341, 349) n);
insert into public.admin_users (profile_id) values (pg_temp.uid('350'));
select pg_temp.set_now('2026-11-01 09:00+00');

select is(pg_temp.as_user('341', $$ select public.set_up_organization('company', 'Darko Works Ltd') $$), 'ok 1', 'Afua sets up her company');
select is(pg_temp.as_user('345', $$ select public.set_up_organization('company', 'Annor Builders Ltd') $$), 'ok 1', 'Kofi sets up his');
select is(pg_temp.as_user('348', $$ select public.set_up_organization('company', 'Asante Homes Ltd') $$), 'ok 1', 'and Ama hers');
select is(pg_temp.as_user('349', $$ select public.set_up_organization('individual') $$), 'ok 1', 'Kojo hires as an individual');

-- Kwame joins on 1 Nov, Esi on 10 Nov; a member joins on the database's clock.
insert into public.org_members (org_id, profile_id, role) values (pg_temp.org_of('341'), pg_temp.uid('342'), 'admin');
select is(
  (select m.joined_at from public.org_members m where m.profile_id = pg_temp.uid('342')),
  '2026-11-01 09:00+00'::timestamptz,
  'a member joins at the database''s time'
);
select pg_temp.set_now('2026-11-10 09:00+00');
insert into public.org_members (org_id, profile_id, role) values
  (pg_temp.org_of('341'), pg_temp.uid('343'), 'admin'),
  (pg_temp.org_of('341'), pg_temp.uid('344'), 'hiring_manager'),
  (pg_temp.org_of('345'), pg_temp.uid('346'), 'hiring_manager'),
  (pg_temp.org_of('345'), pg_temp.uid('347'), 'admin');
update public.profiles set status = 'suspended' where id = pg_temp.uid('347');

-- 1. The delete screen names who takes over.
select is(
  pg_temp.handovers('341'),
  'Darko Works Ltd:Kwame Nkansah:team',
  'the admin who joined first takes over Afua''s company'
);

create temporary table kwame_first on commit drop as select m.created_at from public.org_members m where m.profile_id = pg_temp.uid('342');
select pg_temp.set_now('2026-11-20 09:00+00');
update public.org_members set status = 'removed' where profile_id = pg_temp.uid('342');
update public.org_members set status = 'active' where profile_id = pg_temp.uid('342');
select is(
  (select m.joined_at from public.org_members m where m.profile_id = pg_temp.uid('342')),
  '2026-11-20 09:00+00'::timestamptz,
  'a member who left and came back counts from their return'
);
select is(
  (select m.created_at from public.org_members m where m.profile_id = pg_temp.uid('342')),
  (select k.created_at from kwame_first k),
  'while created_at keeps the first time'
);
select is(pg_temp.handovers('341'), 'Darko Works Ltd:Esi Mensah:team', 'so Esi, who has been on the team longer, takes over now');

update public.profiles set status = 'suspended' where id = pg_temp.uid('343');
select is(pg_temp.handovers('341'), 'Darko Works Ltd:Kwame Nkansah:team', 'an admin whose account is suspended is passed over');
update public.profiles set status = 'active' where id = pg_temp.uid('343');
select is(pg_temp.handovers('341'), 'Darko Works Ltd:Esi Mensah:team', 'and counts again once it isn''t');

select is(pg_temp.handovers('345'), 'Annor Builders Ltd:-:team', 'Kofi''s only admin is suspended, so nobody takes over and his team stays');
select is(pg_temp.handovers('348'), 'Asante Homes Ltd:-:alone', 'Ama is alone in hers');
select is(pg_temp.handovers('349'), '', 'an individual''s own organisation isn''t handed over');
select is(pg_temp.handovers('342'), '', 'an admin owns nothing to hand over');

-- 2. Afua deletes her account: Esi takes over and is told.
select is(pg_temp.delete('341'), 'ok 1', 'Afua deletes her account');
select is(
  (select m.role::text from public.org_members m where m.org_id = pg_temp.org_of('343') and m.profile_id = pg_temp.uid('343') and m.status = 'active'),
  'owner',
  'Esi owns Darko Works Ltd'
);
select is(
  (select string_agg(p.full_name || ':' || m.role, ', ' order by p.full_name)
     from public.org_members m join public.profiles p on p.id = m.profile_id
    where m.org_id = pg_temp.org_of('343') and m.status = 'active'),
  'Abena Sarpong:hiring_manager, Esi Mensah:owner, Kwame Nkansah:admin',
  'and the rest of the team is as it was, without Afua'
);
select is(
  (select n.payload from public.notifications n where n.recipient_id = pg_temp.uid('343') and n.type = 'org.made_owner'),
  jsonb_build_object('org_id', pg_temp.org_of('343'), 'reason', 'owner_left'),
  'Esi is told she owns it now'
);
select is(
  (select a.actor_kind || ' ' || a.action || ' ' || a.changed_columns::text from public.audit_log a
    where a.entity = 'org_members' and a.entity_id = pg_temp.org_of('343') || ':' || pg_temp.uid('343')),
  'system org_owner_succeeded {role}',
  'the audit log keeps who took over, by id'
);
select is(
  (select count(*)::int from public.ops_issues i where i.code = 'org_without_owner' and i.ref = pg_temp.org_of('343')::text),
  0,
  'a company with an owner raises no ops issue'
);
select is(pg_temp.handovers('343'), 'Darko Works Ltd:Kwame Nkansah:team', 'Esi''s own delete screen would name Kwame');
select is(
  pg_temp.as_user('343', format(
    $$ select from public.org_team(%L) t where t.profile_id = %L and t.joined_at = %L $$,
    pg_temp.org_of('343'), pg_temp.uid('342'), '2026-11-20 09:00+00')),
  'ok 1',
  'her team list shows Kwame joining when he came back'
);

-- 3. Kofi deletes his: nobody can take over, so the company has no owner and the panel lists it.
select is(pg_temp.delete('345'), 'ok 1', 'Kofi deletes his account');
select is(
  (select count(*)::int from public.org_members m
     join public.organizations o on o.id = m.org_id and o.name = 'Annor Builders Ltd'
    where m.role = 'owner' and m.status = 'active'),
  0,
  'Annor Builders Ltd has no owner'
);
select is(
  (select count(*)::int from public.ops_issues i
     join public.organizations o on o.id::text = i.ref and o.name = 'Annor Builders Ltd'
    where i.code = 'org_without_owner' and i.resolved_at is null),
  1,
  'and an ops issue says so on the panel''s first page'
);
select is(pg_temp.delete('348'), 'ok 1', 'Ama deletes hers');
select is(
  (select count(*)::int from public.ops_issues i
     join public.organizations o on o.id::text = i.ref and o.name = 'Asante Homes Ltd'
    where i.code = 'org_without_owner'),
  0,
  'nobody is left to ask for Asante Homes Ltd, so it raises no issue'
);
select is(pg_temp.delete('349'), 'ok 1', 'Kojo deletes his');
select is(
  (select count(*)::int from public.audit_log a where a.action in ('org_owner_left', 'org_owner_succeeded') and a.entity_id like '%' || (select o.id::text from public.organizations o where o.created_by = pg_temp.uid('349')) || '%'),
  0,
  'an individual''s organisation is left as it was'
);

-- 4. The panel's Companies page lists who could be made the owner, for an admin only.
select is(pg_temp.ownerless('{"aal": "aal2", "wfp_admin": true}'::jsonb || jsonb_build_object('sub', pg_temp.uid('350'))),
  'Annor Builders Ltd:Yaw Boateng:hiring_manager',
  'the admin sees Annor Builders Ltd with Yaw, and not Efua, whose account is suspended');
select is(pg_temp.as_user('346', 'select * from public.admin_ownerless_companies()'), 'admin_required', 'and anyone else is refused');

-- 5. Kraphtsmen's team makes Yaw the owner when he asks.
create temporary table annor on commit drop as select o.id from public.organizations o where o.name = 'Annor Builders Ltd';
select is(
  pg_temp.as_user('346', format('select public.admin_make_org_owner(%L, %L, %L)', (select id from annor), pg_temp.uid('346'), 'Asked by phone')),
  'admin_required', 'only an admin may make an owner'
);
select is(
  pg_temp.as_admin(format('select public.admin_make_org_owner(%L, %L, %L)', (select id from annor), pg_temp.uid('346'), '   ')),
  'reason_required', 'with a reason for the record'
);
select is(
  pg_temp.as_admin(format('select public.admin_make_org_owner(%L, %L, %L)', pg_temp.org_of('343'), pg_temp.uid('342'), 'Asked by phone')),
  'org_has_owner', 'a company that has an owner keeps them'
);
select is(
  pg_temp.as_admin(format('select public.admin_make_org_owner(%L, %L, %L)', (select id from annor), pg_temp.uid('342'), 'Asked by phone')),
  'member_missing', 'only one of the company''s own members may be made its owner'
);
select is(
  pg_temp.as_admin(format('select public.admin_make_org_owner(%L, %L, %L)', (select id from annor), pg_temp.uid('347'), 'Asked by phone')),
  'member_missing', 'and not one whose account is suspended'
);
select is(
  pg_temp.as_admin(format('select public.admin_make_org_owner(%L, %L, %L)',
    (select o.id from public.organizations o where o.created_by = pg_temp.uid('349')), pg_temp.uid('349'), 'Asked by phone')),
  'company_required', 'an individual''s organisation isn''t a company to hand over'
);
select is(
  pg_temp.as_admin(format('select public.admin_make_org_owner(%L, %L, %L)', (select id from annor), pg_temp.uid('346'), 'Asked by phone')),
  'ok 1', 'the admin makes Yaw the owner'
);
select is(
  (select n.payload ->> 'reason' from public.notifications n where n.recipient_id = pg_temp.uid('346') and n.type = 'org.made_owner'),
  'assigned', 'Yaw is told'
);
select is(
  (select a.actor_kind || ' ' || a.action || ' ' || a.reason from public.audit_log a
    where a.entity = 'org_members' and a.entity_id = (select id from annor) || ':' || pg_temp.uid('346')),
  'admin org_owner_assigned Asked by phone',
  'the audit log keeps the admin''s reason'
);
select is(
  (select count(*)::int from public.ops_issues i where i.code = 'org_without_owner' and i.ref = (select id::text from annor) and i.resolved_at is null),
  0, 'and the ops issue closes'
);
select is(
  pg_temp.as_admin(format('select public.admin_make_org_owner(%L, %L, %L)', (select id from annor), pg_temp.uid('346'), 'Asked again')),
  'ok 1', 'asking again for Yaw returns the same answer'
);
select is(
  (select count(*)::int from public.notifications n where n.recipient_id = pg_temp.uid('346') and n.type = 'org.made_owner'),
  1, 'without telling him twice'
);

-- 6. An Auth user deleted any other way (from the dashboard, say) hands the company over too
-- (/review of PR #17, the owner's answer of 4 Dec 2026).
insert into auth.users (id, phone, phone_confirmed_at) values
  (pg_temp.uid('351'), '233200934011', now()), (pg_temp.uid('352'), '233200934012', now());
update public.profiles p set is_employer = true, active_role = 'employer',
       full_name = case p.id when pg_temp.uid('351') then 'Kojo Mensah' else 'Adwoa Badu' end
 where p.id in (pg_temp.uid('351'), pg_temp.uid('352'));
select is(pg_temp.as_user('351', $$ select public.set_up_organization('company', 'Mensah Fabrication Ltd') $$), 'ok 1', 'Kojo sets up his company');
insert into public.org_members (org_id, profile_id, role) values (pg_temp.org_of('351'), pg_temp.uid('352'), 'admin');
create temporary table mensah on commit drop as select pg_temp.org_of('351') as id;
delete from auth.users where id = pg_temp.uid('351');
select is(
  (select m.role::text from public.org_members m where m.org_id = (select id from mensah) and m.profile_id = pg_temp.uid('352') and m.status = 'active'),
  'owner',
  'Kojo''s Auth user is deleted from the dashboard, and his admin owns the company'
);
select is(
  (select n.payload ->> 'reason' from public.notifications n where n.recipient_id = pg_temp.uid('352') and n.type = 'org.made_owner'),
  'owner_left',
  'and is told, as on the app''s path'
);

select * from finish();
rollback;
