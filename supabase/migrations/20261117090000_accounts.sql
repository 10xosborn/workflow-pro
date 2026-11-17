-- Accounts (P1 sign-in, step 1; PLAN.md sections 3, 4.1, 5.10, 7 and 8): profiles, consents, the
-- admin list and the ops issue list; the triggers on auth.users that make each profile and keep its
-- verified phone and email in step; the role switch and the 18+ confirmation; and the database's
-- part of account deletion. The profile's languages, area and home pin arrive with the worker
-- profile, which needs the places they point at.

create type public.app_role as enum ('worker', 'employer');
create type public.profile_status as enum ('active', 'suspended', 'deleted');
create type public.consent_kind as enum ('terms', 'privacy', 'location_at_check_in', 'site_photos');

-- One row per person. `id` equals auth.users.id, with no foreign key to it, so deleting the sign-in
-- account leaves the anonymised profile and its contracts in place (SR-73). The phone and email are
-- copied from Auth once verified, never written by the client.
create table public.profiles (
  id uuid primary key,
  full_name text,
  phone_e164 text,
  phone_region text generated always as (
    case when phone_e164 like '+233%' then 'GH' when phone_e164 is not null then 'other' end
  ) stored,
  email text,
  is_worker boolean not null default false,
  is_employer boolean not null default false,
  active_role public.app_role,
  time_zone text not null default 'Africa/Accra',
  quiet_start time not null default '21:00',
  quiet_end time not null default '06:00',
  age_confirmed_at timestamptz,
  status public.profile_status not null default 'active',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_phone_e164_key unique (phone_e164),
  constraint profiles_email_key unique (email),
  constraint profiles_full_name_check check (
    full_name is null
    or (full_name = btrim(full_name) and char_length(full_name) between 1 and 100 and full_name !~ '[[:cntrl:]]')
  ),
  constraint profiles_phone_e164_check check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  constraint profiles_email_check check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  -- The active role is one the person holds.
  constraint profiles_active_role_held check (
    active_role is null or (active_role = 'worker' and is_worker) or (active_role = 'employer' and is_employer)
  ),
  -- A deleted profile keeps nothing personal (section 5.10, Account). A personal column added later
  -- joins this list.
  constraint profiles_deleted_is_empty check (
    (status = 'deleted') = (deleted_at is not null)
    and (status <> 'deleted' or (full_name is null and phone_e164 is null and email is null and active_role is null))
  )
);

-- Consent records (section 4.1). Each acceptance is its own row, so consent given again after a
-- withdrawal adds a row instead of overwriting the first: the rows show when consent held, which a
-- check-in or photo may need to prove. One live acceptance per kind and version.
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id),
  kind public.consent_kind not null,
  version integer not null check (version > 0),
  accepted_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index consents_profile_id_idx on public.consents (profile_id);
create unique index consents_one_live_idx on public.consents (profile_id, kind, version) where withdrawn_at is null;

