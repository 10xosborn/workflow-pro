-- The P2 /review's fixes (owner's answers of 20 Nov 2026 in docs/DECISIONS.md). Each function
-- redefined here starts from its latest body, copied by the script that wrote this file.
--  1. Account deletion refuses while a contract is live, as section 5.10 says; the admin gets
--     end_contract, so a pilot contract can always end.
--  2. Deleting an account clears crew records by number only when nobody answered them, and clears
--     the person's note.
--  3. Clients read their crew through project_crew(): names, trades, pay and statuses, never phone
--     numbers or notes (OPEN-2). Crew records themselves are the admin's to read.
--  4. Places are searched by search_places(), ranked before the limit, so a short exact name such
--     as Ho or Wa is always found.
--  5. One active contract per person per project; at most 20 new projects a day per person; a
--     crew name with a control character is refused in words.

-- A declined record may lose its note when its author deletes their account; a note still only
-- sits on a declined record, and decline_crew_invite still requires one.
alter table public.crew_invites drop constraint crew_invites_declined_check;
alter table public.crew_invites add constraint crew_invites_declined_check check (decline_reason is null or status = 'declined');

create unique index contracts_one_active_per_worker_idx on public.contracts (project_id, worker_id) where status = 'active';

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
  -- Section 5.10: no deletion while the person has a contract awaiting signatures or active, or is
  -- the only active owner of an organisation that has one. The admin ends a pilot contract
  -- (end_contract), which is always a way out.
  if exists (select from public.contracts c where c.worker_id = p_profile_id and c.status in ('awaiting_signatures', 'active')) then
    perform private.wfp_refuse('contract_live', 409);
  end if;
  if exists (
    select from public.org_members m
    join public.contracts c on c.org_id = m.org_id and c.status in ('awaiting_signatures', 'active')
    where m.profile_id = p_profile_id and m.role = 'owner' and m.status = 'active'
      and not exists (
        select from public.org_members o
        where o.org_id = m.org_id and o.role = 'owner' and o.status = 'active' and o.profile_id <> p_profile_id
      )
  ) then
    perform private.wfp_refuse('owner_contract_live', 409);
  end if;
  perform private.anonymise_profile(p_profile_id);
end;
$$;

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
  if p_name_given is null or btrim(p_name_given) = '' or char_length(btrim(p_name_given)) > 100 or p_name_given ~ '[[:cntrl:]]' then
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
  -- Someone already working on this project (recorded again under a new number, say) can't hold
  -- a second active contract there; contracts_one_active_per_worker_idx backs this.
  if exists (select from public.contracts c where c.project_id = v_project.id and c.worker_id = v_profile.id and c.status = 'active') then
    perform private.wfp_refuse('crew_member_exists', 409);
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

drop function public.decline_crew_invite(uuid, text);
create function public.decline_crew_invite(p_id uuid, p_reason text)
returns void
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
    return;
  end if;
  if v_invite.status <> 'sent' then
    perform private.wfp_refuse('crew_invite_not_live', 409, jsonb_build_object('status', v_invite.status));
  end if;
  update public.crew_invites
     set status = 'declined', worker_id = v_profile.id, decline_reason = btrim(p_reason), ended_at = private.app_now()
   where id = v_invite.id
  returning * into v_invite;
  perform private.file_ops_issue('crew_invite', v_invite.id::text, 'crew_invite_declined');
  return;
end;
$$;

grant execute on function public.decline_crew_invite(uuid, text) to authenticated;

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
  -- 20 a day is far above any real client's need, and keeps junk off the admin's list.
  if not public.take_rate_limit('create_project', encode(extensions.digest(v_profile.id::text, 'sha256'), 'hex'), 20, 86400) then
    perform private.wfp_refuse('project_limit_reached', 429);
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

