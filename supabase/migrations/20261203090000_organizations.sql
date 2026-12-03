-- Combined slice 1, part 1: organisations (docs/slices/c1-employers-and-projects.md, steps 1 and 2;
-- PLAN.md section 4.1's organizations, org_cards and org_members; section 8; SUPER_PROMPT 5.3's
-- steps 1 and 2). An employer sets up a company or an individual account with its profile, a public
-- card carries what workers may see of it, the team reads by role, and a project gains its end date
-- and can be made by any of its organisation's editors.

-- 1. The profile (SUPER_PROMPT 5.3, step 2). A company has a logo, an industry, a size, a registered
-- address with its town, a website, a description, the kinds of projects it runs and its business
-- numbers (never a personal ID number, SUPER_PROMPT 7.5). An individual has their town and a short
-- note; their name is their profile's, as P2 decided (`organizations_name_check`).
create type public.org_size as enum ('one', 'two_to_ten', 'eleven_to_fifty', 'fifty_one_to_two_hundred', 'over_two_hundred');
-- The kinds of work a company does: building first, then the home, vehicle, metal and wood work the
-- app serves since 3 Dec 2026 (the owner's answer of that day).
create type public.org_project_type as enum (
  'houses', 'flats', 'commercial', 'roads_and_civil', 'renovation', 'industrial',
  'maintenance', 'installations', 'vehicle_repairs', 'fabrication'
);

alter table public.organizations
  add column logo_path text unique,
  add column industry text,
  add column size public.org_size,
  add column address_text text,
  add column place_id uuid references public.places (id),
  add column website text,
  add column description text,
  add column project_types public.org_project_type[] not null default '{}',
  add column registration_number text,
  add column tin text,
  add constraint organizations_industry_check
    check (industry is null or (industry = btrim(industry) and char_length(industry) between 2 and 60 and industry !~ '[[:cntrl:]]')),
  add constraint organizations_address_check
    check (address_text is null or (address_text = btrim(address_text) and char_length(address_text) between 3 and 200 and address_text !~ '[[:cntrl:]]')),
  add constraint organizations_website_check
    check (website is null or (char_length(website) <= 200 and website ~ '^https?://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(/[^[:space:][:cntrl:]]*)?$')),
  add constraint organizations_description_check
    check (description is null or (description = btrim(description) and char_length(description) between 1 and 500 and description !~ '[\x01-\x09\x0b-\x1f\x7f]')),
  add constraint organizations_registration_check
    check (registration_number is null or registration_number ~ '^[A-Z0-9][A-Z0-9/-]{1,29}$'),
  -- A business's Ghana Revenue Authority number: a letter, then ten digits.
  add constraint organizations_tin_check check (tin is null or tin ~ '^[A-Z][0-9]{10}$'),
  add constraint organizations_project_types_check check (cardinality(project_types) <= 10),
  add constraint organizations_company_fields check (
    type = 'company'
    or (logo_path is null and industry is null and size is null and address_text is null and website is null
        and registration_number is null and tin is null and project_types = '{}')
  ),
  add constraint organizations_logo_path_check check (
    logo_path is null
    or logo_path ~ ('^' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$')
  );
create index organizations_place_id_idx on public.organizations (place_id);

-- 2. The employer card (section 4.1's org_cards): what any signed-in user may see of an employer,
-- kept by triggers. A company's name is its own; an individual's is their profile's. The reliability
-- figures and ratings join with the slices that produce them (2.x and 3.8).
create table public.org_cards (
  org_id uuid primary key references public.organizations (id) on delete cascade,
  type public.org_type not null,
  name text,
  logo_path text,
  verified boolean not null default false,
  place_id uuid references public.places (id),
  updated_at timestamptz not null default now()
);
create index org_cards_place_id_idx on public.org_cards (place_id);
alter table public.org_cards enable row level security;
grant select on public.org_cards to authenticated;
create policy org_cards_select on public.org_cards for select to authenticated
  using ((select auth.uid()) is not null);

create function private.refresh_org_card(p_org_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.org_cards as c (org_id, type, name, logo_path, verified, place_id, updated_at)
  select o.id,
         o.type,
         case when o.type = 'company' then o.name else owner_profile.full_name end,
         o.logo_path,
         o.verification_status = 'approved',
         o.place_id,
         private.app_now()
  from public.organizations o
  left join lateral (
    select p.full_name
    from public.org_members m
    join public.profiles p on p.id = m.profile_id
    where m.org_id = o.id and m.role = 'owner' and m.status = 'active'
    order by m.created_at
    limit 1
  ) owner_profile on true
  where o.id = p_org_id
  on conflict (org_id) do update
    set type = excluded.type,
        name = excluded.name,
        logo_path = excluded.logo_path,
        verified = excluded.verified,
        place_id = excluded.place_id,
        updated_at = excluded.updated_at
    where (c.type, c.name, c.logo_path, c.verified, c.place_id)
          is distinct from (excluded.type, excluded.name, excluded.logo_path, excluded.verified, excluded.place_id);
end;
$$;

create function private.org_card_from_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.refresh_org_card(new.id);
  return null;
end;
$$;
create trigger organizations_refresh_card after insert or update on public.organizations
  for each row execute function private.org_card_from_organization();

create function private.org_card_from_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' and old.role = 'owner' then
    perform private.refresh_org_card(old.org_id);
  end if;
  if tg_op <> 'DELETE' and new.role = 'owner' and (tg_op = 'INSERT' or new.org_id is distinct from old.org_id or new.status is distinct from old.status) then
    perform private.refresh_org_card(new.org_id);
  end if;
  return null;
end;
$$;
create trigger org_members_refresh_card after insert or update or delete on public.org_members
  for each row execute function private.org_card_from_member();

-- An individual's card shows their name, so a change of name reaches it.
create function private.org_card_from_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.refresh_org_card(m.org_id)
  from public.org_members m
  join public.organizations o on o.id = m.org_id
  where m.profile_id = new.id and m.role = 'owner' and o.type = 'individual';
  return null;
end;
$$;
create trigger profiles_refresh_org_cards after update of full_name on public.profiles
  for each row when (new.full_name is distinct from old.full_name) execute function private.org_card_from_profile();

select private.refresh_org_card(o.id) from public.organizations o;

-- 3. The team reads by role (section 8; TODOS.md "Team rows by role"): the owner, admin and hiring
-- manager read their organisation's rows, a site supervisor only their own, the platform admin all.
create function private.my_org_ids_as(p_roles public.org_role[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.org_id from public.org_members m
  where m.profile_id = auth.uid() and m.status = 'active' and m.role = any (p_roles);
$$;
grant execute on function private.my_org_ids_as(public.org_role[]) to authenticated;

drop policy org_members_select on public.org_members;
create policy org_members_select on public.org_members for select to authenticated
  using (
    profile_id = (select auth.uid())
    or org_id in (select private.my_org_ids_as(array['owner', 'admin', 'hiring_manager']::public.org_role[]))
    or (select private.auth_is_admin())
  );

-- 4. Commands (SUPER_PROMPT 5.3, steps 1 and 2). Every write is a command (section 8).
create function private.lock_my_org(p_org_id uuid, p_roles public.org_role[])
returns public.organizations
language plpgsql
set search_path = ''
as $$
declare
  v_org public.organizations;
begin
  select o.* into v_org from public.organizations o where o.id = p_org_id for update;
  if not found or not exists (
    select from public.org_members m
    where m.org_id = p_org_id and m.profile_id = auth.uid() and m.status = 'active' and m.role = any (p_roles)
  ) then
    perform private.wfp_refuse('organization_missing', 404);
  end if;
  return v_org;
end;
$$;

-- An employer's own organisation: a company or an individual. P2 already makes an individual one on
-- a first project, so setup completes that one rather than making a second. The type and a company's
-- name change only before a check starts: what Kraphtsmen's team checks is what was submitted.
create function public.set_up_organization(p_type public.org_type, p_name text default null)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_org public.organizations;
  v_name text := nullif(btrim(p_name), '');
begin
  select * into v_profile from private.lock_my_active_profile();
  if v_profile.active_role is distinct from 'employer' then
    perform private.wfp_refuse('employer_required', 403);
  end if;
  if p_type is null then
    perform private.wfp_refuse('organization_type_required', 400);
  end if;
  if p_type = 'individual' then
    v_name := null;
  elsif v_name is null or char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]' then
    perform private.wfp_refuse('company_name_invalid', 400);
  end if;

  select o.* into v_org
  from public.organizations o
  join public.org_members m on m.org_id = o.id
  where m.profile_id = v_profile.id and m.role = 'owner' and m.status = 'active'
  order by m.created_at
  limit 1
  for update of o;
  if not found then
    insert into public.organizations (type, name, created_by) values (p_type, v_name, v_profile.id) returning * into v_org;
    insert into public.org_members (org_id, profile_id, role) values (v_org.id, v_profile.id, 'owner');
    return v_org;
  end if;
  if v_org.type = p_type and v_org.name is not distinct from v_name then
    return v_org;
  end if;
  if v_org.verification_status in ('pending', 'approved') then
    perform private.wfp_refuse('organization_locked', 409, jsonb_build_object('verification_status', v_org.verification_status));
  end if;
  -- An individual organisation has no team beyond one site supervisor (Open Question 1).
  if p_type = 'individual' and exists (
    select from public.org_members m
    where m.org_id = v_org.id and m.role in ('admin', 'hiring_manager') and m.status <> 'removed'
  ) then
    perform private.wfp_refuse('organization_has_team', 409);
  end if;
  update public.organizations o
     set type = p_type,
         name = v_name,
         logo_path = case when p_type = 'company' then o.logo_path end,
         industry = case when p_type = 'company' then o.industry end,
         size = case when p_type = 'company' then o.size end,
         address_text = case when p_type = 'company' then o.address_text end,
         website = case when p_type = 'company' then o.website end,
         registration_number = case when p_type = 'company' then o.registration_number end,
         tin = case when p_type = 'company' then o.tin end,
         project_types = case when p_type = 'company' then o.project_types else '{}' end
   where o.id = v_org.id
  returning * into v_org;
  return v_org;
end;
$$;

-- The profile, saved whole by the owner or an admin. A company's name and business numbers are what
-- its check looks at, so they change only while no check is pending or approved; an individual sets
-- their town and note, and the company-only arguments are left out.
create function public.update_organization(
  p_org_id uuid,
  p_name text,
  p_industry text,
  p_size public.org_size,
  p_address_text text,
  p_place_id uuid,
  p_website text,
  p_description text,
  p_project_types public.org_project_type[],
  p_registration_number text,
  p_tin text
)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_name text := nullif(btrim(p_name), '');
  v_registration text := upper(nullif(btrim(p_registration_number), ''));
  v_tin text := upper(nullif(btrim(p_tin), ''));
begin
  perform private.lock_my_active_profile();
  select * into v_org from private.lock_my_org(p_org_id, array['owner', 'admin']::public.org_role[]);
  if v_org.type = 'individual' then
    update public.organizations o
       set place_id = p_place_id,
           description = nullif(btrim(p_description), '')
     where o.id = v_org.id
    returning * into v_org;
    return v_org;
  end if;

  if v_name is null or char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]' then
    perform private.wfp_refuse('company_name_invalid', 400);
  end if;
  if v_org.verification_status in ('pending', 'approved')
     and (v_name is distinct from v_org.name or v_registration is distinct from v_org.registration_number or v_tin is distinct from v_org.tin) then
    perform private.wfp_refuse('organization_locked', 409, jsonb_build_object('verification_status', v_org.verification_status));
  end if;
  update public.organizations o
     set name = v_name,
         industry = nullif(btrim(p_industry), ''),
         size = p_size,
         address_text = nullif(btrim(p_address_text), ''),
         place_id = p_place_id,
         website = nullif(btrim(p_website), ''),
         description = nullif(btrim(p_description), ''),
         project_types = coalesce((select array_agg(distinct t order by t) from unnest(p_project_types) as t), '{}'),
         registration_number = v_registration,
         tin = v_tin
   where o.id = v_org.id
  returning * into v_org;
  return v_org;
end;
$$;

-- 5. Logos (section 4.1's buckets): public, so a card can show one without a signed link; each name is
-- a random UUID in the company's folder, so a logo is only found through its card. The owner or an
-- admin uploads, then names it here; a replaced or removed logo goes to storage-sweep.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/jpeg', 'image/png']);

create function private.my_logo_folders()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.id::text
  from public.organizations o
  join public.org_members m on m.org_id = o.id
  where o.type = 'company' and m.profile_id = auth.uid() and m.status = 'active' and m.role in ('owner', 'admin');
$$;
grant execute on function private.my_logo_folders() to authenticated;

-- How many logo files a company holds, named or not, so an upload loop stops (the daily cleanup
-- removes the ones no card names).
create function private.logo_files_held(p_folder text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from storage.objects o where o.bucket_id = 'logos' and o.name like (p_folder || '/%');
$$;
grant execute on function private.logo_files_held(text) to authenticated;

create function public.set_organization_logo(p_org_id uuid, p_path text)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
begin
  perform private.lock_my_active_profile();
  select * into v_org from private.lock_my_org(p_org_id, array['owner', 'admin']::public.org_role[]);
  if v_org.type <> 'company' then
    perform private.wfp_refuse('company_required', 409);
  end if;
  if p_path is not null and (
    p_path !~ ('^' || v_org.id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$')
    or not exists (select from storage.objects o where o.bucket_id = 'logos' and o.name = p_path)
    or exists (select from private.storage_deletions s where s.bucket_id = 'logos' and s.name = p_path)
  ) then
    perform private.wfp_refuse('logo_not_uploaded', 400);
  end if;
  if v_org.logo_path is not null and v_org.logo_path is distinct from p_path then
    insert into private.storage_deletions (bucket_id, name, reason, marked_at)
    values ('logos', v_org.logo_path, 'logo_replaced', private.app_now())
    on conflict (bucket_id, name) do nothing;
  end if;
  update public.organizations o set logo_path = p_path where o.id = v_org.id returning * into v_org;
  return v_org;
end;
$$;

-- Redefined from 20261201090000_documents.sql, adding the logos rule.
drop policy objects_upload on storage.objects;
create policy objects_upload on storage.objects for insert to authenticated
  with check (
    (
      bucket_id = 'site-photos'
      and exists (
        select from public.photos f
        where f.storage_path = name and f.upload_status = 'pending' and f.contract_id in (select private.my_contract_ids())
      )
    )
    or (
      bucket_id = 'portraits'
      and (storage.foldername(name))[1] = (select auth.uid())::text
      and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
      and (select private.is_active_worker())
      and (select private.portrait_files_held()) < 10
    )
    or (
      bucket_id = 'documents'
      and (storage.foldername(name))[1] = (select auth.uid())::text
      and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
      and (select private.is_active_worker())
      and (select private.id_uploads_open())
      and (select private.document_files_held()) < 20
    )
    or (
      bucket_id = 'logos'
      and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
      and (storage.foldername(name))[1] in (select private.my_logo_folders())
      and private.logo_files_held((storage.foldername(name))[1]) < 10
    )
  );

-- logos_unused_cleanup, daily at 02:52 (section 6's job rules, as portraits_unused_cleanup): a logo
-- file no organisation names a day after its upload is marked for storage-sweep.
create function private.logos_unused_cleanup()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_marked integer;
begin
  insert into private.storage_deletions (bucket_id, name, reason, marked_at)
  select o.bucket_id, o.name, 'logo_unused', v_now
  from storage.objects o
  where o.bucket_id = 'logos'
    and o.created_at <= v_now - interval '1 day'
    and not exists (select from public.organizations g where g.logo_path = o.name)
    and not exists (select from private.storage_deletions d where d.bucket_id = o.bucket_id and d.name = o.name)
  order by o.created_at
  limit 1000
  on conflict (bucket_id, name) do nothing;
  get diagnostics v_marked = row_count;
  perform private.job_run_finish('logos_unused_cleanup', v_started, jsonb_build_object('marked', v_marked));
end;
$$;
select cron.schedule('logos_unused_cleanup', '52 2 * * *', 'select private.logos_unused_cleanup()');

-- 6. Projects (1.5): an end date, on or after the start; and any of the organisation's editors makes
-- one in the organisation they name, so a team's admin or hiring manager doesn't get an organisation
-- of their own. Without one named, P2's rule stands: the caller's own organisation, made on the first
-- project. The new arguments come as create_project_v2 and update_project_v2 (PLAN.md rule 7),
-- written from the latest bodies (20261120090000_review_fixes.sql and 20261119100000_projects.sql);
-- create_project and update_project stay as they were for the app already in the field, which knows
-- no end date, so its edits leave one alone.
alter table public.projects
  add column end_date date,
  add constraint projects_end_date_check check (end_date is null or start_date is null or end_date >= start_date);

create function public.create_project_v2(
  p_id uuid,
  p_name text,
  p_place_id uuid,
  p_address_text text,
  p_ghanapost_gps text,
  p_working_days smallint,
  p_working_hours_start time,
  p_working_hours_end time,
  p_start_date date,
  p_your_name text default null,
  p_end_date date default null,
  p_org_id uuid default null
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
  -- 20 a day is far above any real client's need, and keeps junk off the admin's list.
  if not public.take_rate_limit('create_project', encode(extensions.digest(v_profile.id::text, 'sha256'), 'hex'), 20, 86400) then
    perform private.wfp_refuse('project_limit_reached', 429);
  end if;

  if p_org_id is not null then
    if p_org_id not in (select private.my_org_ids_as(array['owner', 'admin', 'hiring_manager']::public.org_role[])) then
      perform private.wfp_refuse('organization_missing', 404);
    end if;
    v_org_id := p_org_id;
  else
    select m.org_id into v_org_id
    from public.org_members m
    where m.profile_id = v_profile.id and m.role = 'owner' and m.status = 'active'
    order by m.created_at
    limit 1;
  end if;
  -- A name given with the project is kept, whichever organisation it goes to: the form asks a person
  -- with none for it (/qa ISSUE-003, 3 Dec 2026). One is needed to make an organisation of their own,
  -- whose card carries it.
  if v_profile.full_name is null and nullif(btrim(p_your_name), '') is not null then
    if char_length(btrim(p_your_name)) > 100 then
      perform private.wfp_refuse('name_required', 400);
    end if;
    update public.profiles set full_name = btrim(p_your_name) where id = v_profile.id;
    v_profile.full_name := btrim(p_your_name);
  end if;
  if v_org_id is null then
    if v_profile.full_name is null then
      perform private.wfp_refuse('name_required', 400);
    end if;
    insert into public.organizations (type, created_by) values ('individual', v_profile.id) returning id into v_org_id;
    insert into public.org_members (org_id, profile_id, role) values (v_org_id, v_profile.id, 'owner');
  end if;

  insert into public.projects (
    id, org_id, name, address_text, place_id, approx_point, ghanapost_gps,
    working_days, working_hours_start, working_hours_end, start_date, end_date, created_by
  )
  values (
    p_id, v_org_id, p_name, p_address_text, p_place_id, private.place_point(p_place_id), p_ghanapost_gps,
    p_working_days, p_working_hours_start, p_working_hours_end, p_start_date, p_end_date, v_profile.id
  )
  returning * into v_project;
  return v_project;
end;
$$;

-- The end date has no default: leaving it out would clear it.
create function public.update_project_v2(
  p_id uuid,
  p_name text,
  p_place_id uuid,
  p_address_text text,
  p_ghanapost_gps text,
  p_working_days smallint,
  p_working_hours_start time,
  p_working_hours_end time,
  p_start_date date,
  p_end_date date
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
         start_date = p_start_date,
         end_date = p_end_date
   where id = v_project.id
  returning * into v_project;
  return v_project;
end;
$$;

grant execute on function public.set_up_organization(public.org_type, text) to authenticated;
grant execute on function public.update_organization(uuid, text, text, public.org_size, text, uuid, text, text, public.org_project_type[], text, text) to authenticated;
grant execute on function public.set_organization_logo(uuid, text) to authenticated;
grant execute on function public.create_project_v2(uuid, text, uuid, text, text, smallint, time, time, date, text, date, uuid) to authenticated;
grant execute on function public.update_project_v2(uuid, text, uuid, text, text, smallint, time, time, date, date) to authenticated;
