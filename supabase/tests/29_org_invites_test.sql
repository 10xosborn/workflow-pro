-- Team invites (combined slice 1, part 2; PLAN.md sections 4.1, 6, 8 and 11; SUPER_PROMPT 5.3's step
-- 4): who may invite and whom, the notice to a user and to someone without an account, who reads the
-- invites, answering one, resending and withdrawing it, an individual organisation's team, roles and
-- removals, and the job that ends invites and deletes their contacts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

-- As in 28_organizations_test.sql: one statement as a Data API role.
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

create function pg_temp.org_of(p_who text) returns uuid
language sql
as $$ select m.org_id from public.org_members m where m.profile_id = pg_temp.uid(p_who) and m.role = 'owner' $$;

-- An invite's id, by its last two digits.
create function pg_temp.inv(p_n text) returns uuid
language sql
as $$ select ('29000000-0000-4000-8000-0000000000' || p_n)::uuid $$;

-- The people:
--   291 Abena, who owns a company        292 Kwesi, its admin
--   293 Efua, a user invited by email    294 Nana, a worker invited by phone
--   295 Fiifi, outside everything        296 Akua, an individual employer
--   297 Yaw, whom Akua names site supervisor
-- and +233200929900, a number with no account.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000291', '233200929001', now()),
  ('00000000-0000-4000-8000-000000000292', '233200929002', now()),
  ('00000000-0000-4000-8000-000000000294', '233200929004', now()),
  ('00000000-0000-4000-8000-000000000295', '233200929005', now()),
  ('00000000-0000-4000-8000-000000000296', '233200929006', now()),
  ('00000000-0000-4000-8000-000000000297', '233200929007', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000293', 'efua29@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Abena Mensah' where id = pg_temp.uid('291');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Kwesi Ofori' where id = pg_temp.uid('292');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Efua Sam' where id = pg_temp.uid('293');
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Nana Ama' where id = pg_temp.uid('294');
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Fiifi Quaye' where id = pg_temp.uid('295');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Akua Boateng' where id = pg_temp.uid('296');
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Yaw Darko' where id = pg_temp.uid('297');
do $$ begin perform set_config('app.now', '2026-12-03 10:00+00', true); end $$;

select is(pg_temp.as_user('291', $$ select public.set_up_organization('company', 'Mensah Works Ltd') $$), 'ok 1', 'Abena sets up her company');
select is(pg_temp.as_user('296', $$ select public.set_up_organization('individual') $$), 'ok 1', 'Akua sets up as an individual');
insert into public.org_members (org_id, profile_id, role) values (pg_temp.org_of('291'), pg_temp.uid('292'), 'admin');
select is((select phone_e164 from public.profiles where id = pg_temp.uid('294')), '+233200929004', 'Nana''s verified number is on her profile');

-- 1. Who may invite, and whom.
select is(
  pg_temp.as_user('295', format($$ select public.invite_member(%L, %L, 'hiring_manager', '+233200929900') $$, pg_temp.inv('01'), pg_temp.org_of('291'))),
  'organization_missing', 'someone outside invites no one'
);
select is(
  pg_temp.as_user('291', format($$ select public.invite_member(%L, %L, 'hiring_manager') $$, pg_temp.inv('01'), pg_temp.org_of('291'))),
  'invite_contact_required', 'an invite needs a number or an address'
);
select is(
  pg_temp.as_user('291', format($$ select public.invite_member(%L, %L, 'hiring_manager', '+233200929900', 'a@example.com') $$, pg_temp.inv('01'), pg_temp.org_of('291'))),
  'invite_contact_required', 'and only one of them'
);
select is(
  pg_temp.as_user('291', format($$ select public.invite_member(%L, %L, 'hiring_manager', '0200929900') $$, pg_temp.inv('01'), pg_temp.org_of('291'))),
  'phone_invalid', 'a number in international form'
);
select is(
  pg_temp.as_user('291', format($$ select public.invite_member(%L, %L, 'owner', '+233200929900') $$, pg_temp.inv('01'), pg_temp.org_of('291'))),
  'invite_role_invalid', 'nobody is invited as owner'
);

-- 2. Someone without an account: a text to their number, through a notice that names only the invite.
select is(
  pg_temp.as_user('292', format($$ select public.invite_member(%L, %L, 'hiring_manager', '+233200929900') $$, pg_temp.inv('01'), pg_temp.org_of('291'))),
  'ok 1', 'the admin invites a number with no account'
);
select is(
  (select n.type || ' ' || coalesce(n.recipient_id::text, '-') || ' ' || n.sms_status::text || ' ' || n.email_status::text || ' ' || n.push_status::text
   from public.notifications n where n.org_invite_id = pg_temp.inv('01')),
  'org_invite.contact - pending none none',
  'its notice names the invite, for a text only'
);
select is(
  (select n.payload from public.notifications n where n.org_invite_id = pg_temp.inv('01')),
  jsonb_build_object('invite_id', pg_temp.inv('01'), 'org_id', pg_temp.org_of('291')),
  'and holds ids only'
);
select is(
  pg_temp.as_user('292', format($$ select public.invite_member(%L, %L, 'hiring_manager', '+233200929900') $$, pg_temp.inv('01'), pg_temp.org_of('291'))),
  'ok 1', 'the same command again is safe'
);
select is(
  pg_temp.as_user('292', format($$ select public.invite_member(%L, %L, 'site_supervisor', '+233200929900') $$, pg_temp.inv('02'), pg_temp.org_of('291'))),
  'invite_pending', 'one live invite per number'
);
select is(
  (select c.phone_e164 || ' ' || cardinality(c.push_tokens)::text
   from public.claim_notifications('29000000-0000-4000-8000-0000000000c1', 50) c where c.type = 'org_invite.contact'),
  '+233200929900 0',
  'the dispatcher gets the number from the invite, with no push tokens'
);

-- 3. Someone with an account: a notice in the app, and an email when invited by address.
select is(
  pg_temp.as_user('291', format($$ select public.invite_member(%L, %L, 'site_supervisor', null, ' Efua29@Example.com ') $$, pg_temp.inv('03'), pg_temp.org_of('291'))),
  'ok 1', 'Abena invites Efua by her address'
);
select is((select i.email from public.org_invites i where i.id = pg_temp.inv('03')), 'efua29@example.com', 'the address is kept in lower case');
select is(
  (select n.type || ' ' || n.email_status::text from public.notifications n where n.recipient_id = pg_temp.uid('293') and n.type = 'org_invite.received'),
  'org_invite.received pending', 'Efua is told in the app, and by email'
);
select is(
  pg_temp.as_user('291', format($$ select public.invite_member(%L, %L, 'hiring_manager', '+233200929004') $$, pg_temp.inv('04'), pg_temp.org_of('291'))),
  'ok 1', 'Abena invites Nana by her number'
);

-- 4. Who reads the invites (section 8).
select is(pg_temp.as_user('292', format('select 1 from public.org_invites where org_id = %L', pg_temp.org_of('291'))), 'ok 3', 'the admin reads them');
select is(pg_temp.as_user('295', format('select 1 from public.org_invites where org_id = %L', pg_temp.org_of('291'))), 'ok 0', 'someone outside reads none');
select is(pg_temp.as_user('294', 'select 1 from public.my_org_invites()'), 'ok 1', 'Nana sees her own invite');
select is(pg_temp.as_user('295', 'select 1 from public.my_org_invites()'), 'ok 0', 'and Fiifi sees none');
select is(
  pg_temp.as_user('295', format($$ select public.accept_org_invite(%L) $$, pg_temp.inv('04'))),
  'invite_missing', 'nor can he answer hers'
);

-- 5. Answering.
select is(pg_temp.as_user('294', format($$ select public.accept_org_invite(%L) $$, pg_temp.inv('04'))), 'ok 1', 'Nana accepts');
select is(
  (select m.role::text || ' ' || m.status::text from public.org_members m where m.org_id = pg_temp.org_of('291') and m.profile_id = pg_temp.uid('294')),
  'hiring_manager active', 'and joins the team as hiring manager'
);
select is(
  (select p.is_employer::text || ' ' || p.active_role::text from public.profiles p where p.id = pg_temp.uid('294')),
  'true worker', 'she can now work on the employer side, and stays where she was'
);
select is(
  (select count(*)::int from public.notifications n where n.recipient_id = pg_temp.uid('291') and n.type = 'org_invite.accepted'),
  1, 'Abena hears she joined'
);
select is(pg_temp.as_user('294', format($$ select public.accept_org_invite(%L) $$, pg_temp.inv('04'))), 'ok 1', 'accepting again is safe');
select is(pg_temp.as_user('294', 'select 1 from public.my_org_invites()'), 'ok 0', 'and the invite is no longer open');
select is(
  pg_temp.as_user('291', format($$ select public.invite_member(%L, %L, 'admin', '+233200929004') $$, pg_temp.inv('05'), pg_temp.org_of('291'))),
  'already_member', 'a member is not invited again'
);
select is(pg_temp.as_user('293', format($$ select public.decline_org_invite(%L) $$, pg_temp.inv('03'))), 'ok 1', 'Efua declines');
select is((select i.status::text from public.org_invites i where i.id = pg_temp.inv('03')), 'declined', 'and the invite ends');

-- 6. Withdrawing and resending.
select is(
  pg_temp.as_user('292', format($$ select public.resend_invite(%L) $$, pg_temp.inv('01'))),
  'resend_too_soon', 'a resend waits an hour'
);
do $$ begin perform set_config('app.now', '2026-12-03 11:30+00', true); end $$;
select is(pg_temp.as_user('292', format($$ select public.resend_invite(%L) $$, pg_temp.inv('01'))), 'ok 1', 'then it goes');
select is(
  (select count(*)::int from public.notifications n where n.org_invite_id = pg_temp.inv('01')),
  2, 'with a second text'
);
select is(pg_temp.as_user('292', format($$ select public.withdraw_invite(%L) $$, pg_temp.inv('01'))), 'ok 1', 'the admin withdraws it');
select is(
  (select count(*)::int from public.notifications n where n.org_invite_id = pg_temp.inv('01') and n.sms_status = 'pending'),
  0, 'and no text still waiting goes'
);

-- 7. An individual organisation's team (Open Question 1).
select is(
  pg_temp.as_user('296', format($$ select public.invite_member(%L, %L, 'hiring_manager', '+233200929007') $$, pg_temp.inv('06'), pg_temp.org_of('296'))),
  'individual_team_role', 'an individual hires no hiring manager'
);
select is(
  pg_temp.as_user('296', format($$ select public.invite_member(%L, %L, 'site_supervisor', '+233200929007') $$, pg_temp.inv('06'), pg_temp.org_of('296'))),
  'ok 1', 'but names one site supervisor'
);
select is(
  pg_temp.as_user('296', format($$ select public.invite_member(%L, %L, 'site_supervisor', '+233200929005') $$, pg_temp.inv('07'), pg_temp.org_of('296'))),
  'individual_team_full', 'and only one'
);
select is(pg_temp.as_user('297', format($$ select public.accept_org_invite(%L) $$, pg_temp.inv('06'))), 'ok 1', 'Yaw accepts');
select throws_ok(
  format($$ insert into public.org_members (org_id, profile_id, role) values (%L, %L, 'site_supervisor') $$, pg_temp.org_of('296'), pg_temp.uid('295')),
  'PGRST', null, 'the database holds the rule too'
);

-- 8. Roles and removals.
select is(
  pg_temp.as_user('292', format($$ select public.set_member_role(%L, %L, 'admin') $$, pg_temp.org_of('291'), pg_temp.uid('294'))),
  'owner_required', 'an admin makes no admin'
);
select is(
  pg_temp.as_user('291', format($$ select public.set_member_role(%L, %L, 'admin') $$, pg_temp.org_of('291'), pg_temp.uid('294'))),
  'ok 1', 'the owner does'
);
select is(
  pg_temp.as_user('291', format($$ select public.set_member_role(%L, %L, 'admin') $$, pg_temp.org_of('291'), pg_temp.uid('291'))),
  'owner_role_fixed', 'and the owner stays owner'
);
select is(
  pg_temp.as_user('292', format($$ select public.remove_member(%L, %L) $$, pg_temp.org_of('291'), pg_temp.uid('294'))),
  'owner_required', 'an admin removes no admin'
);
select is(
  pg_temp.as_user('294', format($$ select public.remove_member(%L, %L) $$, pg_temp.org_of('291'), pg_temp.uid('294'))),
  'ok 1', 'but a member may leave'
);
select is(
  pg_temp.as_user('292', format($$ select public.remove_member(%L, %L) $$, pg_temp.org_of('291'), pg_temp.uid('291'))),
  'owner_role_fixed', 'and nobody removes the owner'
);
select is(pg_temp.as_user('294', format('select 1 from public.org_members where org_id = %L and status = ''active''', pg_temp.org_of('291'))), 'ok 0', 'a member who left reads the team no more');

-- 9. org_invites_expire (section 6; Decision 4).
select is(
  pg_temp.as_user('291', format($$ select public.invite_member(%L, %L, 'site_supervisor', '+233200929988') $$, pg_temp.inv('08'), pg_temp.org_of('291'))),
  'ok 1', 'another invite goes out'
);
do $$ begin perform set_config('app.now', '2026-12-11 03:00+00', true); end $$;
select private.org_invites_expire();
select is((select i.status::text from public.org_invites i where i.id = pg_temp.inv('08')), 'expired', 'a week on, the job ends it');
do $$ begin perform set_config('app.now', '2027-01-11 03:00+00', true); end $$;
select private.org_invites_expire();
select is(
  (select coalesce(i.phone_e164, '-') || ' ' || (i.contact_deleted_at is not null)::text from public.org_invites i where i.id = pg_temp.inv('08')),
  '- true', 'and 30 days after it ended, its number is gone'
);

select * from finish();
rollback;
