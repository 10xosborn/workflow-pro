-- The crew, recorded by the admin, and the pilot contracts their confirmation makes (P2 build sheet,
-- step 2; PLAN.md sections 4.4, 4.5, 5.4, 8 and 10). P2 has no job, application, offer or signing:
-- the admin records each person, by phone, with the terms the client and they already agreed, and
-- the person confirms those terms in the app, which starts their contract.

-- Pay bases (section 4): daily, monthly and fixed come with jobs; `weekly` is the pilot track's fixed
-- weekly wage (section 16). P2's crew records use daily and weekly.
create type public.pay_basis as enum ('daily', 'weekly', 'monthly', 'fixed');
create type public.crew_invite_status as enum ('sent', 'confirmed', 'declined', 'withdrawn', 'expired');
create type public.contract_mode as enum ('standard', 'pilot');
-- How a contract began: through an accepted offer (2.1, 2.2), or from a crew record its worker
-- confirmed (P2; an ADDITION to section 5.4's entry into `active`).
create type public.contract_origin as enum ('offer', 'pilot_record');
create type public.contract_status as enum ('draft', 'awaiting_signatures', 'active', 'completed', 'terminated', 'voided');

-- One person the admin has added to a pilot project, by phone, with the agreed terms (P2 build sheet:
-- an ADDITION for the pilot track; 1.8a's job invites come with jobs). The admin's panel makes the
-- id, so a retried invite is a replay. `name_given` is how the client and the admin know the person.
-- A non-user's name and number go 30 days after the invite ends (Decision 4; housekeeping_purge).
create table public.crew_invites (
  id uuid primary key,
  project_id uuid not null references public.projects (id),
  invited_by uuid not null references public.profiles (id),
  phone_e164 text,
  name_given text,
  worker_id uuid references public.profiles (id),
  trade_id uuid not null references public.trades (id),
  pay_basis public.pay_basis not null,
  daily_rate_pesewas bigint,
  weekly_wage_pesewas bigint,
  working_days smallint not null,
  hours_start time not null,
  hours_end time not null,
  start_date date not null,
  status public.crew_invite_status not null default 'sent',
  decline_reason text,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crew_invites_phone_e164_check check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  constraint crew_invites_name_given_check check (
    name_given is null or (name_given = btrim(name_given) and char_length(name_given) between 1 and 100 and name_given !~ '[[:cntrl:]]')
  ),
  constraint crew_invites_pay_check check (
    (pay_basis = 'daily' and daily_rate_pesewas > 0 and weekly_wage_pesewas is null)
    or (pay_basis = 'weekly' and weekly_wage_pesewas > 0 and daily_rate_pesewas is null)
  ),
  constraint crew_invites_working_days_check check (working_days between 1 and 127),
  constraint crew_invites_hours_check check (hours_start < hours_end),
  constraint crew_invites_decline_reason_check check (
    decline_reason is null or (decline_reason = btrim(decline_reason) and char_length(decline_reason) between 1 and 500)
  ),
  -- A live invite names someone to reach; an ended one records when it ended.
  constraint crew_invites_live_check check (
    (status = 'sent') = (ended_at is null)
    and (status <> 'sent' or (phone_e164 is not null and name_given is not null))
  ),
  constraint crew_invites_answered_check check (status not in ('confirmed', 'declined') or worker_id is not null),
  constraint crew_invites_declined_check check ((status = 'declined') = (decline_reason is not null))
);
create index crew_invites_project_id_idx on public.crew_invites (project_id);
create index crew_invites_invited_by_idx on public.crew_invites (invited_by);
create index crew_invites_worker_id_idx on public.crew_invites (worker_id);
create index crew_invites_trade_id_idx on public.crew_invites (trade_id);
-- What matching at sign-in reads, and one live invite per number per project.
create unique index crew_invites_one_live_idx on public.crew_invites (project_id, phone_e164) where status = 'sent';
create index crew_invites_live_phone_idx on public.crew_invites (phone_e164) where status = 'sent';

-- An engagement between an organisation and a worker on a project (section 4.5), with P2's columns.
-- A pilot record's contract has no application, offer or template; the terms are copied from the
-- confirmed crew record, and the typed columns are what later jobs read.
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  project_id uuid not null references public.projects (id),
  worker_id uuid not null references public.profiles (id),
  mode public.contract_mode not null,
  origin public.contract_origin not null,
  crew_invite_id uuid references public.crew_invites (id),
  application_id uuid,
  offer_id uuid,
  trade_id uuid not null references public.trades (id),
  terms jsonb not null check (jsonb_typeof(terms) = 'object'),
  start_date date not null,
  end_date date,
  working_days smallint not null,
  hours_start time not null,
  hours_end time not null,
  pay_basis public.pay_basis not null,
  daily_rate_pesewas bigint check (daily_rate_pesewas >= 0),
  weekly_wage_pesewas bigint check (weekly_wage_pesewas >= 0),
  monthly_salary_pesewas bigint check (monthly_salary_pesewas >= 0),
  worker_fee_bps integer not null default 0 check (worker_fee_bps >= 0),
  employer_fee_bps integer not null default 0 check (employer_fee_bps >= 0),
  status public.contract_status not null,
  activated_at timestamptz,
  ended_at timestamptz,
  end_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contracts_crew_invite_id_key unique (crew_invite_id),
  -- A pilot record's contract comes from a crew record, never an offer, and is always pilot mode.
  constraint contracts_origin_check check (
    (origin = 'pilot_record') = (crew_invite_id is not null)
    and (origin <> 'pilot_record' or (application_id is null and offer_id is null and mode = 'pilot'))
  ),
  -- Pilot contracts carry no fees (section 10.1).
  constraint contracts_pilot_fees_check check (mode <> 'pilot' or (worker_fee_bps = 0 and employer_fee_bps = 0)),
  constraint contracts_working_days_check check (working_days between 1 and 127),
  constraint contracts_hours_check check (hours_start < hours_end),
  constraint contracts_active_check check (status <> 'active' or activated_at is not null)
);
create index contracts_org_status_idx on public.contracts (org_id, status);
create index contracts_worker_status_idx on public.contracts (worker_id, status);
create index contracts_project_id_idx on public.contracts (project_id);
create index contracts_trade_id_idx on public.contracts (trade_id);

-- What happened to a contract, for its timeline (section 4.5).
create table public.contract_events (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts (id),
  event text not null check (event ~ '^[a-z][a-z_]*$'),
  actor_id uuid references public.profiles (id),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now()
);
create index contract_events_contract_idx on public.contract_events (contract_id, created_at);
create index contract_events_actor_id_idx on public.contract_events (actor_id);

create trigger crew_invites_set_updated_at before update on public.crew_invites
  for each row execute function private.set_updated_at();
create trigger contracts_set_updated_at before update on public.contracts
  for each row execute function private.set_updated_at();

-- The projects of the organisations where the caller hires (owner, admin, hiring manager): they see
-- crew records and contracts, which carry pay; a site supervisor doesn't (section 8).
create or replace function private.my_hiring_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects p
  join public.org_members m on m.org_id = p.org_id
  where m.profile_id = auth.uid() and m.status = 'active' and m.role in ('owner', 'admin', 'hiring_manager');
$$;

-- A project's parties (section 3): its organisation's members, and now the workers with an active
-- contract on it.
create or replace function private.my_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.projects p where p.org_id in (select private.my_org_ids())
  union
  select c.project_id from public.contracts c where c.worker_id = auth.uid() and c.status = 'active';
$$;

-- An invite whose time has run out is expired, even before the daily job marks it.
create or replace function private.expire_crew_invite(p_invite public.crew_invites)
returns public.crew_invites
language plpgsql
set search_path = ''
as $$
declare
  v_invite public.crew_invites := p_invite;
begin
  if v_invite.status = 'sent' and v_invite.expires_at <= private.app_now() then
    update public.crew_invites set status = 'expired', ended_at = v_invite.expires_at
     where id = v_invite.id
    returning * into v_invite;
  end if;
  return v_invite;
end;
$$;

-- The platform admin adds a person to a pilot project with the agreed terms (P2 build sheet). Someone
-- who already has an account with that verified number is told by push; someone without one gets
-- the invite text from the admin until the SMS sender ID exists.
create or replace function public.invite_crew_member(
  p_id uuid,
  p_project_id uuid,
  p_phone_e164 text,
  p_name_given text,
  p_trade_id uuid,
  p_pay_basis public.pay_basis,
  p_daily_rate_pesewas bigint,
  p_weekly_wage_pesewas bigint,
  p_working_days smallint,
  p_hours_start time,
  p_hours_end time,
  p_start_date date
)
returns public.crew_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.crew_invites;
  v_project public.projects;
  v_now timestamptz := private.app_now();
  v_recipient uuid;
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  if p_id is null then
    perform private.wfp_refuse('command_id_required', 400);
  end if;

  select p.* into v_project from public.projects p where p.id = p_project_id for update;
  if not found then
    perform private.wfp_refuse('project_missing', 404);
  end if;

  select i.* into v_invite from public.crew_invites i where i.id = p_id;
  if found then
    if v_invite.project_id = p_project_id then
      return v_invite;
    end if;
    perform private.wfp_refuse('command_id_reused', 409);
  end if;

  if v_project.status <> 'active' then
    perform private.wfp_refuse('project_closed', 409);
  end if;
  if not v_project.is_pilot then
    perform private.wfp_refuse('project_not_pilot', 409);
  end if;
  if p_phone_e164 is null or p_phone_e164 !~ '^\+[1-9][0-9]{6,14}$' then
    perform private.wfp_refuse('phone_invalid', 400);
  end if;
  if p_name_given is null or btrim(p_name_given) = '' or char_length(btrim(p_name_given)) > 100 then
    perform private.wfp_refuse('name_required', 400);
  end if;
  if not exists (select from public.trades t where t.id = p_trade_id and t.active) then
    perform private.wfp_refuse('trade_unknown', 400);
  end if;
  if p_pay_basis is null or p_pay_basis not in ('daily', 'weekly')
     or (p_pay_basis = 'daily' and (coalesce(p_daily_rate_pesewas, 0) <= 0 or p_weekly_wage_pesewas is not null))
     or (p_pay_basis = 'weekly' and (coalesce(p_weekly_wage_pesewas, 0) <= 0 or p_daily_rate_pesewas is not null)) then
    perform private.wfp_refuse('pay_invalid', 400);
  end if;
  if p_start_date is null then
    perform private.wfp_refuse('start_date_required', 400);
  end if;

  -- The person already works on this project.
  if exists (
    select from public.contracts c join public.profiles pr on pr.id = c.worker_id
    where c.project_id = v_project.id and c.status = 'active' and pr.phone_e164 = p_phone_e164
  ) then
    perform private.wfp_refuse('crew_member_exists', 409);
  end if;
  -- An invite whose time ran out stops holding the number.
  update public.crew_invites i set status = 'expired', ended_at = i.expires_at
   where i.project_id = v_project.id and i.phone_e164 = p_phone_e164 and i.status = 'sent' and i.expires_at <= v_now;
  if exists (
    select from public.crew_invites i where i.project_id = v_project.id and i.phone_e164 = p_phone_e164 and i.status = 'sent'
  ) then
    perform private.wfp_refuse('crew_invite_exists', 409);
  end if;

  insert into public.crew_invites (
    id, project_id, invited_by, phone_e164, name_given, trade_id, pay_basis, daily_rate_pesewas, weekly_wage_pesewas,
    working_days, hours_start, hours_end, start_date, sent_at, expires_at
  )
  values (
    p_id, v_project.id, auth.uid(), p_phone_e164, btrim(p_name_given), p_trade_id, p_pay_basis, p_daily_rate_pesewas, p_weekly_wage_pesewas,
    p_working_days, p_hours_start, p_hours_end, p_start_date, v_now, v_now + interval '14 days'
  )
  returning * into v_invite;

  select pr.id into v_recipient from public.profiles pr where pr.phone_e164 = p_phone_e164 and pr.status = 'active';
  if v_recipient is not null then
    perform private.notify(v_recipient, 'crew.invited', 'crew.invited:' || v_invite.id || ':' || extract(epoch from v_now)::bigint,
      jsonb_build_object('crew_invite_id', v_invite.id, 'project_id', v_project.id));
  end if;
  return v_invite;
end;
$$;

-- The admin withdraws an invite nobody has answered.
create or replace function public.withdraw_crew_invite(p_id uuid)
returns public.crew_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.crew_invites;
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  select i.* into v_invite from public.crew_invites i where i.id = p_id;
  if not found then
    perform private.wfp_refuse('crew_invite_missing', 404);
  end if;
  perform 1 from public.projects p where p.id = v_invite.project_id for update;
  select i.* into v_invite from public.crew_invites i where i.id = p_id for update;
  v_invite := private.expire_crew_invite(v_invite);
  if v_invite.status = 'withdrawn' then
    return v_invite;
  end if;
  if v_invite.status <> 'sent' then
    perform private.wfp_refuse('crew_invite_not_live', 409, jsonb_build_object('status', v_invite.status));
  end if;
  update public.crew_invites set status = 'withdrawn', ended_at = private.app_now()
   where id = v_invite.id
  returning * into v_invite;
  return v_invite;
end;
$$;

-- The admin sends an unanswered invite again, which gives it a fresh 14 days. Once an hour at most.
create or replace function public.resend_crew_invite(p_id uuid)
returns public.crew_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.crew_invites;
  v_now timestamptz := private.app_now();
  v_recipient uuid;
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  select i.* into v_invite from public.crew_invites i where i.id = p_id;
  if not found then
    perform private.wfp_refuse('crew_invite_missing', 404);
  end if;
  perform 1 from public.projects p where p.id = v_invite.project_id for update;
  select i.* into v_invite from public.crew_invites i where i.id = p_id for update;
  -- An invite whose time ran out isn't sent again: the admin records a new one.
  v_invite := private.expire_crew_invite(v_invite);
  if v_invite.status <> 'sent' then
    perform private.wfp_refuse('crew_invite_not_live', 409, jsonb_build_object('status', v_invite.status));
  end if;
  if v_invite.sent_at > v_now - interval '1 hour' then
    perform private.wfp_refuse('resend_too_soon', 429, jsonb_build_object('sent_at', v_invite.sent_at));
  end if;
  update public.crew_invites set sent_at = v_now, expires_at = v_now + interval '14 days'
   where id = v_invite.id
  returning * into v_invite;

  select pr.id into v_recipient from public.profiles pr where pr.phone_e164 = v_invite.phone_e164 and pr.status = 'active';
  if v_recipient is not null then
    perform private.notify(v_recipient, 'crew.invited', 'crew.invited:' || v_invite.id || ':' || extract(epoch from v_now)::bigint,
      jsonb_build_object('crew_invite_id', v_invite.id, 'project_id', v_invite.project_id));
  end if;
  return v_invite;
end;
$$;

-- The caller's live invites, matched by their verified phone number (section 10.2: after sign-up,
-- pending invites are matched to the verified number), with what "Confirm your work" shows: the
-- client's name, the project and its area, the trade and the terms.
create or replace function public.my_crew_invites()
returns table (
  id uuid,
  project_id uuid,
  project_name text,
  place_name text,
  region text,
  client_name text,
  trade_key text,
  pay_basis public.pay_basis,
  daily_rate_pesewas bigint,
  weekly_wage_pesewas bigint,
  working_days smallint,
  hours_start time,
  hours_end time,
  start_date date,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, p.id, p.name, pl.name, pl.region,
         coalesce(o.name, owner.full_name),
         t.glyph_key, i.pay_basis, i.daily_rate_pesewas, i.weekly_wage_pesewas,
         i.working_days, i.hours_start, i.hours_end, i.start_date, i.expires_at
  from public.profiles me
  join public.crew_invites i on i.phone_e164 = me.phone_e164 and i.status = 'sent' and i.expires_at > private.app_now()
  join public.projects p on p.id = i.project_id and p.status = 'active'
  join public.organizations o on o.id = p.org_id
  join public.trades t on t.id = i.trade_id
  left join public.places pl on pl.id = p.place_id
  left join lateral (
    select pr.full_name
    from public.org_members m join public.profiles pr on pr.id = m.profile_id
    where m.org_id = o.id and m.role = 'owner' and m.status = 'active'
    order by m.created_at
    limit 1
  ) owner on true
  where me.id = auth.uid() and me.status = 'active' and me.phone_e164 is not null
  order by i.sent_at;
$$;

-- Locks one of the caller's invites for their answer: the project first, then the invite (section 3's
-- lock order). An invite for another number is missing to them.
create or replace function private.lock_my_crew_invite(p_id uuid, p_profile public.profiles)
returns public.crew_invites
language plpgsql
set search_path = ''
as $$
declare
  v_invite public.crew_invites;
