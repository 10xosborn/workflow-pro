-- The P2 /review's fixes (supabase/migrations/20261120090000_review_fixes.sql; the owner's answers of
-- 20 Nov 2026): deletion refused while a contract is live, the admin ending a pilot contract, the
-- clean-up on deletion, the client's narrow crew read, the ranked place search, one active contract
-- per person per project, the cap on new projects, and names without control characters.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000055', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- The people:
--   51 the client (sole owner)     52 a crew member     53 a second crew member
--   54 a worker nobody invited     55 the platform admin
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000051', '233200900051', now()),
  ('00000000-0000-4000-8000-000000000052', '233200900052', now()),
  ('00000000-0000-4000-8000-000000000053', '233200900053', now()),
  ('00000000-0000-4000-8000-000000000054', '233200900054', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000055', 'admin5@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Akosua Mensah' where id = '00000000-0000-4000-8000-000000000051';
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-000000000052', '00000000-0000-4000-8000-000000000053', '00000000-0000-4000-8000-000000000054');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000055');

create temporary table ids on commit drop as select (select id from public.trades where slug = 'mason') as mason;

-- The client's pilot project, with 52 and 53 recorded and 52 confirmed.
do $$
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000051', format(
    $q$ select public.create_project('60000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$,
    (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1)
  ));
  perform pg_temp.as_admin($q$ select public.set_project_pilot('60000000-0000-4000-8000-000000000001', true) $q$);
  perform pg_temp.as_admin(format(
    $q$ select public.invite_crew_member('70000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', '+233200900052', 'Kofi Mensah', %L, 'weekly', null, 45000, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
    (select mason from ids)));
  perform pg_temp.as_admin(format(
    $q$ select public.invite_crew_member('70000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', '+233200900053', 'Yaw Boateng', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
    (select mason from ids)));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000052', $q$ select public.confirm_crew_invite('70000000-0000-4000-8000-000000000001') $q$);
end
$$;
create temporary table contract on commit drop as
select id from public.contracts where crew_invite_id = '70000000-0000-4000-8000-000000000001';

-- 1. Deletion waits while a contract is live (section 5.10), for the worker and the sole owner.
select is(pg_temp.run_as('service_role', null, $$ select public.delete_account('00000000-0000-4000-8000-000000000052') $$), 'contract_live', 'a worker with an active contract can''t delete their account');
select is(pg_temp.run_as('service_role', null, $$ select public.delete_account('00000000-0000-4000-8000-000000000051') $$), 'owner_contract_live', 'nor can the only owner of an organisation with one');
select is(
  (select row(p.status, i.name_given is not null, c.status)::text
   from public.profiles p, public.crew_invites i, public.contracts c
   where p.id = '00000000-0000-4000-8000-000000000052' and i.id = '70000000-0000-4000-8000-000000000001' and c.crew_invite_id = i.id),
  '(active,t,active)',
  'and nothing changes'
);

-- 2. The admin ends the contract: only the admin, with an outcome and a reason.
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000051', format($$ select public.end_contract(%L, 'completed', 'The walls are done.') $$, (select id from contract))), 'admin_required', 'the client can''t end it');
select is(pg_temp.as_admin(format($$ select public.end_contract(%L, 'active', 'The walls are done.') $$, (select id from contract))), 'contract_outcome_invalid', 'it ends completed or terminated, nothing else');
select is(pg_temp.as_admin(format($$ select public.end_contract(%L, 'completed', '  ') $$, (select id from contract))), 'reason_required', 'with a reason');
select is(pg_temp.as_admin($$ select public.end_contract(gen_random_uuid(), 'completed', 'The walls are done.') $$), 'contract_missing', 'an unknown contract is missing');
select is(pg_temp.as_admin(format($$ select public.end_contract(%L, 'completed', ' The walls are done. ') $$, (select id from contract))), 'ok 1', 'the admin ends it');
select is(
  (select row(status, ended_at is not null, end_reason)::text from public.contracts where id = (select id from contract)),
  '(completed,t,"The walls are done.")',
  'completed, with when and why'
);
select is(pg_temp.as_admin(format($$ select public.end_contract(%L, 'terminated', 'Another reason.') $$, (select id from contract))), 'ok 1', 'ending it again returns it as it is');
select is((select row(status, end_reason)::text from public.contracts where id = (select id from contract)), '(completed,"The walls are done.")', 'unchanged by the replay');
select is((select count(*) from public.contract_events where contract_id = (select id from contract) and event = 'ended'), 1::bigint, 'its timeline records one ending');
select is(
  (select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-000000000052' and type = 'contract.ended'),
  1::bigint,
  'the worker is told'
);
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000052', $$ select 1 from public.my_work() $$), 'ok 0', 'and it leaves their My work');
select is(pg_temp.run_as('service_role', null, $$ select public.delete_account('00000000-0000-4000-8000-000000000052') $$), 'ok 1', 'once it has ended, they can delete their account');

-- 3. The clean-up on deletion: the person's note goes; a number passed to someone else doesn't
--    clear the first person's answered record.
do $$ begin perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000053', $q$ select public.decline_crew_invite('70000000-0000-4000-8000-000000000002', 'We agreed GHS 80 a day.') $q$); end $$;
do $$ begin perform private.anonymise_profile('00000000-0000-4000-8000-000000000053'); end $$;
select is(
  (select row(status, decline_reason, phone_e164, name_given)::text from public.crew_invites where id = '70000000-0000-4000-8000-000000000002'),
  '(declined,,,)',
  'deleting their account takes their note with their name and number'
);
-- 54 holds a number someone else used to answer an invite with, then deletes their account.
do $$
begin
  perform pg_temp.as_admin(format(
    $q$ select public.invite_crew_member('70000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000001', '+233200900099', 'Ama Owusu', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
    (select mason from ids)));
  -- Someone answered it from that number (worker_id set), then the number passed to 54.
  update public.crew_invites set status = 'declined', worker_id = '00000000-0000-4000-8000-000000000053', decline_reason = 'Wrong days.', ended_at = now()
   where id = '70000000-0000-4000-8000-000000000003';
  update public.profiles set phone_e164 = '+233200900099' where id = '00000000-0000-4000-8000-000000000054';
  perform private.anonymise_profile('00000000-0000-4000-8000-000000000054');
end
$$;
select is(
  (select row(phone_e164, name_given)::text from public.crew_invites where id = '70000000-0000-4000-8000-000000000003'),
  '(+233200900099,"Ama Owusu")',
  'the number''s next holder deleting their account leaves the record someone else answered alone'
);

-- 4. The client's narrow crew read: no numbers, no notes; a re-recorded person counts once.
do $$
begin
  perform pg_temp.as_admin(format(
    $q$ select public.invite_crew_member('70000000-0000-4000-8000-000000000004', '60000000-0000-4000-8000-000000000001', '+233200900099', 'Ama Owusu', %L, 'daily', 8000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
    (select mason from ids)));
  -- One transaction gives every row the same now(); the admin records people minutes apart.
  update public.crew_invites set created_at = now() + (right(id::text, 1) || ' minutes')::interval
   where id::text like '70000000-0000-4000-8000-00000000000_';
end
$$;
select is(
  (select array_agg(row(name_given, status, superseded, contract_status)::text order by created_at)
   from public.project_crew('60000000-0000-4000-8000-000000000001')),
  null,
  'nobody outside the client''s organisation reads the crew (here, no session at all)'
);
do $$ begin perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-8000-000000000051", "role": "authenticated"}', true); end $$;
select is(
  (select array_agg(row(name_given, status, superseded, contract_status)::text order by created_at)
   from public.project_crew('60000000-0000-4000-8000-000000000001')),
  array['(,confirmed,f,completed)', '(,declined,f,)', '("Ama Owusu",declined,t,)', '("Ama Owusu",sent,f,)'],
  'the client reads names, statuses and contracts; Ama''s first record is superseded by the second'
);
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000054', $$ select 1 from public.project_crew('60000000-0000-4000-8000-000000000001') $$), 'ok 0', 'a worker outside the organisation reads none of it');

-- 5. The place search: the exact name first, wildcards taken literally, at least two letters.
select is((select name from public.search_places('Ho') limit 1), 'Ho', 'typing Ho finds Ho first, among the many names that contain it');
select is((select name from public.search_places('wa') limit 1), 'Wa', 'the exact name comes first in any case');
select is((select count(*) from public.search_places('a%b')), 0::bigint, 'a % in the search is a literal %, not a wildcard');
select is((select count(*) from public.search_places('H')), 0::bigint, 'one letter finds nothing');
select is((select count(*) from public.search_places('Ka')), 8::bigint, 'at most eight places come back');
-- Population ranks equals (20261120090200_places_ranking.sql): the bigger town comes first.
select is((select name || ', ' || region from public.search_places('Kas') limit 1), 'Kasoa, Central', 'typing Kas finds Kasoa first');
select is((select region from public.search_places('Wa') limit 1), 'Upper West', 'of the three places called Wa, the regional capital comes first');
select ok((select count(district) from public.places) > 15000, 'places carry their GeoNames district');

-- 6. One active contract per person per project: 53 holds one, and a second is refused.
create function pg_temp.add_contract() returns void
language sql
as $$
  insert into public.contracts (org_id, project_id, worker_id, mode, origin, trade_id, terms, start_date, working_days, hours_start, hours_end, pay_basis, daily_rate_pesewas, status, activated_at)
  select p.org_id, p.id, '00000000-0000-4000-8000-000000000053', 'pilot', 'offer', i.mason, '{}', current_date, 31, '07:00', '16:00', 'daily', 7000, 'active', now()
  from public.projects p, ids i
  where p.id = '60000000-0000-4000-8000-000000000001'
$$;
do $$ begin perform pg_temp.add_contract(); end $$;
select throws_ok(
  'select pg_temp.add_contract()',
  '23505',
  null,
  'the database holds at most one active contract per person per project'
);

-- 7. At most 20 new projects a day per person; a replay doesn't count.
do $$
begin
  for i in 2..20 loop
    perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000051',
      format($q$ select public.create_project(%L, 'Project %s', null, null, null, 31::smallint, '07:00', '16:00', null) $q$, format('60000000-0000-4000-8000-%s', lpad(i::text, 12, '0')), i));
  end loop;
end
$$;
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000051', $$ select public.create_project('60000000-0000-4000-8000-000000000020', 'Project 20', null, null, null, 31::smallint, '07:00', '16:00', null) $$), 'ok 1', 'a replay of the twentieth doesn''t count against the day');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000051', $$ select public.create_project('60000000-0000-4000-8000-000000000021', 'One too many', null, null, null, 31::smallint, '07:00', '16:00', null) $$), 'project_limit_reached', 'the twenty-first new project in a day is refused');

-- 8. A crew name with a control character is refused in words.
select is(
  pg_temp.as_admin(format($$ select public.invite_crew_member('70000000-0000-4000-8000-000000000005', '60000000-0000-4000-8000-000000000001', '+233200900098', E'Kofi\tMensah', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $$, (select mason from ids))),
  'name_required',
  'a tab in a name is refused as a name problem, not a raw check'
);

select * from finish();
rollback;
