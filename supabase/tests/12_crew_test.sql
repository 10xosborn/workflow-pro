-- The crew, recorded by the admin, and the pilot contracts their confirmation makes (P2 project and
-- crew, step 2; PLAN.md sections 4.5, 8, 10 and Decision 4): inviting, matching at sign-up by the
-- verified number, confirming and declining, who reads what, and the personal data that goes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(60);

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

-- The admin, as the panel calls: a two-factor session with the admin claim.
create function pg_temp.as_admin(p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000035', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- The people:
--   31 the client (Akosua Mensah)        34 a crew member who already has an account
--   35 the platform admin                36 a worker nobody invited
--   33 a crew member who signs up later (with an invited number)
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000031', '233200900031', now()),
  ('00000000-0000-4000-8000-000000000034', '233200900034', now()),
  ('00000000-0000-4000-8000-000000000036', '233200900036', now());
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-000000000035', 'admin3@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Akosua Mensah' where id = '00000000-0000-4000-8000-000000000031';
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-000000000034', '00000000-0000-4000-8000-000000000036');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000035');

-- The client's projects: the house (marked for the pilot) and a shop (not marked). Setup steps run in
-- DO blocks, so they print nothing the TAP reader could count.
do $$
begin
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000031', format(
    $q$ select public.create_project('20000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
    (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1)
  ));
  perform pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000031',
    $q$ select public.create_project('20000000-0000-4000-8000-000000000002', 'Shop', null, null, null, 31::smallint, '07:00', '16:00', null) $q$);
  perform pg_temp.as_admin($q$ select public.set_project_pilot('20000000-0000-4000-8000-000000000001', true) $q$);
end
$$;
select is((select is_pilot from public.projects where id = '20000000-0000-4000-8000-000000000001'), true, 'the house is marked for the pilot');

create temporary table ids on commit drop as
select (select id from public.trades where slug = 'mason') as mason, (select id from public.trades where slug = 'labourer') as labourer;