begin
  select i.* into v_invite from public.crew_invites i where i.id = p_id;
  if not found or p_profile.phone_e164 is null
     or (v_invite.phone_e164 is distinct from p_profile.phone_e164 and v_invite.worker_id is distinct from p_profile.id) then
    perform private.wfp_refuse('crew_invite_missing', 404);
  end if;
  perform 1 from public.projects p where p.id = v_invite.project_id for update;
  select i.* into v_invite from public.crew_invites i where i.id = p_id for update;
  return private.expire_crew_invite(v_invite);
end;
$$;

-- A worker confirms the terms on their invite, which starts their pilot contract (P2 build sheet).
-- Confirming again returns the same contract.
create or replace function public.confirm_crew_invite(p_id uuid)
returns public.contracts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_invite public.crew_invites;
  v_project public.projects;
  v_contract public.contracts;
  v_now timestamptz := private.app_now();
begin
  select * into v_profile from private.lock_my_active_profile();
  if not v_profile.is_worker then
    perform private.wfp_refuse('worker_required', 403);
  end if;
  v_invite := private.lock_my_crew_invite(p_id, v_profile);
  if v_invite.status = 'confirmed' and v_invite.worker_id = v_profile.id then
    select c.* into v_contract from public.contracts c where c.crew_invite_id = v_invite.id;
    return v_contract;
  end if;
  if v_invite.status <> 'sent' then
    perform private.wfp_refuse('crew_invite_not_live', 409, jsonb_build_object('status', v_invite.status));
  end if;
  select p.* into v_project from public.projects p where p.id = v_invite.project_id;
  if v_project.status <> 'active' then
    perform private.wfp_refuse('project_closed', 409);
  end if;

  update public.crew_invites
     set status = 'confirmed', worker_id = v_profile.id, ended_at = v_now
   where id = v_invite.id
  returning * into v_invite;

  insert into public.contracts (
    org_id, project_id, worker_id, mode, origin, crew_invite_id, trade_id, terms,
    start_date, working_days, hours_start, hours_end, pay_basis, daily_rate_pesewas, weekly_wage_pesewas,
    status, activated_at
  )
  values (
    v_project.org_id, v_project.id, v_profile.id, 'pilot', 'pilot_record', v_invite.id, v_invite.trade_id,
    jsonb_build_object(
      'trade_id', v_invite.trade_id,
      'pay_basis', v_invite.pay_basis,
      'daily_rate_pesewas', v_invite.daily_rate_pesewas,
      'weekly_wage_pesewas', v_invite.weekly_wage_pesewas,
      'working_days', v_invite.working_days,
      'hours_start', v_invite.hours_start,
      'hours_end', v_invite.hours_end,
      'start_date', v_invite.start_date
    ),
    v_invite.start_date, v_invite.working_days, v_invite.hours_start, v_invite.hours_end,
    v_invite.pay_basis, v_invite.daily_rate_pesewas, v_invite.weekly_wage_pesewas,
    'active', v_now
  )
  returning * into v_contract;

  insert into public.contract_events (contract_id, event, actor_id, payload)
  values (v_contract.id, 'activated', v_profile.id, jsonb_build_object('origin', 'pilot_record'));

  -- The client hears that someone joined (section 11, added by P2).
  perform private.notify(m.profile_id, 'crew.joined', 'crew.joined:' || v_contract.id || ':' || m.profile_id,
    jsonb_build_object('contract_id', v_contract.id, 'project_id', v_project.id))
  from public.org_members m
  where m.org_id = v_project.org_id and m.status = 'active' and m.role in ('owner', 'admin', 'hiring_manager');

  return v_contract;
