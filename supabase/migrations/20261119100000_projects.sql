-- Organisations and projects (PLAN.md sections 4.1, 4.3 and 8; P2 build sheet, step 1). P2 makes
-- only individual organisations: a client's first project makes theirs, with them as its owner.
-- Employer setup, company organisations and verification are slice 1.4.

create type public.org_type as enum ('company', 'individual');
create type public.org_verification_status as enum ('unverified', 'pending', 'approved', 'rejected');
create type public.org_role as enum ('owner', 'admin', 'hiring_manager', 'site_supervisor');
create type public.org_member_status as enum ('invited', 'active', 'removed');
create type public.project_status as enum ('active', 'closed');

-- An employer (section 4.1). An individual organisation has no name of its own: it shows its
-- owner's name, so deleting the owner's account (which clears their profile) leaves no name here.
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  type public.org_type not null,
  name text,
  verification_status public.org_verification_status not null default 'unverified',
  verified_at timestamptz,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizations_name_check check (
    (type = 'company') = (name is not null)
    and (name is null or (name = btrim(name) and char_length(name) between 1 and 120 and name !~ '[[:cntrl:]]'))
  ),
  constraint organizations_verified_check check ((verification_status = 'approved') = (verified_at is not null))
);
create index organizations_created_by_idx on public.organizations (created_by);

-- Who belongs to an organisation, and as what (section 4.1).
create table public.org_members (
  org_id uuid not null references public.organizations (id),
  profile_id uuid not null references public.profiles (id),
  role public.org_role not null,
  status public.org_member_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, profile_id)
);
create index org_members_profile_id_idx on public.org_members (profile_id);

-- A building project (section 4.3), with P2's fields; the site pin's fields arrive with P3. The
-- client makes the id, so a create retried after a lost response is a replay (section 3).
-- `approx_point` is the chosen place's point (P2 build sheet: the map waits for the app ID).
-- `working_days` is a bitmask, Monday = 1 up to Sunday = 64.
create table public.projects (
  id uuid primary key,
  org_id uuid not null references public.organizations (id),
  name text not null,
  address_text text,
  place_id uuid references public.places (id),
  approx_point extensions.geography(Point, 4326),
  ghanapost_gps text,
  working_days smallint not null,
  working_hours_start time not null,
  working_hours_end time not null,
  start_date date,
  is_pilot boolean not null default false,
  status public.project_status not null default 'active',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint projects_name_check check (name = btrim(name) and char_length(name) between 1 and 80 and name !~ '[[:cntrl:]]'),
  constraint projects_address_text_check check (
    address_text is null or (address_text = btrim(address_text) and char_length(address_text) between 1 and 200 and address_text !~ '[[:cntrl:]]')
  ),
  -- A GhanaPost GPS digital address, such as GA-543-0125.
  constraint projects_ghanapost_gps_check check (ghanapost_gps ~ '^[A-Z]{2}-[0-9]{3,4}-[0-9]{4}$'),
  constraint projects_working_days_check check (working_days between 1 and 127),
  constraint projects_working_hours_check check (working_hours_start < working_hours_end),
  -- The approximate point always comes from the chosen place.
  constraint projects_approx_point_from_place check ((place_id is null) = (approx_point is null))
);
create index projects_org_id_idx on public.projects (org_id);
create index projects_place_id_idx on public.projects (place_id);
create index projects_created_by_idx on public.projects (created_by);

create trigger organizations_set_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();
create trigger org_members_set_updated_at before update on public.org_members
  for each row execute function private.set_updated_at();
create trigger projects_set_updated_at before update on public.projects
  for each row execute function private.set_updated_at();

-- The organisations the caller is an active member of. Policies use it as a set
-- (`org_id in (select private.my_org_ids())`), so it runs once per statement (section 3).
create or replace function private.my_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.org_id from public.org_members m where m.profile_id = auth.uid() and m.status = 'active';
$$;

-- The projects the caller is a party to (section 3): their organisations' projects. Workers with an
-- active contract on a project join here when contracts arrive (step 2).
create or replace function private.my_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.projects p where p.org_id in (select private.my_org_ids());
$$;

-- Locks one of the caller's projects for a command, as one of the given organisation roles. A
-- project the caller can't act on is missing to them, whether or not it exists.
create or replace function private.lock_my_project(p_id uuid, p_roles public.org_role[])
returns public.projects
language plpgsql
set search_path = ''
as $$
declare
  v_project public.projects;
begin
  select p.* into v_project from public.projects p where p.id = p_id for update;
  if not found or not exists (
    select from public.org_members m
    where m.org_id = v_project.org_id and m.profile_id = auth.uid() and m.status = 'active' and m.role = any (p_roles)
  ) then
    perform private.wfp_refuse('project_missing', 404);
  end if;
  return v_project;
end;
$$;

-- The chosen place's point, or null for no place; an unknown place is refused.
create or replace function private.place_point(p_place_id uuid)
returns extensions.geography
language plpgsql
stable
set search_path = ''
as $$
declare
  v_point extensions.geography;
begin
  if p_place_id is null then
    return null;
  end if;
  select pl.point into v_point from public.places pl where pl.id = p_place_id;
  if not found then
    perform private.wfp_refuse('place_unknown', 400);
  end if;
  return v_point;
end;
$$;

