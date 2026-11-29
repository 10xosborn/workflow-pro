-- The admin's review queue (P3 build sheet, step 8, brought forward from slice 2.5 by the owner's
-- answer P3-3; PLAN.md sections 5.9, 9.4 and 14; CEO-14, DS-20, R3-10, R3-12, SR-38, SR-70). The
-- admin decides each held capture (accept, keep flagged, reject), with a reason, or a whole offline
-- stretch in one decision that's all or nothing; a decision can be reopened. A held check-in's
-- photos ride along with its decision. Every decision is audited and tells the worker. Also the
-- "Marked" list and the lenient first week's readout, from which the owner sets the limits.

-- 1. A decision on one item (section 5.9): the item's state and version, its capture's review
-- state, the photos riding along with a check-in, the audit row and the worker's notice. The
-- commands below check the admin, the state and the version first.
create function private.apply_review_decision(p_item public.review_items, p_status public.review_item_status, p_note text)
returns public.review_items
language plpgsql
set search_path = ''
as $$
declare
  v_item public.review_items;
  v_worker uuid;
begin
  update public.review_items r
     set status = p_status,
         decided_by = case when p_status = 'open' then null else auth.uid() end,
         decided_at = case when p_status = 'open' then null else private.app_now() end,
         decision_note = case when p_status = 'open' then null else p_note end,
         version = r.version + 1
   where r.id = p_item.id
  returning * into v_item;

  if v_item.subject = 'check_in' then
    update public.check_ins i
       set review_status = (case when p_status = 'open' then 'held' else p_status::text end)::public.capture_review_status
     where i.id = v_item.check_in_id;
    -- Its photos ride along (R3-10): those held with it, with no review item of their own.
    update public.photos f
       set review_status = (case when p_status = 'open' then 'held' else p_status::text end)::public.capture_review_status
     where f.check_in_id = v_item.check_in_id and not f.is_reference and f.upload_status = 'complete'
       and f.review_status <> 'none'
       and not exists (select from public.review_items own where own.photo_id = f.id);
  else
    update public.photos f
       set review_status = (case when p_status = 'open' then 'held' else p_status::text end)::public.capture_review_status
     where f.id = v_item.photo_id;
  end if;

  perform private.audit(case when p_status = 'open' then 'review_reopened' else 'review_decided' end,
    'review_items', v_item.id::text, '{status}', p_note);
  select c.worker_id into v_worker from public.contracts c where c.id = v_item.contract_id;
  perform private.notify(v_worker, 'review.decided', 'review.decided:' || v_item.id || ':' || v_item.version,
    jsonb_build_object('subject', v_item.subject, 'id', coalesce(v_item.check_in_id, v_item.photo_id)));
  return v_item;
end;
$$;

-- 2. decide_review_item: the admin accepts, keeps flagged or rejects one item, with a reason the
-- worker sees for a rejection (section 9.4). `p_expected_version` is the version the queue showed.
-- The panel waits out its 10-second undo before calling, so the worker's notice comes after it.
create function public.decide_review_item(
  p_id uuid,
  p_expected_version integer,
  p_command_id uuid,
  p_decision public.review_item_status,
  p_note text
)
returns public.review_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('item', p_id, 'expected', p_expected_version, 'decision', p_decision, 'note', p_note);
  v_replay jsonb;
  v_item public.review_items;
  v_note text;
begin
  v_replay := private.command_replay(p_command_id, 'decide_review_item', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.review_items, v_replay);
  end if;
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  select r.* into v_item from public.review_items r where r.id = p_id for update;
  if not found then
    perform private.wfp_refuse('review_item_missing', 404);
  end if;
  if v_item.version is distinct from p_expected_version then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('version', v_item.version, 'status', v_item.status));
  end if;
  if p_decision is null or p_decision = 'open' or not private.allows('review_item', v_item.status::text, 'decide_review_item') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_item.status));
  end if;
  v_note := private.reason_of(p_note);
  v_item := private.apply_review_decision(v_item, p_decision, v_note);
  perform private.command_record(p_command_id, 'decide_review_item', v_payload, to_jsonb(v_item));
  return v_item;
end;
$$;