end;
$$;

-- A worker says something about their invite isn't right. The admin hears through an ops issue,
-- which names the invite, never the reason (the panel shows it).
create or replace function public.decline_crew_invite(p_id uuid, p_reason text)
returns public.crew_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_invite public.crew_invites;
begin
  select * into v_profile from private.lock_my_active_profile();
  if p_reason is null or btrim(p_reason) = '' or char_length(btrim(p_reason)) > 500 then
    perform private.wfp_refuse('reason_required', 400);
  end if;
  v_invite := private.lock_my_crew_invite(p_id, v_profile);
  if v_invite.status = 'declined' and v_invite.worker_id = v_profile.id then
    return v_invite;
  end if;
  if v_invite.status <> 'sent' then
    perform private.wfp_refuse('crew_invite_not_live', 409, jsonb_build_object('status', v_invite.status));
  end if;
  update public.crew_invites
     set status = 'declined', worker_id = v_profile.id, decline_reason = btrim(p_reason), ended_at = private.app_now()
   where id = v_invite.id
  returning * into v_invite;
  perform private.file_ops_issue('crew_invite', v_invite.id::text, 'crew_invite_declined');
  return v_invite;
end;
$$;

-- The pilot mark can't change once the project has a crew record or a contract (section 10.1 holds
-- it while offers are open; P2 build sheet).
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
  if v_project.is_pilot = p_is_pilot then
    return v_project;
  end if;
  if exists (select from public.crew_invites i where i.project_id = v_project.id)
     or exists (select from public.contracts c where c.project_id = v_project.id) then
    perform private.wfp_refuse('pilot_mark_locked', 409);
  end if;
  update public.projects set is_pilot = p_is_pilot where id = v_project.id returning * into v_project;
  return v_project;
