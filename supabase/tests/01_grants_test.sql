-- The foundation's rules (PLAN.md, section 3): the extensions are in place, `private` is out of the
-- Data API roles' reach but for the RLS helpers, and nothing is callable or writable unless granted
-- by name.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- The extensions, with PostGIS and pg_net out of `public`.
select ok(exists (select from pg_extension where extname = 'postgis'), 'PostGIS is installed');
select ok(exists (select from pg_extension where extname = 'pg_cron'), 'pg_cron is installed');
select ok(exists (select from pg_extension where extname = 'pg_net'), 'pg_net is installed');
select is((select extnamespace::regnamespace::text from pg_extension where extname = 'postgis'), 'extensions', 'PostGIS lives in extensions');
select is((select extnamespace::regnamespace::text from pg_extension where extname = 'pg_net'), 'extensions', 'pg_net is registered in extensions');

-- Only signed-in users may use the private schema, because policies call the RLS helpers in it;
-- PostgREST doesn't expose it.
select is(
  array(select r from unnest(array['anon', 'authenticated', 'service_role']) as r where has_schema_privilege(r, 'private', 'usage')),
  array['authenticated'],
  'only authenticated may use the private schema, for the RLS helpers'
);

-- Every function in `public`, whoever owns it (a later `create extension` without a schema puts
-- its functions there), is on this list with its definer flag, its settings and the roles that may
-- call it. Only the test tools' functions are left out, pgTAP's and plpgsql_check's, wherever the
-- test runner installed them.
create temporary table allowed_functions (description text) on commit drop;
insert into allowed_functions values
  ('public.accept_org_invite(p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.add_custom_skill(p_trade_id uuid, p_name text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.admin_make_org_owner(p_org_id uuid, p_profile_id uuid, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.admin_ownerless_companies() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.approve_photo_spot(p_id uuid, p_expected_status photo_spot_status, p_command_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.approve_spot_reference(p_id uuid, p_expected_status spot_reference_status, p_command_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.begin_photo(p_id uuid, p_check_in_id uuid, p_spot_id uuid, p_device_at timestamp with time zone, p_uptime_ms_capture bigint, p_anchor_server_at timestamp with time zone, p_anchor_device_at timestamp with time zone, p_anchor_uptime_ms bigint, p_bytes integer, p_sha256 text, p_width smallint, p_height smallint, p_caption text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.begin_reference_photo(p_id uuid, p_spot_id uuid, p_device_at timestamp with time zone, p_uptime_ms_capture bigint, p_anchor_server_at timestamp with time zone, p_anchor_device_at timestamp with time zone, p_anchor_uptime_ms bigint, p_bytes integer, p_sha256 text, p_width smallint, p_height smallint) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.claim_notifications(p_claim_id uuid, p_limit integer) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.claim_storage_deletions(p_claim_id uuid, p_limit integer) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.complete_photo(p_id uuid, p_uptime_ms_upload bigint, p_device_at_upload timestamp with time zone) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.confirm_age() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.confirm_crew_invite(p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.confirm_site_pin(p_id uuid, p_expected_version integer, p_command_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.contract_overview(p_contract_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.create_project(p_id uuid, p_name text, p_place_id uuid, p_address_text text, p_ghanapost_gps text, p_working_days smallint, p_working_hours_start time without time zone, p_working_hours_end time without time zone, p_start_date date, p_your_name text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.create_project_v2(p_id uuid, p_name text, p_place_id uuid, p_address_text text, p_ghanapost_gps text, p_working_days smallint, p_working_hours_start time without time zone, p_working_hours_end time without time zone, p_start_date date, p_your_name text, p_end_date date, p_org_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.custom_access_token_hook(event jsonb) definer=true config={"search_path=\"\""} callers={supabase_auth_admin}'),
  ('public.decide_review_item(p_id uuid, p_expected_version integer, p_command_id uuid, p_decision review_item_status, p_note text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.decide_review_stretch(p_command_id uuid, p_items jsonb, p_decision review_item_status, p_note text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.decline_crew_invite(p_id uuid, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.decline_org_invite(p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.delete_account(p_profile_id uuid) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.drop_push_token(p_token text) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.end_contract(p_id uuid, p_outcome contract_status, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.invite_crew_member(p_id uuid, p_project_id uuid, p_phone_e164 text, p_name_given text, p_trade_id uuid, p_pay_basis pay_basis, p_daily_rate_pesewas bigint, p_weekly_wage_pesewas bigint, p_working_days smallint, p_hours_start time without time zone, p_hours_end time without time zone, p_start_date date) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.invite_member(p_id uuid, p_org_id uuid, p_role org_role, p_phone_e164 text, p_email text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.lenient_week_readout() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.marked_check_ins(p_since timestamp with time zone) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.move_site_pin(p_id uuid, p_expected_version integer, p_command_id uuid, p_lat double precision, p_lng double precision, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.my_company_handovers() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.my_crew_invites() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.my_org_invites() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.my_work() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.place_pin_by_hand(p_id uuid, p_expected_version integer, p_command_id uuid, p_lat double precision, p_lng double precision) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.org_required_documents(p_org_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.org_team(p_org_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.project_crew(p_project_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.project_overview(p_project_id uuid, p_ghana_date date) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.propose_photo_spot(p_id uuid, p_project_id uuid, p_name text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.propose_site_pin(p_id uuid, p_expected_version integer, p_command_id uuid, p_lat double precision, p_lng double precision, p_accuracy_m numeric, p_fix_count smallint) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.public_settings() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.publish_worker_profile() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.record_check_in(p_id uuid, p_contract_id uuid, p_device_at timestamp with time zone, p_fix_at timestamp with time zone, p_lat double precision, p_lng double precision, p_accuracy_m numeric, p_mocked boolean, p_uptime_ms_capture bigint, p_uptime_ms_upload bigint, p_device_at_upload timestamp with time zone, p_anchor_server_at timestamp with time zone, p_anchor_device_at timestamp with time zone, p_anchor_uptime_ms bigint, p_device_model text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.record_check_out(p_id uuid, p_command_id uuid, p_device_at timestamp with time zone) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.record_failed_pin_capture(p_id uuid, p_command_id uuid, p_accuracy_m numeric, p_fix_count smallint) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.record_job_run(p_job text, p_started_at timestamp with time zone, p_ok boolean, p_counts jsonb, p_error_code text) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.redeem_dispatch_token(p_token text, p_function text) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.register_push_token(p_token text, p_platform text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.reject_photo_spot(p_id uuid, p_expected_status photo_spot_status, p_command_id uuid, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.reject_site_pin(p_id uuid, p_expected_version integer, p_command_id uuid, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.reject_spot_reference(p_id uuid, p_expected_status spot_reference_status, p_command_id uuid, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.remove_document(p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.remove_member(p_org_id uuid, p_profile_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.remove_push_token(p_token text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.reopen_review_item(p_id uuid, p_expected_version integer, p_command_id uuid, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.report_notification(p_id uuid, p_claim_id uuid, p_push delivery_status, p_sms delivery_status, p_email delivery_status, p_error text) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.report_storage_deletions(p_claim_id uuid) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.resend_crew_invite(p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.resend_invite(p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.retire_photo_spot(p_id uuid, p_expected_status photo_spot_status, p_command_id uuid, p_reason text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.review_document(p_id uuid, p_expected_version integer, p_command_id uuid, p_decision document_status, p_reject_code document_reject_code, p_note text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.review_queue() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.review_status(p_subject capture_subject, p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.search_places(p_query text) definer=false config={"search_path=\"\""} callers={authenticated}'),
  ('public.server_time() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.set_availability(p_availability worker_availability, p_busy_until date) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.set_member_role(p_org_id uuid, p_profile_id uuid, p_role org_role) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.set_organization_logo(p_org_id uuid, p_path text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.set_project_pilot(p_id uuid, p_is_pilot boolean) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.set_site_lead(p_id uuid, p_expected_lead uuid, p_command_id uuid, p_contract_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.set_up_organization(p_type org_type, p_name text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.site_pin_review(p_project_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.spot_days(p_spot_id uuid, p_before date, p_limit integer) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.spot_reviews(p_project_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.switch_role(p_role app_role) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.take_rate_limit(p_bucket text, p_key_hash text, p_limit integer, p_window_seconds integer) definer=true config={"search_path=\"\""} callers={service_role}'),
  ('public.unpublish_worker_profile() definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.update_organization(p_org_id uuid, p_name text, p_industry text, p_size org_size, p_address_text text, p_place_id uuid, p_website text, p_description text, p_project_types org_project_type[], p_registration_number text, p_tin text) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.update_project(p_id uuid, p_name text, p_place_id uuid, p_address_text text, p_ghanapost_gps text, p_working_days smallint, p_working_hours_start time without time zone, p_working_hours_end time without time zone, p_start_date date) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.update_project_v2(p_id uuid, p_name text, p_place_id uuid, p_address_text text, p_ghanapost_gps text, p_working_days smallint, p_working_hours_start time without time zone, p_working_hours_end time without time zone, p_start_date date, p_end_date date) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.withdraw_consent(p_kind consent_kind) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.withdraw_crew_invite(p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}'),
  ('public.withdraw_invite(p_id uuid) definer=true config={"search_path=\"\""} callers={authenticated}');

