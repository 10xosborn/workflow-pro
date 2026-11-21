-- Who reads the site record, and the commands for the site lead, the site pin and consent (P3 build
-- sheet, step 2; PLAN.md sections 3, 4.1, 4.3, 5.10, 8 and 11; SR-1, SR-14, SR-17, SR-26, SR-39;
-- ENG-1 to ENG-4 and ENG-6). Commands follow section 3: verb first; the subject's id, the state the
-- screen showed and the command's id first; the subject's row back; a lost race answers 409.

-- 1. Helpers.

-- The projects of the organisations the caller is an active member of, in any role. Evidence on
-- them is the organisation's to read (SUPER_PROMPT 7.6). private.my_project_ids() also returns the
-- projects where the caller only works under a contract, which on check-ins and photos would let one
-- crew member read another's (the build sheet's differences), so evidence policies use this one.
create function private.my_org_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.projects p
  where p.org_id in (select m.org_id from public.org_members m where m.profile_id = auth.uid() and m.status = 'active');
$$;

-- The caller's own contracts, whatever their status: their own evidence stays theirs to read.
create function private.my_contract_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.contracts c where c.worker_id = auth.uid();
$$;

-- The projects where the caller holds an active contract: they see its spots' reference photos (SR-14).
create function private.my_active_contract_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.project_id from public.contracts c where c.worker_id = auth.uid() and c.status = 'active';
$$;

-- Whether the caller is an owner or admin of the organisation ("org approver", section 5).
create function private.is_org_approver(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select from public.org_members m
    where m.org_id = p_org_id and m.profile_id = auth.uid() and m.status = 'active' and m.role in ('owner', 'admin')
  );
$$;