end;
$$;

-- Account deletion also clears the person's name and number from crew records (section 5.10,
-- Account: nothing personal stays). Contracts keep pointing at the anonymised profile. This builds on
-- the notifications migration's version, which also removes push tokens and unread notices.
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
         status = case when i.status = 'sent' then 'withdrawn'::public.crew_invite_status else i.status end,
         ended_at = coalesce(i.ended_at, private.app_now())
   where i.worker_id = p_profile_id or (v_phone is not null and i.phone_e164 = v_phone);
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
  delete from public.push_tokens where profile_id = p_profile_id;
  delete from public.notifications where recipient_id = p_profile_id and read_at is null;
end;
$$;

-- The daily clean-up (section 6) also expires invites whose time ran out, and 30 days after an invite
-- ends, clears the name and number of someone who never joined (Decision 4).
create or replace function private.housekeeping_purge()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := clock_timestamp();
  v_now timestamptz := private.app_now();
  v_rate_limits integer;
  v_read integer;
  v_unread integer;
  v_job_runs integer;
  v_invites_expired integer;
  v_invites_cleared integer;
begin
  delete from public.rate_limits where window_start < v_now - interval '1 day';
  get diagnostics v_rate_limits = row_count;
  delete from public.notifications where read_at is not null and created_at < v_now - interval '90 days';
  get diagnostics v_read = row_count;
  delete from public.notifications where read_at is null and created_at < v_now - interval '180 days';
  get diagnostics v_unread = row_count;
  delete from public.job_runs where finished_at < v_now - interval '90 days';
  get diagnostics v_job_runs = row_count;
  update public.crew_invites set status = 'expired', ended_at = expires_at where status = 'sent' and expires_at <= v_now;
  get diagnostics v_invites_expired = row_count;
  update public.crew_invites
     set phone_e164 = null, name_given = null
   where worker_id is null and ended_at < v_now - interval '30 days' and (phone_e164 is not null or name_given is not null);
  get diagnostics v_invites_cleared = row_count;
  -- Section 6, Success means the work ran: the job records what it removed.
  insert into public.job_runs (job, started_at, ok, counts)
  values ('housekeeping_purge', v_started, true, jsonb_build_object(
    'rate_limits', v_rate_limits,
    'notifications_read', v_read,
    'notifications_unread', v_unread,
    'job_runs', v_job_runs,
    'crew_invites_expired', v_invites_expired,
    'crew_invites_cleared', v_invites_cleared
  ));
