-- The Phase 1 tables P3 brings forward (supabase/migrations/20261121090000_settings_audit_holidays.sql;
-- P3 build sheet, step 1): settings and public_settings(), the append-only audit log, the private
-- command log, and the public holidays.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000065', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- 61 a signed-in user; 65 the platform admin.
insert into auth.users (id, phone, phone_confirmed_at) values ('00000000-0000-4000-8000-000000000061', '233200900061', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000065', 'admin6@example.com', now());
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000065');

-- Settings: the starting values are in place, and the commands read them through private.setting().
select is(
  (select count(*) from public.settings where key in (
    'geofence_m_default', 'geofence_m_pilot', 'accuracy_threshold_m', 'pin_accuracy_map_m', 'pin_accuracy_ghanapost_m',
    'fix_time_models', 'far_from_site_m', 'far_from_site_place_m', 'lenient_week_days', 'lenient_label_geofence_m',
    'lenient_label_accuracy_m'
  )),
  11::bigint,
  'the site record''s starting values are seeded'
);
select is((private.setting('geofence_m_pilot'))::int, 50, 'a pilot project''s geofence starts at 50 m');
select is((private.setting('far_from_site_place_m'))::int, 5000, 'far from a town or area centre means more than 5 km');

-- Only public rows reach a signed-in user, through public_settings(); the table is the admin's.
update public.settings set public = true where key = 'lenient_week_days';
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000061', $$ select 1 from public.public_settings() where key in ('lenient_week_days', 'geofence_m_default') $$),
  'ok 1',
  'public_settings() gives a signed-in user the public rows only'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000061', $$ select 1 from public.settings $$),
  'ok 0',
  'a signed-in user reads no settings rows directly'
);
select is(
  pg_temp.as_admin($$ select 1 from public.settings $$),
  'ok ' || (select count(*) from public.settings),
  'the admin reads every row'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000061', $$ update public.settings set value = '1' where key = 'geofence_m_pilot' $$),
  '42501',
  'nobody writes a setting through the Data API'
);
select is(
  pg_temp.run_as('anon', null, $$ select 1 from public.public_settings() $$),
  '42501',
  'a visitor who isn''t signed in can''t call public_settings()'
);

-- The audit log is append-only, even for its owner, and keeps no personal values.
insert into public.audit_log (actor_kind, action, entity, entity_id, changed_columns, reason)
values ('system', 'site_lead_cleared', 'projects', '60000000-0000-4000-8000-000000000001', '{site_lead_contract_id}', 'The contract ended.');
select throws_ok(
  $$ update public.audit_log set reason = 'changed' where action = 'site_lead_cleared' $$,
  '42501',
  'audit_log is append-only',
  'an audit row can''t be changed'
);
select throws_ok(
  $$ delete from public.audit_log where action = 'site_lead_cleared' $$,
  '42501',
  'audit_log is append-only',
  'an audit row can''t be deleted'
);
select throws_ok(
  $$ truncate public.audit_log $$,
  '42501',
  'audit_log is append-only',
  'the audit log can''t be truncated'
);
select throws_ok(
  $$ insert into public.audit_log (actor_kind, action, entity, entity_id) values ('admin', 'pin_moved', 'projects', 'x') $$,
  '23514',
  null,
  'an admin or user row names its actor; only a system row has none'
);
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000061', $$ select 1 from public.audit_log $$),
  'ok 0',
  'a signed-in user reads no audit rows'
);

-- The command log is out of every Data API role's reach.
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000061', $$ select 1 from private.command_log $$),
  '42501',
  'a signed-in user can''t read the command log'
);

-- Public holidays: every signed-in user reads them; the seed holds only dates that can't move.
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000061', $$ select 1 from public.public_holidays where day between '2026-12-01' and '2027-03-31' $$),
  'ok 6',
  'a signed-in user reads the pilot''s public holidays'
);
select is(
  (select name from public.public_holidays where day = '2026-12-26'),
  'Boxing Day',
  'Boxing Day stays on its date: Act 1142 doesn''t move it'
);

select * from finish();
rollback;