-- Whether a move is allowed on a machine from a state (section 3): the commands read the
-- `*_transitions` tables, which packages/shared mirrors for the screens.
create function private.allows(p_machine text, p_from text, p_command text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_allowed boolean;
begin
  if p_machine not in ('site_pin', 'photo_spot', 'spot_reference', 'review_item', 'capture_review') then
    raise exception 'unknown machine %', p_machine;
  end if;
  execute format('select exists (select from public.%I where from_state::text = $1 and command = $2)', p_machine || '_transitions')
    into v_allowed using p_from, p_command;
  return v_allowed;
end;
$$;

-- A command that creates no row keyed by the client's id records its id here, so a second tap after
-- a lost response gets the first answer, and the same id with another caller or payload is refused
-- (section 3; ENG-6). The hash covers the command's own arguments.
create function private.command_replay(p_command_id uuid, p_function text, p_payload jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_log private.command_log;
begin
  if p_command_id is null then
    perform private.wfp_refuse('command_id_required', 400);
  end if;
  select l.* into v_log from private.command_log l where l.command_id = p_command_id;
  if not found then
    return null;
  end if;
  if v_log.actor_id is distinct from auth.uid() or v_log.function_name <> p_function
     or v_log.payload_hash <> encode(extensions.digest(p_payload::text, 'sha256'), 'hex') then
    perform private.wfp_refuse('command_id_reused', 409);
  end if;
  return v_log.result;
end;
$$;

create function private.command_record(p_command_id uuid, p_function text, p_payload jsonb, p_result jsonb)
returns void
language sql
set search_path = ''
as $$
  insert into private.command_log (command_id, actor_id, function_name, payload_hash, result)
  values (p_command_id, auth.uid(), p_function, encode(extensions.digest(p_payload::text, 'sha256'), 'hex'), p_result);
$$;

-- One audit row (section 4.8; SR-20): ids, the actor, the action, the changed columns' names and the
-- reason, never personal values. A call with no signed-in user is the system's.
create function private.audit(p_action text, p_entity text, p_entity_id text, p_changed text[], p_reason text)
returns void
language sql
set search_path = ''
as $$
  insert into public.audit_log (actor_id, actor_kind, action, entity, entity_id, changed_columns, reason)
  values (
    auth.uid(),
    case when auth.uid() is null then 'system' when private.auth_is_admin() then 'admin' else 'user' end::public.audit_actor_kind,
    p_action, p_entity, p_entity_id, coalesce(p_changed, '{}'), p_reason
  );
$$;

-- A point from the phone's latitude and longitude, or a refusal when either is missing or out of range.
create function private.point_of(p_lat double precision, p_lng double precision)
returns extensions.geography
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    perform private.wfp_refuse('point_invalid', 400);
  end if;
  return extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;
end;
$$;

-- A reason as the commands accept it: trimmed, 1 to 500 characters, no control characters.
create function private.reason_of(p_reason text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_reason is null or btrim(p_reason) = '' or char_length(btrim(p_reason)) > 500 or btrim(p_reason) ~ '[[:cntrl:]]' then
    perform private.wfp_refuse('reason_required', 400);
  end if;
  return btrim(p_reason);
end;
$$;

-- The project for a command run by its organisation's owner or admin, locked; a refusal otherwise.
-- A project the caller can't see is missing; one they see without being an approver says so.
create function private.lock_project_for_approver(p_id uuid)
returns public.projects
language plpgsql
set search_path = ''
as $$
declare
  v_project public.projects;
begin
  select p.* into v_project from public.projects p where p.id = p_id for update;
  if not found or not exists (
    select from public.org_members m where m.org_id = v_project.org_id and m.profile_id = auth.uid() and m.status = 'active'
  ) then
    perform private.wfp_refuse('project_missing', 404);
  end if;
  if not private.is_org_approver(v_project.org_id) then
    perform private.wfp_refuse('org_approver_required', 403);
  end if;
  if v_project.status <> 'active' then
    perform private.wfp_refuse('project_closed', 409);
  end if;
  return v_project;
end;
$$;

-- The project for a command run by its site lead during their own open check-in (sections 5.10 and
-- 9.3; SR-26, SR-74), locked; a refusal otherwise.
create function private.lock_project_for_site_lead(p_id uuid)
returns public.projects
language plpgsql
set search_path = ''
as $$
declare
  v_project public.projects;
  v_contract public.contracts;
begin
  select p.* into v_project from public.projects p where p.id = p_id for update;
  if not found then
    perform private.wfp_refuse('project_missing', 404);
  end if;
  select c.* into v_contract from public.contracts c where c.id = v_project.site_lead_contract_id;
  if not found or v_contract.worker_id is distinct from auth.uid() or v_contract.status <> 'active' then
    perform private.wfp_refuse('site_lead_required', 403);
  end if;
  if v_project.status <> 'active' then
    perform private.wfp_refuse('project_closed', 409);
  end if;
  if not exists (select from public.check_ins i where i.contract_id = v_contract.id and i.out_kind is null) then
    perform private.wfp_refuse('check_in_required', 409);
  end if;
  return v_project;
end;
$$;

-- The people a project's site-record notices go to (section 11): its organisation's owners and
-- admins ("client org"), and the workers with an active contract on it.
create function private.project_client_org(p_project_id uuid)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select m.profile_id from public.org_members m join public.projects p on p.org_id = m.org_id
  where p.id = p_project_id and m.status = 'active' and m.role in ('owner', 'admin');
$$;

create function private.project_workers(p_project_id uuid)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select distinct c.worker_id from public.contracts c where c.project_id = p_project_id and c.status = 'active';
$$;

-- 2. Who reads what (section 8; ENG-1 to ENG-3). Reads only: every change goes through a command.
-- Check-ins and photos: the worker on their own contract, the project's organisation and the admin;
-- spot reference photos also every worker with an active contract on the project (SR-14). Capture
-- flags: the organisation and the admin, never the worker (ENG-2). Spots, their references and the
-- pin's history: the project's parties. Review items: the admin; the parties read a capture's
-- status and note through review_status() (SR-52). The admin's reads need aal2 (SR-1), which
-- private.auth_is_admin() checks.
grant select on public.check_ins to authenticated;
create policy check_ins_select on public.check_ins for select to authenticated
  using (
    worker_id = (select auth.uid())
    or project_id in (select private.my_org_project_ids())
    or (select private.auth_is_admin())
  );

grant select on public.photos to authenticated;
create policy photos_select on public.photos for select to authenticated
  using (
    contract_id in (select private.my_contract_ids())
    or project_id in (select private.my_org_project_ids())
    or (is_reference and project_id in (select private.my_active_contract_project_ids()))
    or (select private.auth_is_admin())
  );

grant select on public.capture_flags to authenticated;
create policy capture_flags_select on public.capture_flags for select to authenticated
  using (
    (select private.auth_is_admin())
    or (subject = 'check_in' and subject_id in (
      select i.id from public.check_ins i where i.project_id in (select private.my_org_project_ids())))
    or (subject = 'photo' and subject_id in (
      select f.id from public.photos f where f.project_id in (select private.my_org_project_ids())))
  );

grant select on public.photo_spots to authenticated;
create policy photo_spots_select on public.photo_spots for select to authenticated
  using (project_id in (select private.my_project_ids()) or (select private.auth_is_admin()));

grant select on public.photo_spot_references to authenticated;
create policy photo_spot_references_select on public.photo_spot_references for select to authenticated
  using (spot_id in (select s.id from public.photo_spots s));

grant select on public.site_pin_changes to authenticated;
create policy site_pin_changes_select on public.site_pin_changes for select to authenticated
  using (project_id in (select private.my_project_ids()) or (select private.auth_is_admin()));

grant select on public.review_items to authenticated;
create policy review_items_select on public.review_items for select to authenticated
  using ((select private.auth_is_admin()));

-- A capture's review status and the decision's note, for a party who can see the capture (SR-52).
create function public.review_status(p_subject public.capture_subject, p_id uuid)
returns table (status public.review_item_status, decision_note text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.status, r.decision_note
  from public.review_items r
  where (p_subject = 'check_in' and r.subject = 'check_in' and r.check_in_id = p_id and exists (
           select from public.check_ins i where i.id = p_id and (
             i.worker_id = auth.uid() or i.project_id in (select private.my_org_project_ids()) or private.auth_is_admin())))
     or (p_subject = 'photo' and r.subject = 'photo' and r.photo_id = p_id and exists (
           select from public.photos f where f.id = p_id and (
             f.contract_id in (select private.my_contract_ids()) or f.project_id in (select private.my_org_project_ids())
             or private.auth_is_admin())));
$$;

-- The server's clock, for the phone's clock anchor (section 9.2; CEO-17).
create function public.server_time()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select private.app_now();
$$;

-- 3. The site lead (section 4.3; SR-17): the organisation's owner or admin names one of the
-- project's active contracts, or clears it; audited. `p_expected_lead` is the lead the screen
-- showed, so a change made meanwhile answers 409.
create function public.set_site_lead(p_id uuid, p_expected_lead uuid, p_command_id uuid, p_contract_id uuid)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('project', p_id, 'expected', p_expected_lead, 'contract', p_contract_id);
  v_replay jsonb;
  v_project public.projects;
  v_contract public.contracts;
  v_old uuid;
begin
  v_replay := private.command_replay(p_command_id, 'set_site_lead', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.projects, v_replay);
  end if;
  v_project := private.lock_project_for_approver(p_id);
  if v_project.site_lead_contract_id is distinct from p_expected_lead then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('site_lead_contract_id', v_project.site_lead_contract_id));
  end if;
  if p_contract_id is not null then
    select c.* into v_contract from public.contracts c where c.id = p_contract_id;
    if not found or v_contract.project_id <> v_project.id then
      perform private.wfp_refuse('contract_missing', 404);
    end if;
    if v_contract.status <> 'active' then
      perform private.wfp_refuse('contract_not_live', 409, jsonb_build_object('status', v_contract.status));
    end if;
  end if;
  v_old := v_project.site_lead_contract_id;
  if v_old is distinct from p_contract_id then
    update public.projects set site_lead_contract_id = p_contract_id where id = v_project.id returning * into v_project;
    perform private.audit(case when p_contract_id is null then 'site_lead_cleared' else 'site_lead_set' end,
      'projects', v_project.id::text, '{site_lead_contract_id}', null);
    if v_old is not null then
      perform private.notify((select c.worker_id from public.contracts c where c.id = v_old), 'site_lead.removed',
        'site_lead.removed:' || v_project.id || ':' || v_old || ':' || extract(epoch from private.app_now())::bigint,
        jsonb_build_object('project_id', v_project.id));
    end if;
    if p_contract_id is not null then
      perform private.notify(v_contract.worker_id, 'site_lead.assigned',
        'site_lead.assigned:' || v_project.id || ':' || p_contract_id || ':' || extract(epoch from private.app_now())::bigint,
        jsonb_build_object('project_id', v_project.id, 'contract_id', p_contract_id));
    end if;
  end if;
  perform private.command_record(p_command_id, 'set_site_lead', v_payload, to_jsonb(v_project));
  return v_project;
end;
$$;

-- end_contract, from its latest body (20261120090000_review_fixes.sql), now also clears the site lead
-- when it ends the site lead's contract, as section 4.3 says ("cleared when that contract ends").
create or replace function public.end_contract(p_id uuid, p_outcome public.contract_status, p_reason text)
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
  if exists (select from public.projects p where p.id = v_contract.project_id and p.site_lead_contract_id = v_contract.id) then
    update public.projects set site_lead_contract_id = null where id = v_contract.project_id;
    perform private.audit('site_lead_cleared', 'projects', v_contract.project_id::text, '{site_lead_contract_id}', 'The contract ended.');
  end if;
  return v_contract;
end;
$$;

-- set_project_pilot, from its latest body (20261119110000_crew.sql): marking a project for the pilot
-- now also gives it the pilot geofence from `settings`, and taking the mark off restores the default
-- (section 4.3: "pilot projects 50").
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
  update public.projects
     set is_pilot = p_is_pilot,
         geofence_m = (private.setting(case when p_is_pilot then 'geofence_m_pilot' else 'geofence_m_default' end))::integer
   where id = v_project.id
  returning * into v_project;
  return v_project;
end;
$$;

-- 4. The site pin (section 5.10; R3-46; SR-26). The site lead proposes it on site during their own
-- open check-in, from the fixes the app kept (at least 3 at 10 m or better, averaged by accuracy,
-- with their median accuracy); the server checks the count and the accuracy again. Each change
-- raises `pin_version` when the point changes and writes `site_pin_changes`. `p_expected_version`
-- is the version the screen showed.

-- A capture that couldn't reach 10 m is recorded, so the client may then place the pin by hand.
create function public.record_failed_pin_capture(p_id uuid, p_command_id uuid, p_accuracy_m numeric, p_fix_count smallint)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('project', p_id, 'accuracy', p_accuracy_m, 'fixes', p_fix_count);
  v_replay jsonb;
  v_project public.projects;
begin
  v_replay := private.command_replay(p_command_id, 'record_failed_pin_capture', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.projects, v_replay);
  end if;
  v_project := private.lock_project_for_site_lead(p_id);
  if v_project.site_pin_status <> 'none' then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('site_pin_status', v_project.site_pin_status));
  end if;
  insert into public.site_pin_changes (project_id, pin_version, accuracy_m, fix_count, method, proposed_by)
  values (v_project.id, v_project.pin_version, p_accuracy_m, greatest(coalesce(p_fix_count, 0), 0), 'gps', auth.uid());
  perform private.command_record(p_command_id, 'record_failed_pin_capture', v_payload, to_jsonb(v_project));
  return v_project;
end;
$$;

create function public.propose_site_pin(
  p_id uuid,
  p_expected_version integer,
  p_command_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m numeric,
  p_fix_count smallint
)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('project', p_id, 'expected', p_expected_version, 'lat', p_lat, 'lng', p_lng,
    'accuracy', p_accuracy_m, 'fixes', p_fix_count);
  v_replay jsonb;
  v_project public.projects;
  v_point extensions.geography;
  v_recipient uuid;
begin
  v_replay := private.command_replay(p_command_id, 'propose_site_pin', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.projects, v_replay);
  end if;
  v_project := private.lock_project_for_site_lead(p_id);
  if v_project.pin_version is distinct from p_expected_version then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('pin_version', v_project.pin_version, 'site_pin_status', v_project.site_pin_status));
  end if;
  if not private.allows('site_pin', v_project.site_pin_status::text, 'propose_site_pin') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('site_pin_status', v_project.site_pin_status));
  end if;
  if p_fix_count is null or p_fix_count < 3 or p_accuracy_m is null or p_accuracy_m < 0 or p_accuracy_m > 10 then
    perform private.wfp_refuse('pin_capture_weak', 400);
  end if;
  v_point := private.point_of(p_lat, p_lng);
  update public.projects
     set site_point = v_point, site_pin_accuracy_m = round(p_accuracy_m, 1), site_pin_status = 'proposed', pin_version = pin_version + 1
   where id = v_project.id
  returning * into v_project;
  insert into public.site_pin_changes (project_id, pin_version, new_point, accuracy_m, fix_count, method, proposed_by)
  values (v_project.id, v_project.pin_version, v_point, round(p_accuracy_m, 1), p_fix_count, 'gps', auth.uid());
  for v_recipient in
    select r from private.project_client_org(v_project.id) r
    union select r from private.project_workers(v_project.id) r
    except select auth.uid()
  loop
    perform private.notify(v_recipient, 'site_pin.proposed', 'site_pin.proposed:' || v_project.id || ':' || v_project.pin_version || ':' || v_recipient,
      jsonb_build_object('project_id', v_project.id));
  end loop;
  perform private.command_record(p_command_id, 'propose_site_pin', v_payload, to_jsonb(v_project));
  return v_project;