create function pg_temp.unlisted_public_functions() returns setof text
language sql
as $$
  select format(
    '%s definer=%s config=%s callers=%s',
    'public.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
    -- ::text gives true or false; format's %s would give t or f.
    p.prosecdef::text,
    coalesce(p.proconfig::text, '{}'),
    array(
      select case when a.grantee = 0 then 'public' else a.grantee::regrole::text end
      from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as a
      where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner
      order by 1
    )::text
  )
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and not exists (
      select
      from pg_depend d
      join pg_extension e on e.oid = d.refobjid
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e' and e.extname in ('pgtap', 'plpgsql_check')
    )
  except
  select description from allowed_functions
$$;

select is_empty('select * from pg_temp.unlisted_public_functions()', 'every function in public is on the allowlist, with its definer flag, settings and callers');

-- pg_graphql stays off (the database review's open question, settled 18 Nov 2026): the app uses
-- PostgREST only, and a second API over the same tables is more to secure for nothing.
select ok(not exists (select from pg_extension where extname = 'pg_graphql'), 'pg_graphql is off: the app has one API, PostgREST');

-- graphql_public holds Supabase's own function; none of ours goes there.
select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'graphql_public'::regnamespace and p.proowner = 'postgres'::regrole $$,
  'no function of ours is in graphql_public'
);