end;
$$;

alter table public.crew_invites enable row level security;
alter table public.contracts enable row level security;
alter table public.contract_events enable row level security;

grant execute on function private.my_hiring_project_ids() to authenticated;

-- Crew records: the client's hiring roles and the admin read them; the person reads their own once
-- they've answered (before that, through my_crew_invites). Every write is a command.
grant select on public.crew_invites to authenticated;
create policy crew_invites_select on public.crew_invites for select to authenticated
  using (
    project_id in (select private.my_hiring_project_ids())
    or worker_id = (select auth.uid())
    or (select private.auth_is_admin())
  );

-- Contracts and their events: the worker, the organisation's hiring roles and the admin (section 8;
-- a site supervisor reads the work parts through contract_card() later).
grant select on public.contracts to authenticated;
create policy contracts_select on public.contracts for select to authenticated
  using (
    worker_id = (select auth.uid())
    or project_id in (select private.my_hiring_project_ids())
    or (select private.auth_is_admin())
  );
grant select on public.contract_events to authenticated;
create policy contract_events_select on public.contract_events for select to authenticated
  using (contract_id in (select c.id from public.contracts c));

grant execute on function public.invite_crew_member(uuid, uuid, text, text, uuid, public.pay_basis, bigint, bigint, smallint, time, time, date) to authenticated;
grant execute on function public.withdraw_crew_invite(uuid) to authenticated;
grant execute on function public.resend_crew_invite(uuid) to authenticated;
grant execute on function public.my_crew_invites() to authenticated;
grant execute on function public.confirm_crew_invite(uuid) to authenticated;
grant execute on function public.decline_crew_invite(uuid, text) to authenticated;