-- 3. decide_review_stretch: one decision for a crew member's offline stretch (section 5.9; CEO-14).
-- It takes the ids and versions the queue showed and is all or nothing: if any item changed
-- meanwhile, nothing is decided and `stretch_changed` says how many ("2 of 9 items changed since you
-- opened this stretch. Nothing was decided."). Each item still records its own decision.
create function public.decide_review_stretch(p_command_id uuid, p_items jsonb, p_decision public.review_item_status, p_note text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('items', p_items, 'decision', p_decision, 'note', p_note);
  v_replay jsonb;
  v_note text;
  v_total integer;
  v_changed integer;
  v_item public.review_items;
begin
  v_replay := private.command_replay(p_command_id, 'decide_review_stretch', v_payload);
  if v_replay is not null then
    return (v_replay ->> 'decided')::integer;
  end if;
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100
     or exists (
       select from jsonb_array_elements(p_items) e
       where jsonb_typeof(e) <> 'object'
          or coalesce(e ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          or coalesce(e ->> 'version', '') !~ '^[0-9]{1,9}$'
     )
     or (select count(distinct e ->> 'id') from jsonb_array_elements(p_items) e) <> jsonb_array_length(p_items) then
    perform private.wfp_refuse('stretch_invalid', 400);
  end if;
  if p_decision is null or p_decision = 'open' then
    perform private.wfp_refuse('transition_not_allowed', 409);
  end if;
  v_note := private.reason_of(p_note);
  v_total := jsonb_array_length(p_items);

  -- Locked in one order, so two stretches decided at once can't deadlock (ENG-4).
  perform 1 from public.review_items r
   where r.id in (select (e ->> 'id')::uuid from jsonb_array_elements(p_items) e)
   order by r.id
     for update;
  select v_total - count(*) into v_changed
  from jsonb_array_elements(p_items) e
  join public.review_items r on r.id = (e ->> 'id')::uuid and r.version = (e ->> 'version')::integer and r.status = 'open';
  if v_changed > 0 then
    perform private.wfp_refuse('stretch_changed', 409, jsonb_build_object('changed', v_changed, 'total', v_total));
  end if;

  for v_item in
    select r.* from public.review_items r
    where r.id in (select (e ->> 'id')::uuid from jsonb_array_elements(p_items) e)
    order by r.id
  loop
    perform private.apply_review_decision(v_item, p_decision, v_note);
  end loop;
  perform private.command_record(p_command_id, 'decide_review_stretch', v_payload, jsonb_build_object('decided', v_total));
  return v_total;
end;
$$;

-- 4. reopen_review_item: after the undo has passed, the admin reopens a decision with a reason,
-- audited (section 5.9); its capture is held again. Until P4 there are no approved periods or
-- milestones to stop it.
create function public.reopen_review_item(p_id uuid, p_expected_version integer, p_command_id uuid, p_reason text)
returns public.review_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('item', p_id, 'expected', p_expected_version, 'reason', p_reason);
  v_replay jsonb;
  v_item public.review_items;
  v_reason text;
begin
  v_replay := private.command_replay(p_command_id, 'reopen_review_item', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.review_items, v_replay);
  end if;
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  select r.* into v_item from public.review_items r where r.id = p_id for update;
  if not found then
    perform private.wfp_refuse('review_item_missing', 404);
  end if;
  if v_item.version is distinct from p_expected_version then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('version', v_item.version, 'status', v_item.status));
  end if;
  if not private.allows('review_item', v_item.status::text, 'reopen_review_item') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_item.status));
  end if;
  v_reason := private.reason_of(p_reason);
  v_item := private.apply_review_decision(v_item, 'open', v_reason);
  perform private.command_record(p_command_id, 'reopen_review_item', v_payload, to_jsonb(v_item));
  return v_item;
end;
$$;

-- 5. What the queue shows (section 14; DS-20): each open item with its reasons and its capture's
-- facts, the flags in codes the panel words, and a check-in's photos inline. The panel groups them
-- by crew member and offline stretch. The admin only, with aal2.
create function private.review_capture(p_item public.review_items)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case p_item.subject
    when 'check_in' then (
      select jsonb_build_object(
        'id', i.id, 'device_at', i.device_at, 'received_at', i.received_at, 'ghana_date', i.ghana_date,
        'accuracy_m', i.accuracy_m, 'distance_m', i.distance_m, 'pin_status', i.pin_status, 'pin_method', i.pin_method,
        'mocked', i.mocked, 'out_device_at', i.out_device_at, 'out_kind', i.out_kind,
        'flags', f.flags, 'clock_skew_s', f.clock_skew_s, 'approx_distance_m', f.approx_distance_m, 'device_model', f.device_model,
        'photos', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.storage_path, 'device_at', p.device_at, 'spot_name', s.name) order by p.device_at)
          from public.photos p left join public.photo_spots s on s.id = p.spot_id
          where p.check_in_id = i.id and not p.is_reference and p.upload_status = 'complete'
        ), '[]'::jsonb)
      )
      from public.check_ins i
      left join public.capture_flags f on f.subject = 'check_in' and f.subject_id = i.id
      where i.id = p_item.check_in_id
    )
    else (
      select jsonb_build_object(
        'id', p.id, 'device_at', p.device_at, 'received_at', p.received_at, 'ghana_date', p.ghana_date, 'path', p.storage_path,
        'spot_name', s.name, 'check_in_id', p.check_in_id, 'flags', f.flags, 'clock_skew_s', f.clock_skew_s
      )
      from public.photos p
      left join public.photo_spots s on s.id = p.spot_id
      left join public.capture_flags f on f.subject = 'photo' and f.subject_id = p.id
      where p.id = p_item.photo_id
    )
  end;