-- No Data API role may call a System function in `private`, except the RLS helpers that policies
-- call, each for the role named here.
create temporary table allowed_helpers (role text, signature text) on commit drop;
insert into allowed_helpers values
  ('authenticated', 'private.auth_is_admin()'),
  ('authenticated', 'private.can_upload_documents()'),
  ('authenticated', 'private.document_files_held()'),
  ('authenticated', 'private.id_uploads_open()'),
  ('authenticated', 'private.is_active_worker()'),
  ('authenticated', 'private.is_verified_org_member()'),
  ('authenticated', 'private.logo_files_held(text)'),
  ('authenticated', 'private.my_active_contract_project_ids()'),
  ('authenticated', 'private.my_contract_ids()'),
  ('authenticated', 'private.my_hiring_project_ids()'),
  ('authenticated', 'private.my_logo_folders()'),
  ('authenticated', 'private.my_org_ids()'),
  ('authenticated', 'private.my_org_ids_as(org_role[])'),
  ('authenticated', 'private.my_org_project_ids()'),
  ('authenticated', 'private.my_project_ids()'),
  ('authenticated', 'private.portrait_files_held()');

select is_empty(
  $$
    select r || ' may call ' || p.oid::regprocedure::text
    from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) as r
    where p.pronamespace = 'private'::regnamespace
      and has_function_privilege(r, p.oid, 'execute')
      and not exists (select from allowed_helpers h where h.role = r and h.signature = p.oid::regprocedure::text)
  $$,
  'no Data API role may call a System function in private, but for the RLS helpers'
);

-- Every grant on a table or view in `public` to PUBLIC or a Data API role, whole-table or by
-- column, is exactly this list (section 8): a missing grant breaks a screen, an extra one opens
-- data. The service role holds only what its Edge Functions need (send-sms reads a profile's status).
create function pg_temp.data_api_table_grants() returns setof text
language sql
as $$
  select format(
    '%s %s %s.%s',
    case when a.grantee = 0 then 'public' else a.grantee::regrole::text end,
    a.privilege_type, n.nspname, c.relname
  )
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(c.relacl) as a
  where n.nspname = 'public'
    and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and (a.grantee = 0 or a.grantee in ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))
  union all
  select format(
    '%s %s %s.%s(%s)',
    case when a.grantee = 0 then 'public' else a.grantee::regrole::text end,
    a.privilege_type, n.nspname, c.relname, att.attname
  )
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute att on att.attrelid = c.oid and att.attnum > 0 and not att.attisdropped
  cross join lateral aclexplode(att.attacl) as a
  where n.nspname = 'public'
    and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and (a.grantee = 0 or a.grantee in ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))