-- The platform admins (section 4.1). Rows are added by the owner, never by a client.
create table public.admin_users (
  profile_id uuid primary key references public.profiles (id),
  granted_by uuid references public.profiles (id),
  granted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index admin_users_granted_by_idx on public.admin_users (granted_by);

-- Problems a job, function or trigger met without failing its caller, for the admin (section 4.7).
-- `message` holds codes and constraint names, never personal values.
create table public.ops_issues (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  ref text,
  code text not null,
  message text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ops_issues_open_idx on public.ops_issues (resolved_at, created_at);

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger consents_set_updated_at before update on public.consents
  for each row execute function private.set_updated_at();
create trigger ops_issues_set_updated_at before update on public.ops_issues
  for each row execute function private.set_updated_at();

-- Files an ops issue. Filing never fails its caller: if the insert fails, a warning goes to the
-- Postgres log, with the code and the SQLSTATE only.
create or replace function private.file_ops_issue(p_source text, p_ref text, p_code text, p_message text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.ops_issues (source, ref, code, message) values (p_source, p_ref, p_code, p_message);
exception when others then
  raise warning 'ops issue % from % not filed (sqlstate %)', p_code, p_source, sqlstate;
end;
$$;

-- True only for an admin claim on a two-factor (aal2) session, from someone still in admin_users
-- (section 3), so a stolen admin password alone opens nothing and a removed admin loses access at
-- once. The access-token hook (step 5) adds the `wfp_admin` claim. Policies call it as
-- `(select private.auth_is_admin())`, once per statement.
create or replace function private.auth_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal' = 'aal2', false)
     and coalesce(auth.jwt() -> 'wfp_admin' = 'true'::jsonb, false)
     and exists (select from public.admin_users a where a.profile_id = auth.uid());
$$;

-- Clears everything personal from a profile and marks it deleted; contract and payment records keep
-- pointing at it (OPEN-9). Its consents are marked withdrawn and kept, and any admin rights go.
-- Safe to repeat.
create or replace function private.anonymise_profile(p_profile_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.profiles
     set full_name = null,
         phone_e164 = null,
         email = null,
         active_role = null,
         time_zone = default,
         quiet_start = default,
         quiet_end = default,
         status = 'deleted',
         deleted_at = private.app_now()
   where id = p_profile_id
     and status <> 'deleted';
  update public.consents
     set withdrawn_at = private.app_now()
   where profile_id = p_profile_id
     and withdrawn_at is null;
  delete from public.admin_users where profile_id = p_profile_id;
end;
$$;

-- The caller's profile, locked, for a command that changes it. Refuses a caller who isn't signed
-- in, has no profile, or isn't active.
create or replace function private.lock_my_active_profile()
returns public.profiles
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_uid is null then
    perform private.wfp_refuse('not_signed_in', 401);
  end if;
  select p.* into v_profile from public.profiles p where p.id = v_uid for update;
  if not found then
    perform private.wfp_refuse('profile_missing', 409);
  end if;
  if v_profile.status <> 'active' then
    perform private.wfp_refuse('profile_not_active', 403, jsonb_build_object('status', v_profile.status));
  end if;
  return v_profile;
end;
$$;

-- A time zone must be one Postgres knows, because quiet hours and Ghana dates are worked out in it.
-- Definer, so it may call wfp_refuse when a client's update fires it.
create or replace function private.check_time_zone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.time_zone is distinct from 'Africa/Accra'
     and not exists (select from pg_catalog.pg_timezone_names z where z.name = new.time_zone) then
    perform private.wfp_refuse('time_zone_unknown', 400);
  end if;
  return new;
end;
$$;

create trigger profiles_check_time_zone before insert or update of time_zone on public.profiles
  for each row execute function private.check_time_zone();

-- Makes the profile for each new Auth user, and copies the phone and email into it once Auth has
-- verified them (section 4.1). Auth stores phone numbers without the plus sign. A failed copy (a
-- number still held by a stale profile, say) doesn't fail the sign-in: it files an ops issue and
-- leaves that field empty (section 7). Making the profile itself isn't caught, so a broken
-- migration fails sign-ups loudly instead of leaving accounts without profiles.
create or replace function private.profile_from_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_email text;
  v_constraint text;
begin
  if tg_op = 'INSERT' then
    insert into public.profiles (id) values (new.id);
  end if;

  v_phone := case
    when new.phone_confirmed_at is not null and nullif(new.phone, '') is not null then '+' || ltrim(new.phone, '+')
  end;
  v_email := case when new.email_confirmed_at is not null then lower(nullif(new.email, '')) end;

  begin
    update public.profiles p
       set phone_e164 = v_phone
     where p.id = new.id
       and p.status <> 'deleted'
       and p.phone_e164 is distinct from v_phone;
  exception when others then
    get stacked diagnostics v_constraint = constraint_name;
    perform private.file_ops_issue('trigger ' || tg_name, new.id::text, 'profile_phone_not_copied', concat_ws(' ', sqlstate, nullif(v_constraint, '')));
    -- The old number, if any, is no longer the person's.
    begin
      update public.profiles p set phone_e164 = null where p.id = new.id and p.phone_e164 is not null;
    exception when others then
      null;
    end;
  end;

  begin
    update public.profiles p
       set email = v_email
     where p.id = new.id
       and p.status <> 'deleted'
       and p.email is distinct from v_email;
  exception when others then
    get stacked diagnostics v_constraint = constraint_name;
    perform private.file_ops_issue('trigger ' || tg_name, new.id::text, 'profile_email_not_copied', concat_ws(' ', sqlstate, nullif(v_constraint, '')));
    begin
      update public.profiles p set email = null where p.id = new.id and p.email is not null;
    exception when others then
      null;
    end;
  end;

  return null;
end;
$$;

-- An Auth user deleted any other way than account-delete (from the dashboard, say) still leaves
-- nothing personal behind. Never fails the deletion: a failure files an ops issue.
create or replace function private.profile_on_auth_user_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_constraint text;
begin
  begin
    perform private.anonymise_profile(old.id);
  exception when others then
    get stacked diagnostics v_constraint = constraint_name;
    perform private.file_ops_issue('trigger ' || tg_name, old.id::text, 'profile_not_anonymised', concat_ws(' ', sqlstate, nullif(v_constraint, '')));
  end;
  return null;
end;
$$;

create trigger wfp_profile_on_insert after insert on auth.users
  for each row execute function private.profile_from_auth_user();
create trigger wfp_profile_on_update after update of phone, phone_confirmed_at, email, email_confirmed_at on auth.users
  for each row
  when (
    old.phone is distinct from new.phone
    or old.phone_confirmed_at is distinct from new.phone_confirmed_at
    or old.email is distinct from new.email
    or old.email_confirmed_at is distinct from new.email_confirmed_at
  )
  execute function private.profile_from_auth_user();
create trigger wfp_profile_on_delete after delete on auth.users
  for each row execute function private.profile_on_auth_user_delete();

-- Picks the caller's active role, adding it if they don't hold it yet: the role choice after
-- sign-in and the role switch. The worker role needs a verified phone, because a phone code is
-- required for every worker (SUPER_PROMPT 5.1). Setting a value, it's safe to repeat, so it takes
-- no command id; the caller's own profile is its subject, so it takes no subject id.
create or replace function public.switch_role(p_role public.app_role)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  if p_role is null then
    perform private.wfp_refuse('role_required', 400);
  end if;
  select * into v_profile from private.lock_my_active_profile();
  if p_role = 'worker' and v_profile.phone_e164 is null then
    perform private.wfp_refuse('phone_required', 409);
  end if;
  update public.profiles
     set is_worker = is_worker or p_role = 'worker',
         is_employer = is_employer or p_role = 'employer',
         active_role = p_role
   where id = v_profile.id
  returning * into v_profile;
  return v_profile;
end;
$$;

-- Records that the caller confirmed they are 18 or older. The first confirmation's time is kept.
create or replace function public.confirm_age()
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  select * into v_profile from private.lock_my_active_profile();
  update public.profiles
     set age_confirmed_at = coalesce(age_confirmed_at, private.app_now())
   where id = v_profile.id
  returning * into v_profile;
  return v_profile;
end;
$$;

-- The database's part of account deletion, called by the account-delete Edge Function with the
-- service role after it has checked the user's recent sign-in (section 7). It locks the profile
-- first (section 3, Concurrent commands), then anonymises it; the Edge Function then deletes the
-- person's files and the Auth user. Safe to repeat, and an unknown id is a no-op. Section 5.10's
-- refusals (a live contract, held money, the only owner of an organisation with either) join here,
-- after the lock, as their tables arrive.
create or replace function public.delete_account(p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_profile_id is null then
    perform private.wfp_refuse('profile_required', 400);
  end if;
  perform 1 from public.profiles where id = p_profile_id for update;
  if not found then
    return;
  end if;
  perform private.anonymise_profile(p_profile_id);
end;
$$;

-- Access (sections 3 and 8). Every table has RLS on, one permissive policy per role and command,
-- and explicit grants; the service role gets table grants only when an Edge Function needs them.
alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.admin_users enable row level security;
alter table public.ops_issues enable row level security;

-- Policies call the RLS helpers in `private`, so signed-in users may use the schema and call those
-- helpers by name; PostgREST still doesn't expose it.
grant usage on schema private to authenticated;
grant execute on function private.auth_is_admin() to authenticated;

-- Profiles: read your own, the admin reads all; update your own while active, on the columns a
-- user may change. Everything else changes through the commands.
grant select on public.profiles to authenticated;
grant update (full_name, time_zone, quiet_start, quiet_end) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.auth_is_admin()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) and status = 'active')
  with check (id = (select auth.uid()) and status = 'active');

-- Consents: read your own, the admin reads all; record your own. The acceptance time comes from
-- the server. Withdrawing location or photo consent arrives with the settings screen, as a command.
grant select on public.consents to authenticated;
grant insert (profile_id, kind, version) on public.consents to authenticated;
create policy consents_select on public.consents for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.auth_is_admin()));
create policy consents_insert on public.consents for insert to authenticated
  with check (profile_id = (select auth.uid()));

-- The admin list and the ops issues: the admin reads them; nobody writes them through the API.
grant select on public.admin_users to authenticated;
create policy admin_users_select on public.admin_users for select to authenticated
  using ((select private.auth_is_admin()));
grant select on public.ops_issues to authenticated;
create policy ops_issues_select on public.ops_issues for select to authenticated
  using ((select private.auth_is_admin()));

grant execute on function public.switch_role(public.app_role) to authenticated;
grant execute on function public.confirm_age() to authenticated;
grant execute on function public.delete_account(uuid) to service_role;