$$;

create function public.review_queue()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'version', r.version, 'subject', r.subject, 'reasons', r.reasons, 'created_at', r.created_at,
      'contract_id', r.contract_id, 'project_id', r.project_id, 'project_name', p.name, 'worker_name', private.crew_name(c),
      'capture', private.review_capture(r)
    ) order by r.contract_id, r.created_at, r.id)
    from public.review_items r
    join public.contracts c on c.id = r.contract_id
    join public.projects p on p.id = r.project_id
    where r.status = 'open'
  ), '[]'::jsonb);
end;
$$;

-- 6. The "Marked" list (section 14; DS-20): check-ins that counted but carry a mark the admin should
-- see ("far from the site", "clock changed after a restart", "no clock anchor"), newest first.
create function public.marked_check_ins(p_since timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'device_at', i.device_at, 'received_at', i.received_at, 'contract_id', i.contract_id,
      'project_name', p.name, 'worker_name', private.crew_name(c), 'review_status', i.review_status,
      'marks', array(select m from unnest(f.flags) m where m in ('far_from_site', 'clock_changed_after_restart', 'no_clock_anchor'))
    ) order by i.device_at desc)
    from public.check_ins i
    join public.capture_flags f on f.subject = 'check_in' and f.subject_id = i.id
    join public.contracts c on c.id = i.contract_id
    join public.projects p on p.id = i.project_id
    where i.received_at >= coalesce(p_since, private.app_now() - interval '30 days')
      and f.flags && array['far_from_site', 'clock_changed_after_restart', 'no_clock_anchor']
      and i.review_status not in ('held', 'rejected')
  ), '[]'::jsonb);
end;
$$;