$$;

select set_eq(
  'select * from pg_temp.data_api_table_grants()',
  array[
    'authenticated SELECT public.admin_users',
    'authenticated SELECT public.audit_log',
    'authenticated SELECT public.capture_flags',
    'authenticated SELECT public.check_ins',
    'authenticated SELECT public.consents',
    'authenticated SELECT public.contract_events',
    'authenticated SELECT public.contracts',
    'authenticated SELECT public.crew_invites',
    'authenticated INSERT public.documents(back_path)',
    'authenticated INSERT public.documents(expires_on)',
    'authenticated INSERT public.documents(front_path)',
    'authenticated INSERT public.documents(id)',
    'authenticated INSERT public.documents(label)',
    'authenticated INSERT public.documents(org_id)',
    'authenticated INSERT public.documents(owner_profile_id)',
    'authenticated INSERT public.documents(type)',
    'authenticated SELECT public.documents',
    'authenticated SELECT public.job_runs',
    'authenticated SELECT public.notifications',
    'authenticated DELETE public.notification_prefs',
    'authenticated INSERT public.notification_prefs',
    'authenticated SELECT public.notification_prefs',
    'authenticated UPDATE public.notification_prefs',
    'authenticated UPDATE public.notifications(read_at)',
    'authenticated INSERT public.consents(kind)',
    'authenticated INSERT public.consents(profile_id)',
    'authenticated INSERT public.consents(version)',
    'authenticated SELECT public.ops_issues',
    'authenticated SELECT public.org_cards',
    'authenticated SELECT public.org_invites',
    'authenticated SELECT public.org_members',
    'authenticated SELECT public.organizations',
    'authenticated SELECT public.photo_spot_references',
    'authenticated SELECT public.photo_spots',
    'authenticated SELECT public.photos',
    'authenticated SELECT public.places',
    'authenticated SELECT public.profiles',
    'authenticated SELECT public.projects',
    'authenticated SELECT public.public_holidays',
    'authenticated SELECT public.review_items',
    'authenticated SELECT public.settings',
    'authenticated SELECT public.site_pin_changes',
    'authenticated SELECT public.trades',
    'authenticated UPDATE public.profiles(area_place_id)',
    'authenticated UPDATE public.profiles(full_name)',
    'authenticated UPDATE public.profiles(languages)',
    'authenticated UPDATE public.profiles(portrait_path)',
    'authenticated UPDATE public.profiles(quiet_end)',
    'authenticated UPDATE public.profiles(quiet_start)',
    'authenticated UPDATE public.profiles(time_zone)',
    'authenticated SELECT public.push_tokens',
    -- The worker's profile (slice 1.2): their own rows, by the columns they set; the derived ones
    -- (published_at, completeness_pct, missing, the availability pair) change only through commands
    -- and triggers. Skills and cards are read only.
    'authenticated SELECT public.skills',
    'authenticated SELECT public.work_history',
    'authenticated INSERT public.work_history(company_or_project)',
    'authenticated INSERT public.work_history(role)',
    'authenticated INSERT public.work_history(town)',
    'authenticated INSERT public.work_history(worker_id)',
    'authenticated INSERT public.work_history(years)',
    'authenticated UPDATE public.work_history(company_or_project)',
    'authenticated UPDATE public.work_history(role)',
    'authenticated UPDATE public.work_history(town)',
    'authenticated UPDATE public.work_history(years)',
    'authenticated DELETE public.work_history',
    'authenticated SELECT public.worker_cards',
    'authenticated SELECT public.worker_profiles',
    'authenticated INSERT public.worker_profiles(available_from)',
    'authenticated INSERT public.worker_profiles(expected_daily_pesewas)',
    'authenticated INSERT public.worker_profiles(expected_monthly_pesewas)',
    'authenticated INSERT public.worker_profiles(job_types)',
    'authenticated INSERT public.worker_profiles(notes)',
    'authenticated INSERT public.worker_profiles(profile_id)',
    'authenticated INSERT public.worker_profiles(travel_radius_km)',
    'authenticated INSERT public.worker_profiles(working_days)',
    'authenticated INSERT public.worker_profiles(years_experience)',
    'authenticated UPDATE public.worker_profiles(available_from)',
    'authenticated UPDATE public.worker_profiles(expected_daily_pesewas)',
    'authenticated UPDATE public.worker_profiles(expected_monthly_pesewas)',
    'authenticated UPDATE public.worker_profiles(job_types)',
    'authenticated UPDATE public.worker_profiles(notes)',
    'authenticated UPDATE public.worker_profiles(travel_radius_km)',
    'authenticated UPDATE public.worker_profiles(working_days)',
    'authenticated UPDATE public.worker_profiles(years_experience)',
    'authenticated SELECT public.worker_skills',
    'authenticated INSERT public.worker_skills(skill_id)',
    'authenticated INSERT public.worker_skills(worker_id)',
    'authenticated DELETE public.worker_skills',
    'authenticated SELECT public.worker_trades',
    'authenticated INSERT public.worker_trades(is_primary)',
    'authenticated INSERT public.worker_trades(trade_id)',
    'authenticated INSERT public.worker_trades(worker_id)',
    'authenticated UPDATE public.worker_trades(is_primary)',
    'authenticated DELETE public.worker_trades',
    'service_role SELECT public.profiles(id)',
    'service_role SELECT public.profiles(status)'
  ],
  'the Data API roles hold exactly the listed table and column grants'
);