end;
$$;

create function public.confirm_site_pin(p_id uuid, p_expected_version integer, p_command_id uuid)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('project', p_id, 'expected', p_expected_version);
  v_replay jsonb;
  v_project public.projects;
  v_lead uuid;
begin
  v_replay := private.command_replay(p_command_id, 'confirm_site_pin', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.projects, v_replay);
  end if;
  v_project := private.lock_project_for_approver(p_id);
  if v_project.pin_version is distinct from p_expected_version then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('pin_version', v_project.pin_version, 'site_pin_status', v_project.site_pin_status));
  end if;
  if not private.allows('site_pin', v_project.site_pin_status::text, 'confirm_site_pin') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('site_pin_status', v_project.site_pin_status));
  end if;
  update public.projects set site_pin_status = 'confirmed' where id = v_project.id returning * into v_project;
  insert into public.site_pin_changes (project_id, pin_version, new_point, accuracy_m, method, confirmed_by)
  values (v_project.id, v_project.pin_version, v_project.site_point, v_project.site_pin_accuracy_m, 'gps', auth.uid());
  select c.worker_id into v_lead from public.contracts c where c.id = v_project.site_lead_contract_id;
  if v_lead is not null then
    perform private.notify(v_lead, 'site_pin.confirmed', 'site_pin.confirmed:' || v_project.id || ':' || v_project.pin_version,
      jsonb_build_object('project_id', v_project.id));
  end if;
  perform private.command_record(p_command_id, 'confirm_site_pin', v_payload, to_jsonb(v_project));
  return v_project;