-- 7. The lenient first week's readout (P3-2; SR-70): the distances and accuracies of the check-ins
-- it judged, overall and by phone model, each 95th percentile rounded up to the next 10 m, from
-- which the owner sets the limits. Distances count only where there was a pin to measure from.
create function public.lenient_week_readout()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  return (
    with sample as (
      select i.distance_m, i.accuracy_m, f.device_model
      from public.check_ins i
      join public.capture_flags f on f.subject = 'check_in' and f.subject_id = i.id
      where 'lenient_week' = any (f.flags)
    ),
    spread as (
      select s.device_model,
             count(*) as check_ins,
             count(s.distance_m) as measured,
             percentile_cont(0.95) within group (order by s.distance_m) as distance_p95,
             percentile_cont(0.95) within group (order by s.accuracy_m) as accuracy_p95,
             grouping(s.device_model) = 1 as overall
      from sample s
      group by grouping sets ((), (s.device_model))
    )
    select jsonb_build_object(
      'first_day', private.lenient_week_start(),
      'days', (private.setting('lenient_week_days'))::integer,
      'overall', (
        select jsonb_build_object('check_ins', x.check_ins, 'measured', x.measured,
          'distance_p95_m', round(x.distance_p95::numeric, 1), 'distance_limit_m', ceil(x.distance_p95 / 10) * 10,
          'accuracy_p95_m', round(x.accuracy_p95::numeric, 1), 'accuracy_limit_m', ceil(x.accuracy_p95 / 10) * 10)
        from spread x where x.overall
      ),
      'by_model', coalesce((
        select jsonb_agg(jsonb_build_object('device_model', x.device_model, 'check_ins', x.check_ins, 'measured', x.measured,
          'distance_p95_m', round(x.distance_p95::numeric, 1), 'distance_limit_m', ceil(x.distance_p95 / 10) * 10,
          'accuracy_p95_m', round(x.accuracy_p95::numeric, 1), 'accuracy_limit_m', ceil(x.accuracy_p95 / 10) * 10)
          order by x.check_ins desc, x.device_model)
        from spread x where not x.overall
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- 8. complete_photo, from its latest body (20261121090400_photos_spots.sql), now also gives a photo
-- whose check-in was already rejected or kept flagged that decision, so a photo sent late can't
-- count for a check-in that doesn't.
create or replace function public.complete_photo(p_id uuid, p_uptime_ms_upload bigint, p_device_at_upload timestamptz)
returns table (
  id uuid,
  check_in_id uuid,
  contract_id uuid,
  project_id uuid,
  spot_id uuid,
  is_reference boolean,
  storage_path text,
  bytes integer,
  device_at timestamptz,
  received_at timestamptz,
  ghana_date date,
  caption text,
  upload_status public.photo_upload_status,
  review_status public.capture_review_status,
  notices text[],
  clock_minutes_out integer
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := private.app_now();
  v_profile public.profiles;
  v_photo public.photos;
  v_check_in public.check_ins;
  v_object_size bigint;
  v_object_type text;
  v_flags text[];
  v_holds text[];
  v_status public.capture_review_status := 'none'::public.capture_review_status;
  v_recipient uuid;
begin
  select * into v_profile from private.lock_my_active_profile();
  select f.* into v_photo from public.photos f
   where f.id = p_id and exists (select from public.contracts c where c.id = f.contract_id and c.worker_id = v_profile.id)
     for update;
  if not found then
    perform private.wfp_refuse('photo_missing', 404);
  end if;
  if v_photo.upload_status = 'complete' then
    return query select * from private.photo_card(p_id);
    return;
  end if;
  if p_uptime_ms_upload is null or p_uptime_ms_upload < 0 or p_device_at_upload is null
     or abs(extract(epoch from p_device_at_upload - v_now)) > 31536000 then
    perform private.wfp_refuse('capture_invalid', 400);
  end if;

  select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype' into v_object_size, v_object_type
  from storage.objects o
  where o.bucket_id = 'site-photos' and o.name = v_photo.storage_path and o.owner_id = v_profile.id::text;
  if not found then
    perform private.wfp_refuse('photo_object_missing', 409);
  end if;
  if v_object_size is distinct from v_photo.bytes or v_object_type is distinct from 'image/jpeg' then
    perform private.wfp_refuse('photo_object_mismatch', 409);
  end if;

  select i.* into v_check_in from public.check_ins i where i.id = v_photo.check_in_id;
  v_photo.uptime_ms_upload := p_uptime_ms_upload;
  v_photo.device_at_upload := p_device_at_upload;
  v_flags := private.photo_time_flags(v_photo, v_check_in, v_now);
  v_holds := array(
    select t.flag from unnest(v_flags) with ordinality as t (flag, n)
    where t.flag not in ('clock_changed_after_restart', 'no_clock_anchor')
    order by t.n
  );
  if not v_photo.is_reference then
    if v_check_in.review_status in ('rejected', 'kept_flagged') then
      v_status := v_check_in.review_status;
    elsif v_check_in.review_status = 'held' or cardinality(v_holds) > 0 then
      v_status := 'held'::public.capture_review_status;
    end if;
  end if;

  update public.photos f
     set received_at = v_now, completed_at = v_now, upload_status = 'complete', uptime_ms_upload = p_uptime_ms_upload,
         device_at_upload = p_device_at_upload, review_status = v_status
   where f.id = p_id;
  insert into public.capture_flags (subject, subject_id, flags, clock_skew_s)
  values ('photo', p_id, v_flags, private.rule_clock_skew_s(
    row(v_photo.device_at, v_now, null, v_photo.uptime_ms_capture, p_uptime_ms_upload, p_device_at_upload,
        v_photo.anchor_server_at, v_photo.anchor_device_at, v_photo.anchor_uptime_ms)::private.capture_times));

  if not v_photo.is_reference and cardinality(v_holds) > 0 and v_check_in.review_status in ('none', 'accepted') then
    insert into public.review_items (subject, photo_id, contract_id, project_id, reasons)
    values ('photo', p_id, v_photo.contract_id, v_photo.project_id, v_holds);
    perform private.notify(v_profile.id, 'capture.held', 'capture.held:photo:' || p_id, jsonb_build_object('subject', 'photo', 'id', p_id));
  end if;
  if v_photo.is_reference then
    for v_recipient in select r from private.project_client_org(v_photo.project_id) r loop
      perform private.notify(v_recipient, 'photo_spot.proposed', 'photo_spot.proposed:' || p_id || ':' || v_recipient,
        jsonb_build_object('project_id', v_photo.project_id, 'spot_id', v_photo.spot_id));
    end loop;
  end if;
  return query select * from private.photo_card(p_id);
end;
$$;

-- 9. Grants by name.
grant execute on function public.decide_review_item(uuid, integer, uuid, public.review_item_status, text) to authenticated;
grant execute on function public.decide_review_stretch(uuid, jsonb, public.review_item_status, text) to authenticated;
grant execute on function public.reopen_review_item(uuid, integer, uuid, text) to authenticated;
grant execute on function public.review_queue() to authenticated;
grant execute on function public.marked_check_ins(timestamptz) to authenticated;
grant execute on function public.lenient_week_readout() to authenticated;