-- Called as authenticated, a System function is refused. The role switch happens inside this
-- helper, because pgTAP's own functions follow the revoked defaults and authenticated can't call
-- them; a refusal rolls the switch back with the block.
create function pg_temp.as_authenticated(p_sql text) returns text
language plpgsql
as $$
begin
  set local role authenticated;
  execute p_sql;
  reset role;
  return 'allowed';
exception when insufficient_privilege then
  return 'refused';
end;
$$;
select is(pg_temp.as_authenticated('select private.app_now()'), 'refused', 'as authenticated, a System function is refused');

-- New objects in public grant the Data API roles nothing, and new functions grant PUBLIC nothing.
create table public.grants_probe (id integer);
create sequence public.grants_probe_seq;
create function public.grants_probe_fn() returns integer language sql as 'select 1';

select is(
  array(
    select r from unnest(array['anon', 'authenticated', 'service_role']) as r
    where has_table_privilege(r, 'public.grants_probe', 'select, insert, update, delete, truncate, references, trigger, maintain')
  ),
  array[]::text[],
  'a new table grants no Data API role anything, truncate and trigger included'
);
select is(
  array(
    select r from unnest(array['anon', 'authenticated', 'service_role']) as r
    where has_sequence_privilege(r, 'public.grants_probe_seq', 'usage, select, update')
  ),
  array[]::text[],
  'a new sequence grants no Data API role anything'
);
select is(
  array(
    select r from unnest(array['anon', 'authenticated', 'service_role']) as r
    where has_function_privilege(r, 'public.grants_probe_fn()', 'execute')
  ),
  array[]::text[],
  'a new function grants no Data API role execute'
);
select ok(
  not exists (
    select
    from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as a
    where p.oid = 'public.grants_probe_fn()'::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'a new function grants PUBLIC no execute'
);

-- The allowlist check itself: it sees the new function, with no definer flag, settings or callers.
select is(
  array(select * from pg_temp.unlisted_public_functions()),
  array['public.grants_probe_fn() definer=false config={} callers={}'],
  'the allowlist check sees a new function in public'
);

-- The table grant check itself: it sees a new table's whole-table grant and its column grant.
grant select on public.grants_probe to authenticated;
grant update (id) on public.grants_probe to anon;
select is(
  array(select g from pg_temp.data_api_table_grants() as g where g like '% public.grants_probe%' order by g),
  array['anon UPDATE public.grants_probe(id)', 'authenticated SELECT public.grants_probe'],
  'the table grant check sees a whole-table grant and a column grant'
);

select * from finish();
rollback;