end;
$$;

create function public.reject_site_pin(p_id uuid, p_expected_version integer, p_command_id uuid, p_reason text)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('project', p_id, 'expected', p_expected_version, 'reason', p_reason);
  v_replay jsonb;
  v_project public.projects;
  v_old extensions.geography;
  v_reason text;
  v_lead uuid;
begin
  v_replay := private.command_replay(p_command_id, 'reject_site_pin', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.projects, v_replay);
  end if;
  v_project := private.lock_project_for_approver(p_id);
  if v_project.pin_version is distinct from p_expected_version then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('pin_version', v_project.pin_version, 'site_pin_status', v_project.site_pin_status));
  end if;
  if not private.allows('site_pin', v_project.site_pin_status::text, 'reject_site_pin') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('site_pin_status', v_project.site_pin_status));
  end if;
  v_reason := private.reason_of(p_reason);
  v_old := v_project.site_point;
  update public.projects set site_point = null, site_pin_accuracy_m = null, site_pin_status = 'none'
   where id = v_project.id returning * into v_project;
  insert into public.site_pin_changes (project_id, pin_version, old_point, method, rejected_by, reason)
  values (v_project.id, v_project.pin_version, v_old, 'gps', auth.uid(), v_reason);
  select c.worker_id into v_lead from public.contracts c where c.id = v_project.site_lead_contract_id;
  if v_lead is not null then
    perform private.notify(v_lead, 'site_pin.rejected', 'site_pin.rejected:' || v_project.id || ':' || v_project.pin_version,
      jsonb_build_object('project_id', v_project.id));
  end if;
  perform private.command_record(p_command_id, 'reject_site_pin', v_payload, to_jsonb(v_project));
  return v_project;