-- An employer makes a project (section 4.3). Their first one makes their individual organisation,
-- with them as its owner; a profile without a name takes the one they give here, which is what the
-- crew will see. A retry with the same id returns the caller's own project; the same id from
-- anyone else is refused (section 3).
create or replace function public.create_project(
  p_id uuid,
  p_name text,
  p_place_id uuid,
  p_address_text text,
  p_ghanapost_gps text,
  p_working_days smallint,
  p_working_hours_start time,
  p_working_hours_end time,
  p_start_date date,
  p_your_name text default null
)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_org_id uuid;
  v_project public.projects;
begin
  if p_id is null then
    perform private.wfp_refuse('command_id_required', 400);
  end if;
  select * into v_profile from private.lock_my_active_profile();

  select p.* into v_project from public.projects p where p.id = p_id;
  if found then
    if v_project.org_id in (select private.my_org_ids()) then
      return v_project;
    end if;
    perform private.wfp_refuse('command_id_reused', 409);
  end if;

  if v_profile.active_role is distinct from 'employer' then
    perform private.wfp_refuse('employer_required', 403);
  end if;

  select m.org_id into v_org_id
  from public.org_members m
  where m.profile_id = v_profile.id and m.role = 'owner' and m.status = 'active'
  order by m.created_at
  limit 1;
  if v_org_id is null then
    if v_profile.full_name is null then
      if p_your_name is null or btrim(p_your_name) = '' or char_length(btrim(p_your_name)) > 100 then
        perform private.wfp_refuse('name_required', 400);
      end if;
      update public.profiles set full_name = btrim(p_your_name) where id = v_profile.id;
    end if;
    insert into public.organizations (type, created_by) values ('individual', v_profile.id) returning id into v_org_id;
    insert into public.org_members (org_id, profile_id, role) values (v_org_id, v_profile.id, 'owner');
  end if;

  insert into public.projects (
    id, org_id, name, address_text, place_id, approx_point, ghanapost_gps,
    working_days, working_hours_start, working_hours_end, start_date, created_by
  )
  values (
    p_id, v_org_id, p_name, p_address_text, p_place_id, private.place_point(p_place_id), p_ghanapost_gps,
    p_working_days, p_working_hours_start, p_working_hours_end, p_start_date, v_profile.id
  )
  returning * into v_project;
  return v_project;
end;
$$;

-- The organisation's owner, admin or hiring manager changes a project's details (section 8).
create or replace function public.update_project(
  p_id uuid,
  p_name text,
  p_place_id uuid,
  p_address_text text,
  p_ghanapost_gps text,
  p_working_days smallint,
  p_working_hours_start time,
  p_working_hours_end time,
  p_start_date date
)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
begin
  perform private.lock_my_active_profile();
  select * into v_project from private.lock_my_project(p_id, array['owner', 'admin', 'hiring_manager']::public.org_role[]);
  if v_project.status <> 'active' then
    perform private.wfp_refuse('project_closed', 409);
  end if;
  update public.projects
     set name = p_name,
         place_id = p_place_id,
         approx_point = private.place_point(p_place_id),
         address_text = p_address_text,
         ghanapost_gps = p_ghanapost_gps,
         working_days = p_working_days,
         working_hours_start = p_working_hours_start,
         working_hours_end = p_working_hours_end,
         start_date = p_start_date
   where id = v_project.id
  returning * into v_project;
  return v_project;
end;
$$;

-- The platform admin marks a project for the pilot, or clears the mark (section 10.1). Step 2 stops
-- the mark changing once the project has a crew record or a contract.
create or replace function public.set_project_pilot(p_id uuid, p_is_pilot boolean)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  if p_is_pilot is null then
    perform private.wfp_refuse('pilot_mark_required', 400);
  end if;
  select p.* into v_project from public.projects p where p.id = p_id for update;
  if not found then
    perform private.wfp_refuse('project_missing', 404);
  end if;
  update public.projects set is_pilot = p_is_pilot where id = v_project.id returning * into v_project;
  return v_project;
end;
$$;

alter table public.organizations enable row level security;
alter table public.org_members enable row level security;
alter table public.projects enable row level security;

-- Policies call these list helpers (section 3).
grant execute on function private.my_org_ids() to authenticated;
grant execute on function private.my_project_ids() to authenticated;

-- Organisations and their members: the members read them, the admin reads all (section 8). An
-- individual organisation's name is its owner's, read through the cards later slices add.
grant select on public.organizations to authenticated;
create policy organizations_select on public.organizations for select to authenticated
  using (id in (select private.my_org_ids()) or (select private.auth_is_admin()));
grant select on public.org_members to authenticated;
create policy org_members_select on public.org_members for select to authenticated
  using (org_id in (select private.my_org_ids()) or (select private.auth_is_admin()));

-- Projects: their parties read them, the admin reads all; every write is a command (section 8).
grant select on public.projects to authenticated;
create policy projects_select on public.projects for select to authenticated
  using (id in (select private.my_project_ids()) or (select private.auth_is_admin()));

grant execute on function public.create_project(uuid, text, uuid, text, text, smallint, time, time, date, text) to authenticated;
grant execute on function public.update_project(uuid, text, uuid, text, text, smallint, time, time, date) to authenticated;
grant execute on function public.set_project_pilot(uuid, boolean) to authenticated;
