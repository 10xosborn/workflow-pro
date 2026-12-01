-- Slice 1.2, the worker profile (docs/slices/1.2-worker-profile.md, step 1; PLAN.md sections 4.1,
-- 4.2, 8 and 9.5): the profile columns P1 left, the worker's own profile tables, the public card
-- and the completeness meter kept by triggers, the publish, availability and custom-skill
-- commands, the portraits bucket's rules, and account deletion. The skills list is the next
-- migration.
--
-- The worker writes their own rows directly (section 8's matrix: S, I, U, D own), on the columns
-- they may set; the derived ones (`published_at`, `completeness_pct`, `missing`, the availability
-- pair) change only through the commands and triggers here. Each trigger that checks or derives
-- runs as definer, because it reads past RLS and calls System functions the caller can't.

-- 1. Profiles: languages, the area and the point distances are measured from, and the portrait.

alter table public.profiles
  add column languages text[] not null default '{}',
  add column area_place_id uuid references public.places (id),
  add column home_point extensions.geography(Point, 4326),
  add column portrait_path text;
create index profiles_area_place_id_idx on public.profiles (area_place_id);
create index profiles_home_point_idx on public.profiles using gist (home_point);
alter table public.profiles
  -- SUPER_PROMPT 5.2's languages; the trigger below keeps each once.
  add constraint profiles_languages_check check (
    languages <@ array['english', 'twi', 'ga', 'ewe', 'hausa', 'fante', 'dagbani', 'other']::text[]
  ),
  -- A portrait sits in its owner's own folder of the portraits bucket, under a client-made id.
  add constraint profiles_portrait_path_check check (
    portrait_path is null
    or portrait_path ~ ('^' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
  );

-- A deleted profile keeps nothing personal: the new columns join the list, as its comment asks.
alter table public.profiles drop constraint profiles_deleted_is_empty;
alter table public.profiles add constraint profiles_deleted_is_empty check (
  (status = 'deleted') = (deleted_at is not null)
  and (
    status <> 'deleted'
    or (
      full_name is null and phone_e164 is null and email is null and active_role is null
      and languages = '{}' and area_place_id is null and home_point is null and portrait_path is null
    )
  )
);

-- What the worker sets, tidied and checked. Profiles are inserted only by the sign-up trigger,
-- which sets none of these, so updates are all there is to check.
create function private.profiles_worker_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Each language once, in the order chosen.
  new.languages := array(
    select u.language from unnest(new.languages) with ordinality as u(language, n) group by u.language order by min(u.n)
  );
  -- The point is the area's until the map pin exists (the Google Maps key): set here, never by the client.
  new.home_point := (select p.point from public.places p where p.id = new.area_place_id);
  -- A new portrait names a file its worker has uploaded and storage-sweep isn't about to delete. A
  -- path outside their own folder is left to the check, so the answer says nothing about others' files.
  if new.portrait_path is not null and new.portrait_path is distinct from old.portrait_path
     and starts_with(new.portrait_path, new.id::text || '/') and (
    not exists (select from storage.objects o where o.bucket_id = 'portraits' and o.name = new.portrait_path)
    or exists (select from private.storage_deletions d where d.bucket_id = 'portraits' and d.name = new.portrait_path)
  ) then
    perform private.wfp_refuse('portrait_not_uploaded', 409);
  end if;
  return new;
end;
$$;
create trigger profiles_worker_fields before update of area_place_id, languages, portrait_path on public.profiles
  for each row execute function private.profiles_worker_fields();

-- A replaced or removed portrait's file goes to storage-sweep, which deletes it with the service role.
create function private.profiles_mark_old_portrait()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.storage_deletions (bucket_id, name, reason, marked_at)
  values ('portraits', old.portrait_path, case when new.status = 'deleted' then 'account_deleted' else 'portrait_replaced' end, private.app_now())
  on conflict (bucket_id, name) do nothing;
  return null;
end;
$$;
create trigger profiles_mark_old_portrait after update of portrait_path on public.profiles
  for each row when (old.portrait_path is not null and old.portrait_path is distinct from new.portrait_path)
  execute function private.profiles_mark_old_portrait();

grant update (languages, area_place_id, portrait_path) on public.profiles to authenticated;

-- 2. The worker's own profile (section 4.1).
create type public.job_type as enum ('full_time', 'contract', 'day_labour');
create type public.worker_availability as enum ('available_now', 'busy_until');
create type public.skill_status as enum ('approved', 'pending', 'rejected');

create table public.worker_profiles (
  profile_id uuid primary key references public.profiles (id),
  years_experience smallint check (years_experience between 0 and 60),
  job_types public.job_type[] not null default '{}',
  -- Monday is bit 0 and Sunday bit 6, as a project's working days are.
  working_days smallint not null default 0 check (working_days between 0 and 127),
  expected_daily_pesewas bigint check (expected_daily_pesewas > 0),
  expected_monthly_pesewas bigint check (expected_monthly_pesewas > 0),
  travel_radius_km smallint check (travel_radius_km between 1 and 200),
  available_from date,
  availability public.worker_availability not null default 'available_now',
  busy_until date,
  notes text check (notes is null or (notes = btrim(notes) and char_length(notes) between 1 and 500)),
  -- Derived: `published_at` is the worker's choice, set only by the publish commands; the card shows
  -- them only while it also holds what matching needs. The meter's two are set by its trigger.
  published_at timestamptz,
  completeness_pct smallint not null default 0 check (completeness_pct between 0 and 100),
  missing text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint worker_profiles_busy_check check ((availability = 'busy_until') = (busy_until is not null))
);
create trigger worker_profiles_set_updated_at before update on public.worker_profiles
  for each row execute function private.set_updated_at();

-- Each job type once, in the order chosen.
create function private.worker_profiles_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.job_types := array(
    select u.job_type from unnest(new.job_types) with ordinality as u(job_type, n) group by u.job_type order by min(u.n)
  );
  return new;
end;
$$;
create trigger worker_profiles_fields before insert or update of job_types on public.worker_profiles
  for each row execute function private.worker_profiles_fields();

-- A primary trade and up to two more (section 4.1).
create table public.worker_trades (
  worker_id uuid not null references public.profiles (id),
  trade_id uuid not null references public.trades (id),
  is_primary boolean not null,
  created_at timestamptz not null default now(),
  primary key (worker_id, trade_id)
);
create unique index worker_trades_one_primary_idx on public.worker_trades (worker_id) where is_primary;
create index worker_trades_trade_id_idx on public.worker_trades (trade_id);

-- Each trade's skills (section 4.2): the seeded ones by i18n key, and a worker's own, waiting for
-- the admin's review (1.11) and shown only on its worker's profile until approved.
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references public.trades (id),
  name_key text,
  custom_name text,
  is_custom boolean not null default false,
  moderation_status public.skill_status not null default 'approved',
  created_by uuid references public.profiles (id),
  sort integer,
  created_at timestamptz not null default now(),
  constraint skills_trade_id_name_key_key unique (trade_id, name_key),
  constraint skills_kind_check check (
    (not is_custom and name_key is not null and custom_name is null and moderation_status = 'approved' and created_by is null)
    or (is_custom and name_key is null and custom_name is not null)
  ),
  constraint skills_name_key_check check (name_key is null or name_key ~ '^skill\.[a-z][A-Za-z]*\.[a-z][A-Za-z]*$'),
  constraint skills_custom_name_check check (
    custom_name is null
    or (custom_name = btrim(custom_name) and char_length(custom_name) between 2 and 60 and custom_name !~ '[[:cntrl:]]')
  )
);
create index skills_created_by_idx on public.skills (created_by);
create unique index skills_custom_once_idx on public.skills (trade_id, created_by, lower(custom_name)) where is_custom;

create table public.worker_skills (
  worker_id uuid not null references public.profiles (id),
  skill_id uuid not null references public.skills (id),
  created_at timestamptz not null default now(),
  primary key (worker_id, skill_id)
);
create index worker_skills_skill_id_idx on public.worker_skills (skill_id);

create table public.work_history (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.profiles (id),
  role text not null check (role = btrim(role) and char_length(role) between 1 and 80 and role !~ '[[:cntrl:]]'),
  company_or_project text not null check (
    company_or_project = btrim(company_or_project) and char_length(company_or_project) between 1 and 120 and company_or_project !~ '[[:cntrl:]]'
  ),
  years smallint not null check (years between 0 and 60),
  town text check (town is null or (town = btrim(town) and char_length(town) between 1 and 80 and town !~ '[[:cntrl:]]')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index work_history_worker_id_idx on public.work_history (worker_id);
create trigger work_history_set_updated_at before update on public.work_history
  for each row execute function private.set_updated_at();

-- The public card (section 4.1): what a verified organisation's hiring members may read. No phone,
-- no exact location, no documents, no expected rate. Kept by the triggers below.
create table public.worker_cards (
  worker_id uuid primary key references public.profiles (id),
  full_name text,
  portrait_path text,
  area_label text,
  trades jsonb not null default '[]',
  skills jsonb not null default '[]',
  years_experience smallint,
  languages text[] not null default '{}',
  badges text[] not null default '{}',
  rating_average numeric(2, 1),
  rating_count integer not null default 0,
  completed_contracts integer not null default 0,
  published boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 3. The rules a direct write can't state in a check. A BEFORE trigger runs ahead of the insert
-- policy, so each check says nothing about another person's rows: the policy refuses those next.

-- At most three trades, one of them primary (the unique index): a primary and two more. Counting
-- all three, not the secondary ones, lets the app move the primary to another of them in two writes
-- without passing through a refused state.
create function private.worker_trades_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from new.worker_id then
    return new;
  end if;
  perform from public.profiles p where p.id = new.worker_id for no key update;
  if not exists (select from public.trades t where t.id = new.trade_id and t.active) then
    perform private.wfp_refuse('trade_unknown', 404);
  end if;
  if (select count(*) from public.worker_trades t where t.worker_id = new.worker_id and t.trade_id <> new.trade_id) >= 3 then
    perform private.wfp_refuse('trade_limit', 409);
  end if;
  return new;
end;
$$;
create trigger worker_trades_check before insert on public.worker_trades
  for each row execute function private.worker_trades_check();

-- A trade that goes takes its skills with it.
create function private.worker_trades_drop_skills()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.worker_skills ws
   using public.skills s
   where ws.worker_id = old.worker_id and ws.skill_id = s.id and s.trade_id = old.trade_id;
  return null;
end;
$$;
create trigger worker_trades_drop_skills after delete on public.worker_trades
  for each row execute function private.worker_trades_drop_skills();

-- A skill belongs to one of the worker's trades, and is approved or the worker's own.
create function private.worker_skills_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from new.worker_id then
    return new;
  end if;
  if not exists (
    select from public.skills s
    join public.worker_trades t on t.trade_id = s.trade_id and t.worker_id = new.worker_id
    where s.id = new.skill_id and (s.moderation_status = 'approved' or s.created_by = new.worker_id)
  ) then
    perform private.wfp_refuse('skill_not_allowed', 409);
  end if;
  return new;
end;
$$;
create trigger worker_skills_check before insert on public.worker_skills
  for each row execute function private.worker_skills_check();

-- A custom skill not yet approved goes once its worker no longer lists it, so it leaves the
-- admin's queue and doesn't count against their five.
create function private.worker_skills_drop_unused_custom()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.skills s
   where s.id = old.skill_id and s.is_custom and s.moderation_status <> 'approved' and s.created_by = old.worker_id
     and not exists (select from public.worker_skills ws where ws.skill_id = s.id);
  return null;
end;
$$;
create trigger worker_skills_drop_unused_custom after delete on public.worker_skills
  for each row execute function private.worker_skills_drop_unused_custom();

-- At most 20 jobs in the work history.
create function private.work_history_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from new.worker_id then
    return new;
  end if;
  perform from public.profiles p where p.id = new.worker_id for no key update;
  if (select count(*) from public.work_history h where h.worker_id = new.worker_id) >= 20 then
    perform private.wfp_refuse('work_history_limit', 409);
  end if;
  return new;
end;
$$;
create trigger work_history_check before insert on public.work_history
  for each row execute function private.work_history_check();

-- 4. The completeness meter and the card (section 9.5: fields filled ÷ fields available).

-- The fields publishing needs, because matching can't work without them, in the order the app names them.
create function private.worker_publish_missing(p_worker_id uuid)
returns text[]
language sql
stable
set search_path = ''
as $$
  select array_remove(array[
    case when not exists (select from public.worker_trades t where t.worker_id = p_worker_id and t.is_primary) then 'primary_trade' end,
    case when p.area_place_id is null then 'area' end,
    case when coalesce(w.working_days, 0) = 0 then 'working_days' end,
    case when w.travel_radius_km is null then 'travel_radius' end,
    case when w.expected_daily_pesewas is null then 'daily_rate' end
  ], null)
  from public.profiles p
  left join public.worker_profiles w on w.profile_id = p.id
  where p.id = p_worker_id;
$$;

-- The meter and the card, from the worker's rows. Called by the triggers below (as definer).
create function private.refresh_worker(p_worker_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_worker public.worker_profiles;
  v_missing text[];
  v_pct smallint;
  v_fields constant integer := 13;
begin
  select * into v_worker from public.worker_profiles w where w.profile_id = p_worker_id;
  if not found then
    delete from public.worker_cards c where c.worker_id = p_worker_id;
    return;
  end if;
  select * into v_profile from public.profiles p where p.id = p_worker_id;

  -- The meter's thirteen fields, each counted once, in the order the app names what's missing. The
  -- optional monthly expectation, notes and email don't count against anyone.
  v_missing := array_remove(array[
    case when v_profile.full_name is null then 'name' end,
    case when v_profile.area_place_id is null then 'area' end,
    case when v_profile.portrait_path is null then 'portrait' end,
    case when not exists (select from public.worker_trades t where t.worker_id = p_worker_id and t.is_primary) then 'primary_trade' end,
    case when not exists (select from public.worker_skills s where s.worker_id = p_worker_id) then 'skills' end,
    case when v_worker.years_experience is null then 'years' end,
    case when cardinality(v_profile.languages) = 0 then 'languages' end,
    case when v_worker.working_days = 0 then 'working_days' end,
    case when cardinality(v_worker.job_types) = 0 then 'job_types' end,
    case when v_worker.expected_daily_pesewas is null then 'daily_rate' end,
    case when v_worker.travel_radius_km is null then 'travel_radius' end,
    case when v_worker.available_from is null then 'available_from' end,
    case when not exists (select from public.work_history h where h.worker_id = p_worker_id) then 'work_history' end
  ], null);
  v_pct := ((v_fields - cardinality(v_missing)) * 100) / v_fields;
  update public.worker_profiles w
     set completeness_pct = v_pct, missing = v_missing
   where w.profile_id = p_worker_id
     and (w.completeness_pct is distinct from v_pct or w.missing is distinct from v_missing);

  insert into public.worker_cards as c (
    worker_id, full_name, portrait_path, area_label, trades, skills, years_experience, languages,
    completed_contracts, published, updated_at
  )
  select
    p_worker_id,
    v_profile.full_name,
    v_profile.portrait_path,
    -- The place's name, never its point.
    (select pl.name || ', ' || pl.region from public.places pl where pl.id = v_profile.area_place_id),
    coalesce((
      select jsonb_agg(jsonb_build_object('trade_id', t.id, 'slug', t.slug, 'name_key', t.name_key, 'glyph_key', t.glyph_key, 'primary', wt.is_primary)
             order by wt.is_primary desc, t.sort)
      from public.worker_trades wt join public.trades t on t.id = wt.trade_id
      where wt.worker_id = p_worker_id
    ), '[]'::jsonb),
    -- Only approved skills: a custom one waiting for review shows on its worker's own profile alone.
    coalesce((
      select jsonb_agg(jsonb_build_object('skill_id', s.id, 'trade_id', s.trade_id, 'name_key', s.name_key, 'custom_name', s.custom_name)
             order by s.sort nulls last, s.custom_name)
      from public.worker_skills ws join public.skills s on s.id = ws.skill_id
      where ws.worker_id = p_worker_id and s.moderation_status = 'approved'
    ), '[]'::jsonb),
    v_worker.years_experience,
    v_profile.languages,
    (select count(*) from public.contracts ct where ct.worker_id = p_worker_id and ct.status = 'completed'),
    -- Published, active, and still holding what matching needs.
    v_worker.published_at is not null and v_profile.status = 'active'
      and cardinality(private.worker_publish_missing(p_worker_id)) = 0,
    private.app_now()
  on conflict (worker_id) do update
     set full_name = excluded.full_name,
         portrait_path = excluded.portrait_path,
         area_label = excluded.area_label,
         trades = excluded.trades,
         skills = excluded.skills,
         years_experience = excluded.years_experience,
         languages = excluded.languages,
         completed_contracts = excluded.completed_contracts,
         published = excluded.published,
         updated_at = excluded.updated_at;
end;
$$;

-- What changes the meter or the card: the trigger's argument names the column holding the worker's
-- id. The meter's own columns are left out of worker_profiles' list, so its update doesn't call
-- the refresh again.
create function private.refresh_worker_from_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.refresh_worker((to_jsonb(case when tg_op = 'DELETE' then old else new end) ->> tg_argv[0])::uuid);
  return null;
end;
$$;
create trigger profiles_refresh_worker after update of full_name, area_place_id, languages, portrait_path, status on public.profiles
  for each row when (old.is_worker or new.is_worker)
  execute function private.refresh_worker_from_row('id');
create trigger worker_profiles_refresh after insert or update of
  years_experience, job_types, working_days, expected_daily_pesewas, expected_monthly_pesewas, travel_radius_km,
  available_from, availability, busy_until, notes, published_at
  on public.worker_profiles
  for each row execute function private.refresh_worker_from_row('profile_id');
create trigger worker_trades_refresh after insert or update or delete on public.worker_trades
  for each row execute function private.refresh_worker_from_row('worker_id');
create trigger worker_skills_refresh after insert or delete on public.worker_skills
  for each row execute function private.refresh_worker_from_row('worker_id');
create trigger work_history_refresh after insert or update or delete on public.work_history
  for each row execute function private.refresh_worker_from_row('worker_id');
-- A contract completed (or no longer counted as completed) changes its worker's card.
create trigger contracts_refresh_worker after update of status on public.contracts
  for each row when (new.worker_id is not null and (old.status = 'completed') <> (new.status = 'completed'))
  execute function private.refresh_worker_from_row('worker_id');

-- A custom skill the admin approves, rejects or renames changes the cards that list it.
create function private.refresh_workers_of_skill()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_worker_id uuid;
begin
  for v_worker_id in select ws.worker_id from public.worker_skills ws where ws.skill_id = new.id loop
    perform private.refresh_worker(v_worker_id);
  end loop;
  return null;
end;
$$;
create trigger skills_refresh_workers after update of moderation_status, custom_name, name_key on public.skills
  for each row execute function private.refresh_workers_of_skill();

-- 5. The commands.

-- True when the caller is an active worker.
create function private.is_active_worker()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select from public.profiles p where p.id = auth.uid() and p.is_worker and p.status = 'active');
$$;

-- Publishing needs what matching can't work without; a profile missing one is refused with the
-- fields named. Publishing again is a no-op.
create function public.publish_worker_profile()
returns public.worker_cards
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missing text[];
  v_card public.worker_cards;
begin
  if not private.is_active_worker() then
    perform private.wfp_refuse('worker_required', 403);
  end if;
  perform from public.worker_profiles w where w.profile_id = auth.uid() for update;
  v_missing := private.worker_publish_missing(auth.uid());
  if cardinality(v_missing) > 0 then
    perform private.wfp_refuse('profile_incomplete', 409, jsonb_build_object('missing', to_jsonb(v_missing)));
  end if;
  update public.worker_profiles w set published_at = private.app_now()
   where w.profile_id = auth.uid() and w.published_at is null;
  select * into v_card from public.worker_cards c where c.worker_id = auth.uid();
  return v_card;
end;
$$;

-- Unpublishing hides the card; the profile stays, to publish again.
create function public.unpublish_worker_profile()
returns public.worker_cards
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card public.worker_cards;
begin
  if not private.is_active_worker() then
    perform private.wfp_refuse('worker_required', 403);
  end if;
  update public.worker_profiles w set published_at = null
   where w.profile_id = auth.uid() and w.published_at is not null;
  select * into v_card from public.worker_cards c where c.worker_id = auth.uid();
  return v_card;
end;
$$;

-- "Available now", or "Busy until" a day from tomorrow to a year ahead, by the Ghana date.
create function public.set_availability(p_availability public.worker_availability, p_busy_until date)
returns public.worker_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (private.app_now() at time zone 'Africa/Accra')::date;
  v_worker public.worker_profiles;
begin
  if not private.is_active_worker() then
    perform private.wfp_refuse('worker_required', 403);
  end if;
  if p_availability is null
     or (p_availability = 'busy_until' and (p_busy_until is null or p_busy_until <= v_today or p_busy_until > v_today + 365)) then
    perform private.wfp_refuse('busy_until_invalid', 400);
  end if;
  update public.worker_profiles w
     set availability = p_availability,
         busy_until = case when p_availability = 'busy_until' then p_busy_until end
   where w.profile_id = auth.uid()
  returning * into v_worker;
  if not found then
    perform private.wfp_refuse('profile_missing', 404);
  end if;
  return v_worker;
end;
$$;

-- A worker's own skill for one of their trades, waiting for review, and added to their profile. The
-- same name again (in any case) gives back the one they have. Five may wait at once.
create function public.add_custom_skill(p_trade_id uuid, p_name text)
returns public.skills
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_skill public.skills;
begin
  if not private.is_active_worker() then
    perform private.wfp_refuse('worker_required', 403);
  end if;
  perform from public.profiles p where p.id = auth.uid() for no key update;
  if not exists (select from public.worker_trades t where t.worker_id = auth.uid() and t.trade_id = p_trade_id) then
    perform private.wfp_refuse('trade_unknown', 404);
  end if;
  if char_length(v_name) not between 2 and 60 or v_name ~ '[[:cntrl:]]' then
    perform private.wfp_refuse('custom_skill_invalid', 400);
  end if;
  select * into v_skill from public.skills s
   where s.is_custom and s.trade_id = p_trade_id and s.created_by = auth.uid() and lower(s.custom_name) = lower(v_name);
  if not found then
    if (select count(*) from public.skills s where s.is_custom and s.created_by = auth.uid() and s.moderation_status = 'pending') >= 5 then
      perform private.wfp_refuse('custom_skill_limit', 409);
    end if;
    insert into public.skills (trade_id, custom_name, is_custom, moderation_status, created_by)
    values (p_trade_id, v_name, true, 'pending', auth.uid())
    returning * into v_skill;
  end if;
  insert into public.worker_skills (worker_id, skill_id) values (auth.uid(), v_skill.id) on conflict do nothing;
  return v_skill;
end;
$$;

-- 6. Access (section 8's matrix). The worker reads and writes their own rows; the admin reads all;
-- the owners, admins and hiring managers of a verified organisation read published cards.

-- True when the caller hires for a verified organisation (site supervisors don't read cards).
create function private.is_verified_org_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select from public.org_members m
    join public.organizations o on o.id = m.org_id
    where m.profile_id = auth.uid() and m.status = 'active'
      and m.role in ('owner', 'admin', 'hiring_manager') and o.verification_status = 'approved'
  );
$$;
grant execute on function private.is_active_worker() to authenticated;
grant execute on function private.is_verified_org_member() to authenticated;

grant execute on function public.publish_worker_profile() to authenticated;
grant execute on function public.unpublish_worker_profile() to authenticated;
grant execute on function public.set_availability(public.worker_availability, date) to authenticated;
grant execute on function public.add_custom_skill(uuid, text) to authenticated;

alter table public.worker_profiles enable row level security;
alter table public.worker_trades enable row level security;
alter table public.skills enable row level security;
alter table public.worker_skills enable row level security;
alter table public.work_history enable row level security;
alter table public.worker_cards enable row level security;

-- The profile row isn't deleted directly: unpublishing hides it, and account deletion removes it.
grant select on public.worker_profiles to authenticated;
grant insert (profile_id, years_experience, job_types, working_days, expected_daily_pesewas, expected_monthly_pesewas, travel_radius_km, available_from, notes)
  on public.worker_profiles to authenticated;
grant update (years_experience, job_types, working_days, expected_daily_pesewas, expected_monthly_pesewas, travel_radius_km, available_from, notes)
  on public.worker_profiles to authenticated;
create policy worker_profiles_select on public.worker_profiles for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.auth_is_admin()));
create policy worker_profiles_insert on public.worker_profiles for insert to authenticated
  with check (profile_id = (select auth.uid()) and (select private.is_active_worker()));
create policy worker_profiles_update on public.worker_profiles for update to authenticated
  using (profile_id = (select auth.uid()) and (select private.is_active_worker()))
  with check (profile_id = (select auth.uid()) and (select private.is_active_worker()));

grant select on public.worker_trades to authenticated;
grant insert (worker_id, trade_id, is_primary) on public.worker_trades to authenticated;
grant update (is_primary) on public.worker_trades to authenticated;
grant delete on public.worker_trades to authenticated;
create policy worker_trades_select on public.worker_trades for select to authenticated
  using (worker_id = (select auth.uid()) or (select private.auth_is_admin()));
create policy worker_trades_insert on public.worker_trades for insert to authenticated
  with check (worker_id = (select auth.uid()) and (select private.is_active_worker()));
create policy worker_trades_update on public.worker_trades for update to authenticated
  using (worker_id = (select auth.uid()) and (select private.is_active_worker()))
  with check (worker_id = (select auth.uid()) and (select private.is_active_worker()));
create policy worker_trades_delete on public.worker_trades for delete to authenticated
  using (worker_id = (select auth.uid()) and (select private.is_active_worker()));

-- Everyone reads the approved list; a custom skill waiting for review only its worker and the admin.
grant select on public.skills to authenticated;
create policy skills_select on public.skills for select to authenticated
  using (moderation_status = 'approved' or created_by = (select auth.uid()) or (select private.auth_is_admin()));

grant select on public.worker_skills to authenticated;
grant insert (worker_id, skill_id) on public.worker_skills to authenticated;
grant delete on public.worker_skills to authenticated;
create policy worker_skills_select on public.worker_skills for select to authenticated
  using (worker_id = (select auth.uid()) or (select private.auth_is_admin()));
create policy worker_skills_insert on public.worker_skills for insert to authenticated
  with check (worker_id = (select auth.uid()) and (select private.is_active_worker()));
create policy worker_skills_delete on public.worker_skills for delete to authenticated
  using (worker_id = (select auth.uid()) and (select private.is_active_worker()));

grant select on public.work_history to authenticated;
grant insert (worker_id, role, company_or_project, years, town) on public.work_history to authenticated;
grant update (role, company_or_project, years, town) on public.work_history to authenticated;
grant delete on public.work_history to authenticated;
create policy work_history_select on public.work_history for select to authenticated
  using (worker_id = (select auth.uid()) or (select private.auth_is_admin()));
create policy work_history_insert on public.work_history for insert to authenticated
  with check (worker_id = (select auth.uid()) and (select private.is_active_worker()));
create policy work_history_update on public.work_history for update to authenticated
  using (worker_id = (select auth.uid()) and (select private.is_active_worker()))
  with check (worker_id = (select auth.uid()) and (select private.is_active_worker()));
create policy work_history_delete on public.work_history for delete to authenticated
  using (worker_id = (select auth.uid()) and (select private.is_active_worker()));

-- Blocks arrive with chat (1.9), which adds "minus blocks" to this rule.
grant select on public.worker_cards to authenticated;
create policy worker_cards_select on public.worker_cards for select to authenticated
  using (
    worker_id = (select auth.uid())
    or (select private.auth_is_admin())
    or (published and (select private.is_verified_org_member()))
  );

-- 7. The portraits bucket (section 13): private, JPEG only, up to 1 MB. A worker writes only to
-- their own folder, under a new name each time (no overwrite, so no update rule); a file is read by
-- its owner, the admin and, for a published card's own portrait, whoever may read the card. Files
-- are deleted only by storage-sweep. storage.objects keeps one permissive policy per command, so the
-- site-photos rules join these unchanged.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portraits', 'portraits', false, 1048576, array['image/jpeg']);

drop policy site_photos_read on storage.objects;
drop policy site_photos_upload on storage.objects;
create policy objects_read on storage.objects for select to authenticated
  using (
    (bucket_id = 'site-photos' and exists (select from public.photos f where f.storage_path = name))
    or (
      bucket_id = 'portraits'
      and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select private.auth_is_admin())
        or ((select private.is_verified_org_member()) and exists (
          select from public.worker_cards c where c.published and c.portrait_path = name
        ))
      )
    )
  );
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
    )
  );