end;
$$;

-- Moving a confirmed pin needs a new point from the client, so its control comes with the map (the
-- build sheet's differences); the command takes the tapped point, marked as placed on the map.
create function public.move_site_pin(
  p_id uuid,
  p_expected_version integer,
  p_command_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_reason text
)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('project', p_id, 'expected', p_expected_version, 'lat', p_lat, 'lng', p_lng, 'reason', p_reason);
  v_replay jsonb;
  v_project public.projects;
  v_old extensions.geography;
  v_point extensions.geography;
  v_reason text;
  v_accuracy numeric := (private.setting('pin_accuracy_map_m'))::numeric;
  v_recipient uuid;
begin
  v_replay := private.command_replay(p_command_id, 'move_site_pin', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.projects, v_replay);
  end if;
  v_project := private.lock_project_for_approver(p_id);
  if v_project.pin_version is distinct from p_expected_version then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('pin_version', v_project.pin_version, 'site_pin_status', v_project.site_pin_status));
  end if;
  if not private.allows('site_pin', v_project.site_pin_status::text, 'move_site_pin') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('site_pin_status', v_project.site_pin_status));
  end if;
  v_reason := private.reason_of(p_reason);
  v_point := private.point_of(p_lat, p_lng);
  v_old := v_project.site_point;
  update public.projects set site_point = v_point, site_pin_accuracy_m = v_accuracy, pin_version = pin_version + 1
   where id = v_project.id returning * into v_project;
  insert into public.site_pin_changes (project_id, pin_version, old_point, new_point, accuracy_m, method, confirmed_by, reason)
  values (v_project.id, v_project.pin_version, v_old, v_point, v_accuracy, 'map', auth.uid(), v_reason);
  for v_recipient in
    select r from private.project_client_org(v_project.id) r
    union select r from private.project_workers(v_project.id) r
    except select auth.uid()
  loop
    perform private.notify(v_recipient, 'site_pin.moved', 'site_pin.moved:' || v_project.id || ':' || v_project.pin_version || ':' || v_recipient,
      jsonb_build_object('project_id', v_project.id));
  end loop;
  perform private.command_record(p_command_id, 'move_site_pin', v_payload, to_jsonb(v_project));
  return v_project;
