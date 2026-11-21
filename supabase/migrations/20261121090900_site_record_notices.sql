-- The site record's last two notices (P3 build sheet, step 9; PLAN.md sections 5.10 and 11; SR-61,
-- ENG-21). The others go out from the commands that make them (steps 2, 3 and 8).

-- 1. confirm_crew_invite, from its latest body (20261120090000_review_fixes.sql), now also asks the
-- client to name a site lead when the project's first contract becomes active with no site lead and
-- no pin (section 5.10; SR-61): the client's owners and admins, once per project.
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
  v_recipient uuid;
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

  -- The project's first active contract, with no site lead and no pin (SR-61).
  if v_project.site_lead_contract_id is null and v_project.site_pin_status = 'none'
     and not exists (select from public.contracts c where c.project_id = v_project.id and c.status = 'active' and c.id <> v_contract.id) then
    for v_recipient in select r from private.project_client_org(v_project.id) r loop
      perform private.notify(v_recipient, 'project.site_lead_needed', 'project.site_lead_needed:' || v_project.id || ':' || v_recipient,
        jsonb_build_object('project_id', v_project.id));
    end loop;
  end if;

  return v_contract;
end;
$$;

-- 2. The admin's email when captures wait for review (section 11; ENG-21): at most one in each
-- 15-minute window per admin, with how many items opened in it, a link to the panel and never a name
-- or a place. Each further item in the window adds to the count while the email waits to send.
create function private.review_item_opened()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := private.app_now();
  v_window text := to_char(date_trunc('hour', v_now) + floor(extract(minute from v_now) / 15) * interval '15 minutes', 'YYYY-MM-DD"T"HH24:MI');
  v_admin record;
begin
  for v_admin in
    select a.profile_id, p.email from public.admin_users a join public.profiles p on p.id = a.profile_id
    where p.status = 'active' and p.email is not null
  loop
    insert into public.notifications (recipient_id, type, payload, deliver_after, push_status, sms_status, email_status, dedupe_key)
    values (v_admin.profile_id, 'admin.review_waiting', jsonb_build_object('count', 1), v_now, 'none', 'none', 'pending',
            'admin.review_waiting:' || v_admin.profile_id || ':' || v_window)
    on conflict (dedupe_key) do update
      set payload = jsonb_build_object('count', coalesce((public.notifications.payload ->> 'count')::integer, 0) + 1)
      where public.notifications.email_status = 'pending';
  end loop;
  return null;
end;
$$;

create trigger review_items_notify_admins after insert on public.review_items
  for each row execute function private.review_item_opened();