-- An invite, as the admin's panel sends it: id, project, number, name, trade, pay, days, hours, start.
create function pg_temp.invite(p_id text, p_project text, p_phone text, p_basis text, p_daily bigint, p_weekly bigint, p_trade uuid default null) returns text
language sql
as $$
  select pg_temp.as_admin(format(
    $q$ select public.invite_crew_member(%L, %L, %L, 'Kofi Mensah', %L, %L, %s, %s, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
    p_id, p_project, p_phone, coalesce(p_trade, (select mason from ids)), p_basis,
    coalesce(p_daily::text, 'null'), coalesce(p_weekly::text, 'null')
  ))
$$;

-- Inviting.
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000031', format(
    $$ select public.invite_crew_member('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '+233200900033', 'Kofi', %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $$,
    (select mason from ids)
  )),
  'admin_required',
  'the client can''t record the crew themselves (the admin does, for the pilot)'
);
select is(pg_temp.invite('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '+233200900033', 'daily', 7000, null), 'project_not_pilot', 'a project without the pilot mark takes no crew records');
select is(pg_temp.invite('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '0200900033', 'daily', 7000, null), 'phone_invalid', 'the number must be in international form');
select is(pg_temp.invite('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '+233200900033', 'daily', 7000, null, gen_random_uuid()), 'trade_unknown', 'an unknown trade is refused');
select is(pg_temp.invite('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '+233200900033', 'daily', null, 45000), 'pay_invalid', 'a day rate needs a daily amount, not a weekly one');
select is(pg_temp.invite('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '+233200900033', 'daily', 7000, null), 'ok 1', 'the admin records a crew member who has no account yet');
select is(pg_temp.invite('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '+233200900033', 'daily', 7000, null), 'ok 1', 'the same invite again is a replay');
select is((select count(*) from public.crew_invites where phone_e164 = '+233200900033'), 1::bigint, 'the replay made no second record');
select is(pg_temp.invite('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '+233200900034', 'daily', 7000, null), 'command_id_reused', 'the id can''t be reused for another project');
select is(pg_temp.invite('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '+233200900033', 'daily', 7000, null), 'crew_invite_exists', 'one live invite per number per project');
select is(
  (select row(status, expires_at = sent_at + interval '14 days')::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000001'),
  '(sent,t)',
  'an invite is live for 14 days'
);
select is(pg_temp.invite('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', '+233200900034', 'weekly', null, 45000, (select labourer from ids)), 'ok 1', 'the admin records someone who already has an account, on a weekly wage');
select is(
  (select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-000000000034' and type = 'crew.invited' and payload ->> 'crew_invite_id' = '30000000-0000-4000-8000-000000000003'),
  1::bigint,
  'someone with an account is told by push'
);
select is(pg_temp.as_admin($$ select public.set_project_pilot('20000000-0000-4000-8000-000000000001', false) $$), 'pilot_mark_locked', 'the pilot mark can''t change once the project has crew records');
select is(pg_temp.as_admin($$ select public.set_project_pilot('20000000-0000-4000-8000-000000000001', true) $$), 'ok 1', 'marking it again is a replay, crew records or not');
-- Before any crew record, the mark comes off again: the shop, marked and cleared.
do $$ begin perform pg_temp.as_admin($q$ select public.set_project_pilot('20000000-0000-4000-8000-000000000002', true) $q$); end $$;
select is(pg_temp.as_admin($$ select public.set_project_pilot('20000000-0000-4000-8000-000000000002', false) $$), 'ok 1', 'the admin clears the mark before the first crew record');
select is(pg_temp.invite('30000000-0000-4000-8000-000000000016', '20000000-0000-4000-8000-000000000002', '+233200900046', 'daily', 7000, null), 'project_not_pilot', 'and the project takes no crew record');

-- Who reads the records (section 8; the P2 review's narrow reads): the client through
-- project_crew(), never the records themselves, which hold phone numbers OPEN-2 hides.
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000031', $$ select 1 from public.project_crew('20000000-0000-4000-8000-000000000001') $$), 'ok 2', 'the client reads their project''s crew');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000031', $$ select 1 from public.crew_invites $$), 'ok 0', 'but not the records, with their numbers, directly');
-- This test's own records only, so rows the local stack already holds don't change the count.
select is(pg_temp.as_admin($$ select 1 from public.crew_invites where id::text like '30000000-0000-4000-8000-%' $$), 'ok 2', 'the admin reads them');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000034', $$ select 1 from public.crew_invites $$), 'ok 0', 'an invitee doesn''t read the table before answering');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000036', $$ select 1 from public.crew_invites $$), 'ok 0', 'a worker nobody invited reads nothing');
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000031', $$ insert into public.crew_invites (id, project_id, invited_by, phone_e164, name_given, trade_id, pay_basis, daily_rate_pesewas, working_days, hours_start, hours_end, start_date, expires_at) select gen_random_uuid(), project_id, invited_by, '+233200900099', 'X', trade_id, 'daily', 100, 31, '07:00', '16:00', current_date, now() from public.crew_invites limit 1 $$),
  '42501',
  'nobody writes a crew record directly'
);

-- Matching at sign-up: 33 signs up with the invited number and chooses the worker role.
insert into auth.users (id, phone, phone_confirmed_at) values ('00000000-0000-4000-8000-000000000033', '233200900033', now());
update public.profiles set is_worker = true, active_role = 'worker' where id = '00000000-0000-4000-8000-000000000033';
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000033', $$ select 1 from public.my_crew_invites() $$),
  'ok 1',
  'after sign-up, the invite is matched to the verified number'
);
do $$ begin perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-8000-000000000033", "role": "authenticated"}', true); end $$;
select is(
  (select row(project_name, place_name, region, client_name, trade_key, pay_basis, daily_rate_pesewas)::text from public.my_crew_invites()),
  '("House at Kasoa",Kasoa,Central,"Akosua Mensah",mason,daily,7000)',
  'it shows the project, its area, the client''s name, the trade and the pay'
);
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000036', $$ select 1 from public.my_crew_invites() $$), 'ok 0', 'someone else sees no invite');

-- Confirming.
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000036', $$ select public.confirm_crew_invite('30000000-0000-4000-8000-000000000001') $$), 'crew_invite_missing', 'another person can''t confirm it');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000033', $$ select public.confirm_crew_invite('30000000-0000-4000-8000-000000000001') $$), 'ok 1', 'the crew member confirms their terms');
select is(
  (select row(c.mode, c.origin, c.status, c.pay_basis, c.daily_rate_pesewas, c.worker_fee_bps, c.employer_fee_bps)::text
   from public.contracts c where c.crew_invite_id = '30000000-0000-4000-8000-000000000001'),
  '(pilot,pilot_record,active,daily,7000,0,0)',
  'confirming starts a pilot contract with the agreed pay and no fees'
);
select is(
  (select row(status, worker_id)::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000001'),
  '(confirmed,00000000-0000-4000-8000-000000000033)',
  'the invite is confirmed, by them'
);
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000033', $$ select 1 from public.crew_invites $$), 'ok 0', 'having answered, the worker still doesn''t read the record (my_work() shows their terms)');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000033', $$ select public.confirm_crew_invite('30000000-0000-4000-8000-000000000001') $$), 'ok 1', 'confirming again is a replay');
select is((select count(*) from public.contracts where worker_id = '00000000-0000-4000-8000-000000000033'), 1::bigint, 'still one contract');
select is(
  (select event from public.contract_events e join public.contracts c on c.id = e.contract_id where c.worker_id = '00000000-0000-4000-8000-000000000033'),
  'activated',
  'the contract''s timeline starts'
);
select is(
  (select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-000000000031' and type = 'crew.joined'),
  1::bigint,
  'the client is told someone joined'
);
select is(pg_temp.invite('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', '+233200900033', 'daily', 7000, null), 'crew_member_exists', 'someone already on the project can''t be invited again');

-- Who reads the contract, and the project it opens to the worker (section 3: a party).
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000033', $$ select 1 from public.contracts $$), 'ok 1', 'the worker reads their contract');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000031', $$ select 1 from public.contracts $$), 'ok 1', 'the client reads it');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000036', $$ select 1 from public.contracts $$), 'ok 0', 'an outsider doesn''t');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000033', $$ select 1 from public.projects $$), 'ok 1', 'the worker now reads the project they work on');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000033', $$ update public.contracts set daily_rate_pesewas = 9000 $$), '42501', 'nobody changes a contract directly');

-- Declining.
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000034', $$ select public.decline_crew_invite('30000000-0000-4000-8000-000000000003', '  ') $$), 'reason_required', 'saying something''s wrong needs a reason');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000034', $$ select public.decline_crew_invite('30000000-0000-4000-8000-000000000003', 'The pay is GHS 500 a week, not 450.') $$), 'ok 1', 'the crew member says something''s wrong');
select is(
  (select count(*) from public.ops_issues where code = 'crew_invite_declined' and ref = '30000000-0000-4000-8000-000000000003'),
  1::bigint,
  'the admin hears through an ops issue that names only the invite'
);
select is(
  (select row(status, worker_id = '00000000-0000-4000-8000-000000000034', decline_reason, ended_at is not null)::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000003'),
  '(declined,t,"The pay is GHS 500 a week, not 450.",t)',
  'the record is declined, by them, with their note'
);
select is((select count(*) from public.contracts where crew_invite_id = '30000000-0000-4000-8000-000000000003'), 0::bigint, 'and no contract starts');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000034', $$ select public.confirm_crew_invite('30000000-0000-4000-8000-000000000003') $$), 'crew_invite_not_live', 'a declined invite can''t then be confirmed');

-- Withdrawing and sending again.
do $$ begin perform pg_temp.invite('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001', '+233200900037', 'daily', 6000, null); end $$;
select is(pg_temp.as_admin($$ select public.resend_crew_invite('30000000-0000-4000-8000-000000000005') $$), 'resend_too_soon', 'an invite goes again at most once an hour');
do $$ begin perform set_config('app.now', (now() + interval '2 hours')::text, true); end $$;
select is(pg_temp.as_admin($$ select public.resend_crew_invite('30000000-0000-4000-8000-000000000005') $$), 'ok 1', 'after an hour, the admin sends it again');
select is(
  (select row(status, sent_at = private.app_now(), expires_at = private.app_now() + interval '14 days')::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000005'),
  '(sent,t,t)',
  'a resend gives the invite a fresh 14 days'
);
select is(pg_temp.as_admin($$ select public.withdraw_crew_invite('30000000-0000-4000-8000-000000000005') $$), 'ok 1', 'the admin withdraws an unanswered invite');

-- Expiry and the purge (Decision 4): 15 days on, an unanswered invite has expired; 31 days after an
-- invite ends, a non-user's name and number go.
do $$ begin perform pg_temp.invite('30000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000001', '+233200900038', 'daily', 6000, null); end $$;
do $$ begin perform set_config('app.now', (now() + interval '17 days')::text, true); end $$;
insert into auth.users (id, phone, phone_confirmed_at) values ('00000000-0000-4000-8000-000000000038', '233200900038', now());
update public.profiles set is_worker = true, active_role = 'worker' where id = '00000000-0000-4000-8000-000000000038';
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000038', $$ select 1 from public.my_crew_invites() $$), 'ok 0', 'an invite whose 14 days ran out isn''t offered');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000038', $$ select public.confirm_crew_invite('30000000-0000-4000-8000-000000000006') $$), 'crew_invite_not_live', 'nor can it be confirmed');
-- A refused command rolls back its own expiry; the daily job marks it.
do $$ begin perform private.housekeeping_purge(); end $$;
select is(
  (select row(status, ended_at = expires_at, phone_e164 is not null)::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000006'),
  '(expired,t,t)',
  'the daily job marks the run-out invite expired, keeping the number for now'
);
do $$ begin perform set_config('app.now', (now() + interval '50 days')::text, true); perform private.housekeeping_purge(); end $$;
select is(
  (select row(status, phone_e164, name_given)::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000006'),
  '(expired,,)',
  'and 30 days after it ran out, its name and number go'
);
select is(
  (select row(phone_e164, name_given, status)::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000005'),
  '(,,withdrawn)',
  'a non-user''s name and number go 30 days after the invite ends'
);
select is(
  (select row(phone_e164 is not null, name_given is not null)::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000003'),
  '(t,t)',
  'someone with an account keeps theirs until they delete it'
);

-- Account deletion clears the person's name and number from crew records; the contract stays.
do $$ begin perform private.anonymise_profile('00000000-0000-4000-8000-000000000033'); end $$;
select is(
  (select row(phone_e164, name_given, status)::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000001'),
  '(,,confirmed)',
  'deleting the account clears their name and number from the crew record'
);

-- Someone with an account deletes it while their invite still waits: it ends, and goes blank.
insert into auth.users (id, phone, phone_confirmed_at) values ('00000000-0000-4000-8000-000000000040', '233200900040', now());
do $$ begin perform pg_temp.invite('30000000-0000-4000-8000-000000000015', '20000000-0000-4000-8000-000000000001', '+233200900040', 'daily', 7000, null); end $$;
do $$ begin perform private.anonymise_profile('00000000-0000-4000-8000-000000000040'); end $$;
select is(
  (select row(status, phone_e164, name_given, ended_at is not null)::text from public.crew_invites where id = '30000000-0000-4000-8000-000000000015'),
  '(withdrawn,,,t)',
  'their deletion withdraws the waiting invite and clears it'
);

select * from finish();
rollback;