end;
$$;

-- The client places the pin by tapping the map (P-19, the owner's answer P3-5), only when the
-- project has no site lead or the site lead's capture couldn't reach 10 m; marked "placed by hand,
-- lower accuracy", its accuracy is the map method's, which widens the geofence (section 5.10). A
-- GhanaPost code isn't turned into a point: no approved service decodes one (OPEN-12).
create function public.place_pin_by_hand(p_id uuid, p_expected_version integer, p_command_id uuid, p_lat double precision, p_lng double precision)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('project', p_id, 'expected', p_expected_version, 'lat', p_lat, 'lng', p_lng);
  v_replay jsonb;
  v_project public.projects;
  v_point extensions.geography;
  v_accuracy numeric := (private.setting('pin_accuracy_map_m'))::numeric;
  v_lead uuid;
begin
  v_replay := private.command_replay(p_command_id, 'place_pin_by_hand', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.projects, v_replay);
  end if;
  v_project := private.lock_project_for_approver(p_id);
  if v_project.pin_version is distinct from p_expected_version then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('pin_version', v_project.pin_version, 'site_pin_status', v_project.site_pin_status));
  end if;
  if not private.allows('site_pin', v_project.site_pin_status::text, 'place_pin_by_hand') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('site_pin_status', v_project.site_pin_status));
  end if;
  if v_project.site_lead_contract_id is not null and not exists (
    select from public.site_pin_changes s
    where s.project_id = v_project.id and s.pin_version = v_project.pin_version and s.method = 'gps'
      and s.new_point is null and s.proposed_by is not null and s.rejected_by is null
  ) then
    perform private.wfp_refuse('pin_by_hand_not_allowed', 409);
  end if;
  v_point := private.point_of(p_lat, p_lng);
  update public.projects
     set site_point = v_point, site_pin_accuracy_m = v_accuracy, site_pin_status = 'confirmed', pin_version = pin_version + 1
   where id = v_project.id
  returning * into v_project;
  insert into public.site_pin_changes (project_id, pin_version, new_point, accuracy_m, method, confirmed_by)
  values (v_project.id, v_project.pin_version, v_point, v_accuracy, 'map', auth.uid());
  select c.worker_id into v_lead from public.contracts c where c.id = v_project.site_lead_contract_id;
  if v_lead is not null then
    perform private.notify(v_lead, 'site_pin.confirmed', 'site_pin.confirmed:' || v_project.id || ':' || v_project.pin_version,
      jsonb_build_object('project_id', v_project.id));
  end if;
  perform private.command_record(p_command_id, 'place_pin_by_hand', v_payload, to_jsonb(v_project));
  return v_project;