-- portraits_unused_cleanup, daily at 02:50 (section 6's job rules, as photos_pending_cleanup): a
-- portrait file no profile names a day after its upload (the app uploads, then saves the path) is
-- marked for storage-sweep, so an upload that never reached the profile doesn't stay for good.
create function private.portraits_unused_cleanup()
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
  select o.bucket_id, o.name, 'portrait_unused', v_now
  from storage.objects o
  where o.bucket_id = 'portraits'
    and o.created_at <= v_now - interval '1 day'
    and not exists (select from public.profiles p where p.portrait_path = o.name)
    and not exists (select from private.storage_deletions d where d.bucket_id = o.bucket_id and d.name = o.name)
  order by o.created_at
  limit 1000
  on conflict (bucket_id, name) do nothing;
  get diagnostics v_marked = row_count;
  perform private.job_run_finish('portraits_unused_cleanup', v_started, jsonb_build_object('marked', v_marked));
end;
$$;
select cron.schedule('portraits_unused_cleanup', '50 2 * * *', 'select private.portraits_unused_cleanup()');

-- 8. Account deletion (section 5.10, Account): redefined from its latest body, in
-- 20261120090000_review_fixes.sql, adding the worker's profile rows, work history and card, the
-- custom skills nobody else uses (an approved one stays on the list, without its author), and the
-- portrait's file.
create or replace function private.anonymise_profile(p_profile_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_phone text;
begin
  select p.phone_e164 into v_phone from public.profiles p where p.id = p_profile_id;
  update public.crew_invites i
     set phone_e164 = null,
         name_given = null,
         decline_reason = null,
         status = case when i.status = 'sent' then 'withdrawn'::public.crew_invite_status else i.status end,
         ended_at = coalesce(i.ended_at, private.app_now())
   where i.worker_id = p_profile_id or (i.worker_id is null and v_phone is not null and i.phone_e164 = v_phone);
  -- Unlisting a custom skill not yet approved deletes it (worker_skills_drop_unused_custom).
  delete from public.worker_skills where worker_id = p_profile_id;
  delete from public.worker_trades where worker_id = p_profile_id;
  delete from public.work_history where worker_id = p_profile_id;
  delete from public.worker_profiles where profile_id = p_profile_id;
  delete from public.worker_cards where worker_id = p_profile_id;
  update public.skills set created_by = null where created_by = p_profile_id;
  -- Clearing the portrait path marks its file for storage-sweep (profiles_mark_old_portrait).
  update public.profiles
     set full_name = null,
         phone_e164 = null,
         email = null,
         active_role = null,
         time_zone = default,
         quiet_start = default,
         quiet_end = default,
         languages = '{}',
         area_place_id = null,
         portrait_path = null,
         status = 'deleted',
         deleted_at = private.app_now()
   where id = p_profile_id
     and status <> 'deleted';
  update public.consents
     set withdrawn_at = private.app_now()
   where profile_id = p_profile_id
     and withdrawn_at is null;
  delete from public.admin_users where profile_id = p_profile_id;
  delete from public.push_tokens where profile_id = p_profile_id;
  delete from public.notifications where recipient_id = p_profile_id and read_at is null;
end;
$$;