-- The admin ends a pilot contract: the work is finished (completed) or it ended early (terminated),
-- with a reason for the record. The worker hears about it. Ending it again returns it as it is.
create function public.end_contract(p_id uuid, p_outcome public.contract_status, p_reason text)
returns public.contracts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contract public.contracts;
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  if p_outcome is null or p_outcome not in ('completed', 'terminated') then
    perform private.wfp_refuse('contract_outcome_invalid', 400);
  end if;
  if p_reason is null or btrim(p_reason) = '' or char_length(btrim(p_reason)) > 500 then
    perform private.wfp_refuse('reason_required', 400);
  end if;
  select c.* into v_contract from public.contracts c where c.id = p_id;
  if not found then
    perform private.wfp_refuse('contract_missing', 404);
  end if;
  -- Section 3's lock order: the project, then the contract.
  perform 1 from public.projects p where p.id = v_contract.project_id for update;
  select c.* into v_contract from public.contracts c where c.id = p_id for update;
  if v_contract.status in ('completed', 'terminated') then
    return v_contract;
  end if;
  if v_contract.status <> 'active' then
    perform private.wfp_refuse('contract_not_live', 409, jsonb_build_object('status', v_contract.status));
  end if;
  update public.contracts
     set status = p_outcome, ended_at = private.app_now(), end_reason = btrim(p_reason)
   where id = v_contract.id
  returning * into v_contract;
  insert into public.contract_events (contract_id, event, actor_id, payload)
  values (v_contract.id, 'ended', auth.uid(), jsonb_build_object('outcome', p_outcome));
  perform private.notify(v_contract.worker_id, 'contract.ended', 'contract.ended:' || v_contract.id,
    jsonb_build_object('contract_id', v_contract.id, 'project_id', v_contract.project_id));
  return v_contract;
end;
$$;

-- The client's crew list (the project screen): what it shows and nothing more. A record counts as
-- superseded once the same number was recorded again on the project, so someone re-recorded after
-- saying something wasn't right counts once. contract_status says whether their work goes on.
create function public.project_crew(p_project_id uuid)
returns table (
  id uuid,
  name_given text,
  status public.crew_invite_status,
  trade_key text,
  pay_basis public.pay_basis,
  daily_rate_pesewas bigint,
  weekly_wage_pesewas bigint,
  expires_at timestamptz,
  created_at timestamptz,
  superseded boolean,
  contract_status public.contract_status
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.name_given, i.status, t.glyph_key, i.pay_basis, i.daily_rate_pesewas, i.weekly_wage_pesewas,
         i.expires_at, i.created_at,
         exists (
           select from public.crew_invites later
           where later.project_id = i.project_id and later.phone_e164 = i.phone_e164 and later.created_at > i.created_at
         ),
         c.status
  from public.crew_invites i
  join public.trades t on t.id = i.trade_id
  left join public.contracts c on c.crew_invite_id = i.id
  where i.project_id = p_project_id
    and i.project_id in (select private.my_hiring_project_ids())
  order by i.created_at;
$$;

-- Towns and areas whose name holds the search, best first: the exact name, then names that start
-- with it, then the closest, before the limit (2 letters at least). Wildcards in the search are
-- taken literally.
create function public.search_places(p_query text)
returns table (id uuid, name text, region text, district text)
language sql
stable
set search_path = ''
as $$
  with q as (
    select btrim(coalesce(p_query, '')) as text,
           replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') as literal
  )
  select pl.id, pl.name, pl.region, pl.district
  from public.places pl, q
  where char_length(q.text) >= 2
    and pl.name ilike '%' || q.literal || '%'
  order by lower(pl.name) = lower(q.text) desc,
           pl.name ilike q.literal || '%' desc,
           extensions.similarity(pl.name, q.text) desc,
           pl.name
  limit 8;
$$;

-- Crew records are the admin's to read; clients read project_crew(), and workers read their own
-- terms through my_crew_invites() and my_work().
drop policy crew_invites_select on public.crew_invites;
create policy crew_invites_select on public.crew_invites for select to authenticated
  using ((select private.auth_is_admin()));

grant execute on function public.end_contract(uuid, public.contract_status, text) to authenticated;
grant execute on function public.project_crew(uuid) to authenticated;
grant execute on function public.search_places(text) to authenticated;