end;
$$;

-- 5. Consent (section 4.1; SR-39): a crew member withdraws location or photo consent, as P1 left it
-- for the settings screen; giving it is P1's insert into `consents`. Withdrawing terms or privacy is
-- account deletion, not this. The clients they work for are told (section 11).
create function public.withdraw_consent(p_kind public.consent_kind)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_recipient uuid;
begin
  select * into v_profile from private.lock_my_active_profile();
  if p_kind is null or p_kind not in ('location_at_check_in', 'site_photos') then
    perform private.wfp_refuse('consent_kind_invalid', 400);
  end if;
  update public.consents set withdrawn_at = private.app_now()
   where profile_id = v_profile.id and kind = p_kind and withdrawn_at is null;
  if not found then
    return;
  end if;
  for v_recipient in
    select distinct r from public.contracts c, private.project_client_org(c.project_id) r
    where c.worker_id = v_profile.id and c.status = 'active'
  loop
    perform private.notify(v_recipient, 'consent.withdrawn',
      'consent.withdrawn:' || v_profile.id || ':' || p_kind || ':' || extract(epoch from private.app_now())::bigint || ':' || v_recipient,
      jsonb_build_object('kind', p_kind));
  end loop;
end;
$$;

-- 6. Grants by name. The RLS helpers go to signed-in users, because the policies call them; the
-- commands to signed-in users, which check who may run them.
grant execute on function private.my_org_project_ids() to authenticated;
grant execute on function private.my_contract_ids() to authenticated;
grant execute on function private.my_active_contract_project_ids() to authenticated;
grant execute on function public.review_status(public.capture_subject, uuid) to authenticated;
grant execute on function public.server_time() to authenticated;
grant execute on function public.set_site_lead(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.record_failed_pin_capture(uuid, uuid, numeric, smallint) to authenticated;
grant execute on function public.propose_site_pin(uuid, integer, uuid, double precision, double precision, numeric, smallint) to authenticated;
grant execute on function public.confirm_site_pin(uuid, integer, uuid) to authenticated;
grant execute on function public.reject_site_pin(uuid, integer, uuid, text) to authenticated;
grant execute on function public.move_site_pin(uuid, integer, uuid, double precision, double precision, text) to authenticated;
grant execute on function public.place_pin_by_hand(uuid, integer, uuid, double precision, double precision) to authenticated;
grant execute on function public.withdraw_consent(public.consent_kind) to authenticated;
