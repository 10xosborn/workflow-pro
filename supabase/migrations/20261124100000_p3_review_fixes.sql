-- P3's review fixes (P3 build sheet, step 10; the owner's answers of 24 Nov 2026 in
-- docs/DECISIONS.md). Each function is redefined from its latest body.

-- 1. A rejected photo is hidden from the client (section 14, Evidence states): the organisation no
-- longer reads its row, nor, since site_photos_read reads through this table's rules, its file. Its
-- worker still reads it, with why, and so does the admin.
drop policy photos_select on public.photos;
create policy photos_select on public.photos for select to authenticated
  using (
    contract_id in (select private.my_contract_ids())
    or (project_id in (select private.my_org_project_ids()) and review_status <> 'rejected')
    or (is_reference and project_id in (select private.my_active_contract_project_ids()))
    or (select private.auth_is_admin())
  );

-- 2. review_status(): the admin's note reaches the capture's worker only with a rejection, as the
-- panel tells the admin, and never the organisation, so a note on a kept flag stays the admin's.
create or replace function public.review_status(p_subject public.capture_subject, p_id uuid)
returns table (status public.review_item_status, decision_note text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.status,
         case when private.auth_is_admin() or (r.status = 'rejected' and (
                exists (select from public.check_ins i where i.id = r.check_in_id and i.worker_id = auth.uid())
                or exists (select from public.photos f where f.id = r.photo_id and f.contract_id in (select private.my_contract_ids()))))
              then r.decision_note end
  from public.review_items r
  where (p_subject = 'check_in' and r.subject = 'check_in' and r.check_in_id = p_id and exists (
           select from public.check_ins i where i.id = p_id and (
             i.worker_id = auth.uid() or i.project_id in (select private.my_org_project_ids()) or private.auth_is_admin())))
     or (p_subject = 'photo' and r.subject = 'photo' and r.photo_id = p_id and exists (
           select from public.photos f where f.id = p_id and (
             f.contract_id in (select private.my_contract_ids()) or f.project_id in (select private.my_org_project_ids())
             or private.auth_is_admin())));
$$;

-- 3. command_replay(): a second call with the same command id waits for the first to commit, then
-- answers from its record, instead of racing it to a duplicate key or a state_changed.
create or replace function private.command_replay(p_command_id uuid, p_function text, p_payload jsonb)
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
  perform pg_advisory_xact_lock(hashtextextended('command_log:' || p_command_id::text, 0));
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

-- 4. The site lead's commands (the pin, spots, references) refuse while their open check-in is held
-- for a test location or a clock reason (the owner's answer of 24 Nov 2026), and go on refusing once
-- the admin rejects it or keeps it flagged: only the admin's acceptance clears it. A check-in held for
-- its distance or accuracy still serves: before the pin those are common, and the client sees how far
-- the pin is from the area's middle and from where the crew checks in.
create or replace function private.lock_project_for_site_lead(p_id uuid)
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
  if exists (
    select from public.check_ins i
    join public.review_items r on r.check_in_id = i.id and r.status <> 'accepted'
    where i.contract_id = v_contract.id and i.out_kind is null
      and r.reasons && array['test_location', 'clock_out', 'clock_set_back', 'fix_time', 'future', 'online_mismatch', 'clock_changed_offline']
  ) then
    perform private.wfp_refuse('site_lead_check_in_held', 409);
  end if;
  return v_project;
end;
$$;

-- 5. Sent within 2 minutes of capture: by uptime, which a clock change can't move, and by the phone's
-- own clock too. Uptime stops while the phone sleeps (Android's SystemClock.uptimeMillis and iOS's
-- systemUptime, which expo-device reads), so a phone that slept in a pocket for hours looks, by uptime
-- alone, as if it sent at once, and online_mismatch held the honest capture. A clock set back to
-- stamp a capture earlier is still caught by clock_out and, with an anchor, by clock_set_back.
create or replace function private.rule_sent_online(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p.uptime_ms_upload >= p.uptime_ms_capture and p.uptime_ms_upload - p.uptime_ms_capture <= 120000
    and abs(extract(epoch from p.device_at_upload - p.device_at)) <= 120,
    false
  );
$$;

-- 6. A check-in's decision carries every completed photo of it with no review item of its own,
-- including one completed while the check-in stood accepted, which kept 'none' and so kept counting
-- after the check-in was reopened or rejected.
create or replace function private.apply_review_decision(p_item public.review_items, p_status public.review_item_status, p_note text)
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
    -- Its photos ride along (R3-10): every completed one with no review item of its own.
    update public.photos f
       set review_status = (case when p_status = 'open' then 'held' else p_status::text end)::public.capture_review_status
     where f.check_in_id = v_item.check_in_id and not f.is_reference and f.upload_status = 'complete'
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

-- 7. complete_photo(): reads its check-in with a share lock, so a decision on the check-in can't
-- commit between the read and the photo's status (a photo left held with nothing to decide). A
-- pending photo's file marked for deletion after 14 days keeps it once the photo completes: a mark
-- storage-sweep hasn't claimed is withdrawn, and while one is being swept the photo is sent back to
-- upload. A photo begun after its contract ended is held for the admin, as a check-in arriving then
-- is (section 13): only its phone says it was made before the end.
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

  delete from private.storage_deletions d
   where d.bucket_id = 'site-photos' and d.name = v_photo.storage_path and d.deleted_at is null
     and (d.claimed_until is null or d.claimed_until < v_now);
  if exists (
    select from private.storage_deletions d where d.bucket_id = 'site-photos' and d.name = v_photo.storage_path and d.deleted_at is null
  ) then
    perform private.wfp_refuse('photo_object_missing', 409);
  end if;
  select i.* into v_check_in from public.check_ins i where i.id = v_photo.check_in_id for share;
  v_photo.uptime_ms_upload := p_uptime_ms_upload;
  v_photo.device_at_upload := p_device_at_upload;
  v_flags := private.photo_time_flags(v_photo, v_check_in, v_now);
  if not v_photo.is_reference and exists (
    select from public.contracts c where c.id = v_photo.contract_id and c.status <> 'active' and c.ended_at < v_photo.received_at
  ) then
    v_flags := array_append(v_flags, 'after_contract_end');
  end if;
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

-- 8. claim_storage_deletions(): a photo marked while pending that has since completed keeps its file.
create or replace function public.claim_storage_deletions(p_claim_id uuid, p_limit integer default 1000)
returns table (bucket_id text, name text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_claim_id is null or p_limit is null or p_limit not between 1 and 1000 then
    perform private.wfp_refuse('claim_invalid', 400);
  end if;
  delete from private.storage_deletions d
   where d.deleted_at is null and d.bucket_id = 'site-photos' and d.reason = 'photo_pending'
     and exists (select from public.photos f where f.storage_path = d.name and f.upload_status = 'complete');
  return query
  update private.storage_deletions d
     set claim_id = p_claim_id, claimed_until = private.app_now() + interval '2 minutes'
   where (d.bucket_id, d.name) in (
     select x.bucket_id, x.name from private.storage_deletions x
     where x.deleted_at is null and (x.claimed_until is null or x.claimed_until < private.app_now())
     order by x.marked_at
     limit p_limit
     for update skip locked
   )
  returning d.bucket_id, d.name;
end;
$$;

-- 9. photos_pending_cleanup(): a pending photo's reference row goes whatever its status, so one the
-- client rejected before its photo uploaded no longer fails the job every night on the foreign key.
create or replace function private.photos_pending_cleanup()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_due record;
  v_marked integer := 0;
  v_deleted integer := 0;
  v_failed integer := 0;
  v_sqlstate text;
  v_constraint text;
begin
  for v_due in
    select f.id, f.storage_path from public.photos f
    where f.upload_status = 'pending' and f.received_at <= v_now - interval '14 days'
    order by f.received_at
    limit 1000
    for update skip locked
  loop
    begin
      if exists (select from storage.objects o where o.bucket_id = 'site-photos' and o.name = v_due.storage_path) then
        insert into private.storage_deletions (bucket_id, name, reason, marked_at)
        values ('site-photos', v_due.storage_path, 'photo_pending', v_now)
        on conflict (bucket_id, name) do nothing;
        if found then
          v_marked := v_marked + 1;
        end if;
      else
        delete from public.photo_spot_references r where r.photo_id = v_due.id;
        delete from public.photos f where f.id = v_due.id;
        v_deleted := v_deleted + 1;
      end if;
    exception when others then
      get stacked diagnostics v_sqlstate = returned_sqlstate, v_constraint = constraint_name;
      v_failed := v_failed + 1;
      perform private.job_row_failed('photos_pending_cleanup', v_due.id::text, v_sqlstate, v_constraint);
    end;
  end loop;
  perform private.job_run_finish('photos_pending_cleanup', v_started, jsonb_build_object('marked', v_marked, 'deleted', v_deleted), v_failed);
end;
$$;

-- 10. begin_reference_photo(): a waiting reference whose photo never finished uploading gives way to
-- a new one, so a spot whose first reference failed to send isn't stuck. Its rows are locked first,
-- so one whose upload completes meanwhile stays; and its file is marked for deletion whether or not
-- it has reached Storage yet, so an upload still on its way when the photo goes is swept too.
create or replace function public.begin_reference_photo(
  p_id uuid,
  p_spot_id uuid,
  p_device_at timestamptz,
  p_uptime_ms_capture bigint,
  p_anchor_server_at timestamptz,
  p_anchor_device_at timestamptz,
  p_anchor_uptime_ms bigint,
  p_bytes integer,
  p_sha256 text,
  p_width smallint,
  p_height smallint
)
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
  v_stale record;
  v_hash text := encode(extensions.digest(jsonb_build_object(
    'spot', p_spot_id, 'device_at', extract(epoch from p_device_at), 'uptime', p_uptime_ms_capture,
    'anchor_server_at', extract(epoch from p_anchor_server_at), 'anchor_device_at', extract(epoch from p_anchor_device_at),
    'anchor_uptime', p_anchor_uptime_ms, 'bytes', p_bytes, 'sha256', p_sha256, 'width', p_width, 'height', p_height
  )::text, 'sha256'), 'hex');
  v_existing public.photos;
  v_spot public.photo_spots;
  v_project public.projects;
  v_check_in public.check_ins;
begin
  if p_id is null then
    perform private.wfp_refuse('command_id_required', 400);
  end if;
  select f.* into v_existing from public.photos f where f.id = p_id;
  if found then
    if v_existing.is_reference and v_existing.payload_hash = v_hash
       and exists (select from public.contracts c where c.id = v_existing.contract_id and c.worker_id = auth.uid()) then
      return query select * from private.photo_card(p_id);
      return;
    end if;
    perform private.wfp_refuse('command_id_reused', 409);
  end if;
  select s.* into v_spot from public.photo_spots s where s.id = p_spot_id;
  if not found then
    perform private.wfp_refuse('spot_missing', 404);
  end if;
  v_project := private.lock_project_for_site_lead(v_spot.project_id);
  select s.* into v_spot from public.photo_spots s where s.id = p_spot_id for update;
  if v_spot.status not in ('proposed', 'live') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_spot.status));
  end if;
  for v_stale in
    select r.id as reference_id, f.id as photo_id, f.storage_path
    from public.photo_spot_references r join public.photos f on f.id = r.photo_id
    where r.spot_id = v_spot.id and r.status = 'proposed' and f.upload_status = 'pending' and f.id <> p_id
    for update of r, f
  loop
    insert into private.storage_deletions (bucket_id, name, reason, marked_at)
    values ('site-photos', v_stale.storage_path, 'reference_replaced', private.app_now())
    on conflict (bucket_id, name) do nothing;
    delete from public.photo_spot_references r where r.id = v_stale.reference_id;
    delete from public.photos f where f.id = v_stale.photo_id and f.upload_status = 'pending';
  end loop;
  if exists (select from public.photo_spot_references r where r.spot_id = v_spot.id and r.status = 'proposed') then
    perform private.wfp_refuse('spot_reference_waiting', 409);
  end if;
  if not private.has_consent(auth.uid(), 'site_photos') then
    perform private.wfp_refuse('photo_consent_required', 403);
  end if;
  perform private.check_photo_capture(p_device_at, p_uptime_ms_capture, p_anchor_server_at, p_anchor_device_at, p_anchor_uptime_ms,
    p_bytes, p_sha256, p_width, p_height, null);
  select i.* into v_check_in from public.check_ins i where i.contract_id = v_project.site_lead_contract_id and i.out_kind is null;
  if not private.photo_window_open(v_check_in, p_device_at) then
    perform private.wfp_refuse('photo_window_closed', 409, jsonb_build_object('check_in_id', v_check_in.id));
  end if;

  insert into public.photos (
    id, check_in_id, contract_id, project_id, spot_id, is_reference, storage_path, bytes, sha256, width, height, device_at,
    received_at, uptime_ms_capture, anchor_server_at, anchor_device_at, anchor_uptime_ms, ghana_date, payload_hash
  ) values (
    p_id, v_check_in.id, v_check_in.contract_id, v_project.id, v_spot.id, true,
    'projects/' || v_project.id || '/spots/' || v_spot.id || '/' || p_id || '.jpg',
    p_bytes, p_sha256, p_width, p_height, p_device_at, private.app_now(), p_uptime_ms_capture, p_anchor_server_at,
    p_anchor_device_at, p_anchor_uptime_ms, (p_device_at at time zone 'Africa/Accra')::date, v_hash
  );
  insert into public.photo_spot_references (spot_id, photo_id) values (v_spot.id, p_id);
  return query select * from private.photo_card(p_id);
end;
$$;

-- 11. The review queue's check-in carries each photo's own flags, so the admin sees a photo's clock
-- trouble before deciding the check-in, and the panel keeps such a stretch out of one decision.
create or replace function private.review_capture(p_item public.review_items)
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
          select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.storage_path, 'device_at', p.device_at, 'spot_name', s.name,
                                      'flags', coalesce(pf.flags, '{}'::text[])) order by p.device_at)
          from public.photos p left join public.photo_spots s on s.id = p.spot_id
          left join public.capture_flags pf on pf.subject = 'photo' and pf.subject_id = p.id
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

-- 12. The lenient first week, per project (the owner's answer of 24 Nov 2026, in place of P3-2's one
-- week for the whole app): its first day is the start of the project's first contract to become
-- active. The owner's date in `lenient_week_start`, when set, holds for every project instead; tests
-- and operations use it to end the week.
create function private.lenient_week_start(p_project_id uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (private.setting('lenient_week_start') #>> '{}')::date,
    (select min(c.start_date) from public.contracts c where c.project_id = p_project_id and c.activated_at is not null)
  );
$$;

create function private.lenient_week_on(p_project_id uuid, p_ghana_date date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(p_ghana_date >= s.first_day and p_ghana_date < s.first_day + (private.setting('lenient_week_days'))::integer, false)
  from (select private.lenient_week_start(p_project_id) as first_day) s;
$$;

-- 13. record_check_in(): its project's lenient week, and a check-in made before its contract ended
-- (the owner's answers of 24 Nov 2026). Such a check-in's window stops at the end, so its hours and
-- photos do too, and it's held for the admin, since only its phone says it was made before the end.
create or replace function public.record_check_in(
  p_id uuid,
  p_contract_id uuid,
  p_device_at timestamptz,
  p_fix_at timestamptz,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m numeric,
  p_mocked boolean,
  p_uptime_ms_capture bigint,
  p_uptime_ms_upload bigint,
  p_device_at_upload timestamptz,
  p_anchor_server_at timestamptz,
  p_anchor_device_at timestamptz,
  p_anchor_uptime_ms bigint,
  p_device_model text
)
returns table (
  id uuid,
  contract_id uuid,
  project_id uuid,
  device_at timestamptz,
  received_at timestamptz,
  ghana_date date,
  accuracy_m numeric,
  distance_m numeric,
  pin_version integer,
  pin_status public.site_pin_status,
  pin_method public.pin_method,
  passed boolean,
  review_status public.capture_review_status,
  photo_window_ends_at timestamptz,
  out_kind public.check_out_kind,
  out_device_at timestamptz,
  out_received_at timestamptz,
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
  v_model text := nullif(btrim(p_device_model), '');
  -- The hash covers what was captured, not the upload's own clock and uptime, which change with
  -- each try, so a resend after a lost response is a replay. Times go in as epoch seconds, which
  -- no session's time zone changes.
  v_hash text := encode(extensions.digest(jsonb_build_object(
    'contract', p_contract_id, 'device_at', extract(epoch from p_device_at), 'fix_at', extract(epoch from p_fix_at),
    'lat', p_lat, 'lng', p_lng, 'accuracy', p_accuracy_m, 'mocked', p_mocked, 'uptime', p_uptime_ms_capture,
    'anchor_server_at', extract(epoch from p_anchor_server_at), 'anchor_device_at', extract(epoch from p_anchor_device_at),
    'anchor_uptime', p_anchor_uptime_ms, 'model', v_model
  )::text, 'sha256'), 'hex');
  v_profile public.profiles;
  v_existing public.check_ins;
  v_contract public.contracts;
  v_open public.check_ins;
  v_window_end timestamptz;
  -- The check-in's own window had ended before it arrived.
  v_over boolean;
  v_project public.projects;
  v_point extensions.geography;
  v_ghana_date date;
  v_accuracy numeric := round(p_accuracy_m, 1);
  v_pin_status public.site_pin_status;
  v_pin_method public.pin_method;
  v_pin_version integer;
  v_widening numeric := 0;
  v_distance numeric;
  v_approx numeric;
  v_times private.capture_times;
  v_time_flags text[];
  v_restarted boolean;
  v_flags text[] := '{}'::text[];
  v_holds text[] := '{}'::text[];
begin
  if p_id is null then
    perform private.wfp_refuse('command_id_required', 400);
  end if;
  select * into v_profile from private.lock_my_active_profile();

  select i.* into v_existing from public.check_ins i where i.id = p_id;
  if found then
    if v_existing.worker_id = v_profile.id and v_existing.payload_hash = v_hash then
      return query select * from private.check_in_card(p_id);
      return;
    end if;
    perform private.wfp_refuse('command_id_reused', 409);
  end if;

  -- The phone always sends its clocks and uptimes; a clock more than a year out is a broken one.
  if p_device_at is null or p_device_at_upload is null or p_uptime_ms_capture is null or p_uptime_ms_upload is null
     or p_uptime_ms_capture < 0 or p_uptime_ms_upload < 0
     or p_accuracy_m is null or p_accuracy_m < 0 or p_accuracy_m > 100000
     or abs(extract(epoch from p_device_at - v_now)) > 31536000
     or abs(extract(epoch from p_device_at_upload - v_now)) > 31536000
     or abs(extract(epoch from p_fix_at - v_now)) > 31536000
     or (p_anchor_server_at is null) <> (p_anchor_device_at is null)
     or (p_anchor_server_at is null) <> (p_anchor_uptime_ms is null)
     or p_anchor_uptime_ms < 0 or p_anchor_server_at > v_now
     or abs(extract(epoch from p_anchor_device_at - p_anchor_server_at)) > 31536000
     or char_length(v_model) > 80 or v_model ~ '[[:cntrl:]]' then
    perform private.wfp_refuse('capture_invalid', 400);
  end if;
  v_point := private.point_of(p_lat, p_lng);

  -- Lock order (ENG-4): the person, then the contract, which keeps one check-in open per contract.
  select c.* into v_contract from public.contracts c
   where c.id = p_contract_id and c.worker_id = v_profile.id
     for update;
  if not found then
    perform private.wfp_refuse('contract_missing', 404);
  end if;
  -- A contract that has ended still takes a capture made before its end, arriving late from a phone
  -- without signal (the owner's answer of 24 Nov 2026); the time rules judge it like any late capture.
  if v_contract.status <> 'active'
     and not (v_contract.status in ('completed', 'terminated') and v_contract.ended_at is not null and p_device_at <= v_contract.ended_at) then
    perform private.wfp_refuse('contract_not_live', 409, jsonb_build_object('status', v_contract.status));
  end if;
  v_ghana_date := (p_device_at at time zone 'Africa/Accra')::date;
  if v_ghana_date < v_contract.start_date then
    perform private.wfp_refuse('contract_not_started', 409, jsonb_build_object('start_date', v_contract.start_date));
  end if;
  if not private.has_consent(v_profile.id, 'location_at_check_in') then
    perform private.wfp_refuse('location_consent_required', 403);
  end if;
  -- An open check-in whose window has ended closes here, as checkins_autoclose would at its next
  -- run, so no check-in is refused for one the job hasn't reached yet.
  update public.check_ins i
     set out_kind = private.auto_check_out_kind(v_contract.working_days, v_contract.hours_end, i.device_at),
         out_device_at = i.photo_window_ends_at,
         out_received_at = v_now
   where i.contract_id = v_contract.id and i.out_kind is null and i.photo_window_ends_at <= v_now;
  -- A check-in whose own window ended before it arrived is recorded with its automatic check-out at
  -- once: it's never open, so a check-in open now doesn't refuse it.
  v_window_end := private.check_in_window_end(v_contract.working_days, v_contract.hours_end, p_device_at);
  if v_contract.status <> 'active' then
    v_window_end := least(v_window_end, v_contract.ended_at);
  end if;
  v_over := v_window_end <= v_now;
  if not v_over then
    select i.* into v_open from public.check_ins i where i.contract_id = v_contract.id and i.out_kind is null;
    if found then
      perform private.wfp_refuse('check_in_open', 409, jsonb_build_object('check_in_id', v_open.id, 'device_at', v_open.device_at));
    end if;
  end if;
  select p.* into v_project from public.projects p where p.id = v_contract.project_id;
  if v_project.status <> 'active' then
    perform private.wfp_refuse('project_closed', 409);
  end if;

  -- What it's measured against: the pin, proposed or confirmed, and the project's approximate point.
  if v_project.site_pin_status in ('proposed', 'confirmed') then
    v_pin_status := v_project.site_pin_status;
    v_pin_version := v_project.pin_version;
    v_pin_method := coalesce(private.pin_method_of(v_project.id, v_project.pin_version), 'gps');
    v_widening := private.pin_widening_m(v_pin_method);
    v_distance := round(extensions.st_distance(v_point, v_project.site_point)::numeric, 1);
  end if;
  if v_project.approx_point is not null then
    v_approx := round(extensions.st_distance(v_point, v_project.approx_point)::numeric, 1);
  end if;

  -- Place and accuracy.
  if private.lenient_week_on(v_contract.project_id, v_ghana_date) then
    v_flags := array_append(v_flags, 'lenient_week');
    if v_distance > (private.setting('lenient_label_geofence_m'))::numeric + v_widening then
      v_flags := array_append(v_flags, 'beyond_lenient_distance');
    end if;
    if v_accuracy > (private.setting('lenient_label_accuracy_m'))::numeric then
      v_flags := array_append(v_flags, 'beyond_lenient_accuracy');
    end if;
    if v_pin_status is distinct from 'confirmed' and v_approx > private.far_from_site_limit_m(v_project) then
      v_flags := array_append(v_flags, 'far_from_site');
    end if;
  else
    if v_pin_status = 'confirmed' and v_distance > v_project.geofence_m + v_widening then
      v_flags := array_append(v_flags, 'outside_geofence');
      v_holds := array_append(v_holds, 'outside_geofence');
    end if;
    if v_accuracy > v_project.accuracy_threshold_m then
      v_flags := array_append(v_flags, 'poor_accuracy');
      v_holds := array_append(v_holds, 'poor_accuracy');
    end if;
    if v_pin_status is distinct from 'confirmed' and v_approx > private.far_from_site_limit_m(v_project) then
      v_flags := array_append(v_flags, 'far_from_site');
      v_holds := array_append(v_holds, 'far_from_site');
    end if;
  end if;
  if private.rule_test_location(p_mocked) then
    v_flags := array_append(v_flags, 'test_location');
    v_holds := array_append(v_holds, 'test_location');
  end if;

  if v_contract.status <> 'active' then
    v_flags := array_append(v_flags, 'after_contract_end');
    v_holds := array_append(v_holds, 'after_contract_end');
  end if;

  -- Times.
  v_times := row(p_device_at, v_now, p_fix_at, p_uptime_ms_capture, p_uptime_ms_upload, p_device_at_upload,
                 p_anchor_server_at, p_anchor_device_at, p_anchor_uptime_ms)::private.capture_times;
  v_time_flags := private.capture_time_flags(v_times, v_model);
  v_flags := v_flags || v_time_flags;
  v_holds := v_holds || array(
    select t.flag from unnest(v_time_flags) with ordinality as t (flag, n)
    where t.flag not in ('clock_changed_after_restart', 'no_clock_anchor')
    order by t.n
  );
  if private.working_hours_end(v_contract.working_days, v_contract.hours_end, p_device_at) is null then
    v_flags := array_append(v_flags, 'outside_working_hours');
  end if;
  -- An anchor from before a restart is stored as none (section 9.2).
  v_restarted := p_anchor_uptime_ms is not null and p_uptime_ms_capture < p_anchor_uptime_ms;

  insert into public.check_ins (
    id, contract_id, worker_id, project_id, device_at, received_at, fix_at, point, accuracy_m, mocked,
    distance_m, pin_version, pin_status, pin_method, uptime_ms_capture, uptime_ms_upload, device_at_upload,
    anchor_server_at, anchor_device_at, anchor_uptime_ms, photo_window_ends_at, ghana_date, passed, review_status, payload_hash,
    out_kind, out_device_at, out_received_at
  ) values (
    p_id, v_contract.id, v_profile.id, v_project.id, p_device_at, v_now, p_fix_at, v_point, v_accuracy, p_mocked,
    v_distance, v_pin_version, v_pin_status, v_pin_method, p_uptime_ms_capture, p_uptime_ms_upload, p_device_at_upload,
    case when v_restarted then null else p_anchor_server_at end,
    case when v_restarted then null else p_anchor_device_at end,
    case when v_restarted then null else p_anchor_uptime_ms end,
    v_window_end, v_ghana_date,
    cardinality(v_holds) = 0, (case when cardinality(v_holds) = 0 then 'none' else 'held' end)::public.capture_review_status, v_hash,
    case when v_over then private.auto_check_out_kind(v_contract.working_days, v_contract.hours_end, p_device_at) end,
    case when v_over then v_window_end end,
    case when v_over then v_now end
  );
  insert into public.capture_flags (subject, subject_id, flags, clock_skew_s, approx_distance_m, device_model)
  values ('check_in', p_id, v_flags, private.rule_clock_skew_s(v_times), v_approx, v_model);
  if cardinality(v_holds) > 0 then
    insert into public.review_items (subject, check_in_id, contract_id, project_id, reasons)
    values ('check_in', p_id, v_contract.id, v_project.id, v_holds);
    perform private.notify(v_profile.id, 'capture.held', 'capture.held:check_in:' || p_id,
      jsonb_build_object('subject', 'check_in', 'id', p_id));
  end if;
  return query select * from private.check_in_card(p_id);
end;
$$;

-- 14. begin_photo(): a photo made before its contract ended (the owner's answer of 24 Nov 2026).
create or replace function public.begin_photo(
  p_id uuid,
  p_check_in_id uuid,
  p_spot_id uuid,
  p_device_at timestamptz,
  p_uptime_ms_capture bigint,
  p_anchor_server_at timestamptz,
  p_anchor_device_at timestamptz,
  p_anchor_uptime_ms bigint,
  p_bytes integer,
  p_sha256 text,
  p_width smallint,
  p_height smallint,
  p_caption text
)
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
  v_hash text := encode(extensions.digest(jsonb_build_object(
    'check_in', p_check_in_id, 'spot', p_spot_id, 'device_at', extract(epoch from p_device_at), 'uptime', p_uptime_ms_capture,
    'anchor_server_at', extract(epoch from p_anchor_server_at), 'anchor_device_at', extract(epoch from p_anchor_device_at),
    'anchor_uptime', p_anchor_uptime_ms, 'bytes', p_bytes, 'sha256', p_sha256, 'width', p_width, 'height', p_height,
    'caption', btrim(p_caption)
  )::text, 'sha256'), 'hex');
  v_profile public.profiles;
  v_existing public.photos;
  v_check_in public.check_ins;
  v_contract public.contracts;
  v_spot public.photo_spots;
begin
  if p_id is null then
    perform private.wfp_refuse('command_id_required', 400);
  end if;
  select * into v_profile from private.lock_my_active_profile();
  select f.* into v_existing from public.photos f where f.id = p_id;
  if found then
    if not v_existing.is_reference and v_existing.payload_hash = v_hash
       and exists (select from public.contracts c where c.id = v_existing.contract_id and c.worker_id = v_profile.id) then
      return query select * from private.photo_card(p_id);
      return;
    end if;
    perform private.wfp_refuse('command_id_reused', 409);
  end if;
  perform private.check_photo_capture(p_device_at, p_uptime_ms_capture, p_anchor_server_at, p_anchor_device_at, p_anchor_uptime_ms,
    p_bytes, p_sha256, p_width, p_height, p_caption);

  select i.* into v_check_in from public.check_ins i where i.id = p_check_in_id and i.worker_id = v_profile.id;
  if not found then
    perform private.wfp_refuse('check_in_missing', 404);
  end if;
  select c.* into v_contract from public.contracts c where c.id = v_check_in.contract_id;
  -- A contract that has ended still takes a capture made before its end, arriving late from a phone
  -- without signal (the owner's answer of 24 Nov 2026); the time rules judge it like any late capture.
  if v_contract.status <> 'active'
     and not (v_contract.status in ('completed', 'terminated') and v_contract.ended_at is not null and p_device_at <= v_contract.ended_at) then
    perform private.wfp_refuse('contract_not_live', 409, jsonb_build_object('status', v_contract.status));
  end if;
  if not private.has_consent(v_profile.id, 'site_photos') then
    perform private.wfp_refuse('photo_consent_required', 403);
  end if;
  if not private.photo_window_open(v_check_in, p_device_at) then
    perform private.wfp_refuse('photo_window_closed', 409, jsonb_build_object('check_in_id', v_check_in.id));
  end if;
  select s.* into v_spot from public.photo_spots s where s.id = p_spot_id and s.project_id = v_check_in.project_id;
  if not found then
    perform private.wfp_refuse('spot_missing', 404);
  end if;
  if v_spot.status <> 'live' then
    perform private.wfp_refuse('spot_not_live', 409, jsonb_build_object('status', v_spot.status));
  end if;

  insert into public.photos (
    id, check_in_id, contract_id, project_id, spot_id, is_reference, storage_path, bytes, sha256, width, height, device_at,
    received_at, uptime_ms_capture, anchor_server_at, anchor_device_at, anchor_uptime_ms, caption, ghana_date, payload_hash
  ) values (
    p_id, v_check_in.id, v_contract.id, v_check_in.project_id, v_spot.id, false, v_contract.id || '/' || p_id || '.jpg',
    p_bytes, p_sha256, p_width, p_height, p_device_at, private.app_now(), p_uptime_ms_capture, p_anchor_server_at,
    p_anchor_device_at, p_anchor_uptime_ms, nullif(btrim(p_caption), ''), (p_device_at at time zone 'Africa/Accra')::date, v_hash
  );
  return query select * from private.photo_card(p_id);
end;
$$;

-- 15. contract_overview(): the lenient week of the contract's own project; and a spot's reference
-- waits for the client only once its photo has uploaded, since one that never did now gives way to
-- the next (section 10).
create or replace function public.contract_overview(p_contract_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contract public.contracts;
  v_project public.projects;
  v_today date := (private.app_now() at time zone 'Africa/Accra')::date;
  v_check_in uuid;
  v_method public.pin_method;
  v_lead boolean;
begin
  select c.* into v_contract from public.contracts c where c.id = p_contract_id and (c.worker_id = auth.uid() or private.auth_is_admin());
  if not found then
    perform private.wfp_refuse('contract_missing', 404);
  end if;
  select p.* into v_project from public.projects p where p.id = v_contract.project_id;
  v_lead := v_project.site_lead_contract_id is not distinct from v_contract.id;
  -- The check-in the screen shows: the open one, or else today's latest.
  select i.id into v_check_in from public.check_ins i
   where i.contract_id = v_contract.id and (i.out_kind is null or i.ghana_date = v_today)
   order by i.out_kind is null desc, i.device_at desc
   limit 1;
  if v_project.site_pin_status in ('proposed', 'confirmed') then
    v_method := coalesce(private.pin_method_of(v_project.id, v_project.pin_version), 'gps');
  end if;

  return jsonb_build_object(
    'contract', jsonb_build_object(
      'id', v_contract.id, 'project_id', v_project.id, 'project_name', v_project.name, 'status', v_contract.status,
      'start_date', v_contract.start_date, 'working_days', v_contract.working_days, 'hours_start', v_contract.hours_start,
      'hours_end', v_contract.hours_end, 'is_site_lead', v_lead
    ),
    'today', v_today,
    'works_today', private.contract_works_on(v_contract, v_today),
    'next_working_day', private.next_working_day(v_contract, v_today),
    'check_in', (select to_jsonb(c) from private.check_in_card(v_check_in) c),
    'consents', jsonb_build_object(
      'location', private.has_consent(v_contract.worker_id, 'location_at_check_in'),
      'photos', private.has_consent(v_contract.worker_id, 'site_photos')
    ),
    -- What the check-in screen draws and measures against before it sends (section 14's outcome
    -- table); the server judges again when the check-in arrives.
    'rules', jsonb_build_object(
      'pin', case when v_method is not null then jsonb_build_object(
        'status', v_project.site_pin_status, 'version', v_project.pin_version, 'method', v_method,
        'lat', extensions.st_y(v_project.site_point::extensions.geometry), 'lng', extensions.st_x(v_project.site_point::extensions.geometry)
      ) end,
      'geofence_m', v_project.geofence_m + private.pin_widening_m(v_method),
      'accuracy_threshold_m', v_project.accuracy_threshold_m,
      'lenient_week', private.lenient_week_on(v_contract.project_id, v_today),
      'lenient_label_geofence_m', (private.setting('lenient_label_geofence_m'))::numeric + private.pin_widening_m(v_method),
      'lenient_label_accuracy_m', (private.setting('lenient_label_accuracy_m'))::numeric
    ),
    -- The live spots: the overlay is the worker's own last photo of the spot since its current
    -- reference, else the reference (R3-45); `taken_today` gives "2 of 4 spots photographed".
    'spots', coalesce((
      select jsonb_agg(jsonb_build_object(
        'spot_id', s.id,
        'name', s.name,
        'reference', private.spot_reference(s),
        'overlay', (
          select jsonb_build_object('photo_id', f.id, 'path', f.storage_path) from public.photos f
          where f.spot_id = s.id and f.contract_id = v_contract.id and not f.is_reference and f.upload_status = 'complete'
            and f.review_status <> 'rejected'
            and f.device_at >= (select r.valid_from from public.photo_spot_references r where r.id = s.current_reference_id)
          order by f.device_at desc
          limit 1
        ),
        'taken_today', exists (
          select from public.photos f
          where f.spot_id = s.id and f.contract_id = v_contract.id and not f.is_reference and f.ghana_date = v_today
            and f.review_status <> 'rejected'
        )
      ) order by s.sort, s.created_at)
      from public.photo_spots s
      where s.project_id = v_project.id and s.status = 'live'
    ), '[]'::jsonb),
    -- The site lead's tasks (section 5.10): the pin, whether a capture that couldn't reach 10 m was
    -- recorded at this pin version, and their spots with the client's answers.
    'site_lead', case when v_lead then jsonb_build_object(
      'pin_status', v_project.site_pin_status,
      'pin_version', v_project.pin_version,
      'capture_failed', exists (
        select from public.site_pin_changes s
        where s.project_id = v_project.id and s.pin_version = v_project.pin_version and s.method = 'gps'
          and s.new_point is null and s.proposed_by is not null and s.rejected_by is null
      ),
      'spots', coalesce((
        select jsonb_agg(jsonb_build_object(
          'spot_id', s.id, 'name', s.name, 'status', s.status, 'reason', s.reason,
          'reference_waiting', exists (
            select from public.photo_spot_references r join public.photos f on f.id = r.photo_id and f.upload_status = 'complete'
            where r.spot_id = s.id and r.status = 'proposed'
          ),
          'reference_rejected_reason', (
            select r.reason from public.photo_spot_references r
            where r.spot_id = s.id and r.status = 'rejected'
            order by r.updated_at desc
            limit 1
          )
        ) order by s.sort, s.created_at)
        from public.photo_spots s
        where s.project_id = v_project.id and s.status in ('proposed', 'live', 'rejected')
      ), '[]'::jsonb)
    ) end
  );
end;
$$;

-- 16. lenient_week_readout(): its first day is the owner's date when one is set, and empty while
-- each project keeps its own week. The old one-week functions go.
create or replace function public.lenient_week_readout()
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
      'first_day', (private.setting('lenient_week_start') #>> '{}')::date,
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

drop function private.lenient_week_on(date);
drop function private.lenient_week_start();

-- 17. site_pin_review(): where the crew's recent check-ins cluster, other than those of whoever
-- proposed the pin (the owner's answer of 24 Nov 2026): the median point of their check-ins in the
-- last 14 days that count (none held, kept flagged or rejected), with how many there were and by how
-- many people, and the pin's distance from it, so a pin placed away from the site shows before the
-- map exists. Shown once there are 3 such check-ins.
create or replace function public.site_pin_review(p_project_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_change public.site_pin_changes;
begin
  select p.* into v_project from public.projects p
   where p.id = p_project_id and (p.id in (select private.my_org_project_ids()) or private.auth_is_admin());
  if not found then
    perform private.wfp_refuse('project_missing', 404);
  end if;
  -- The change that put the pin where it stands now.
  select s.* into v_change from public.site_pin_changes s
   where s.project_id = v_project.id and s.pin_version = v_project.pin_version and s.new_point is not null
   order by s.created_at desc
   limit 1;
  return jsonb_build_object(
    'status', v_project.site_pin_status,
    'version', v_project.pin_version,
    'accuracy_m', v_project.site_pin_accuracy_m,
    'method', v_change.method,
    'fix_count', v_change.fix_count,
    'proposed_at', v_change.created_at,
    'proposed_by', (
      select private.crew_name(c) from public.contracts c
      where c.project_id = v_project.id and c.worker_id = v_change.proposed_by
      order by c.activated_at desc nulls last
      limit 1
    ),
    'distance_m', case when v_project.site_point is not null and v_project.approx_point is not null
                       then round(extensions.st_distance(v_project.site_point, v_project.approx_point)::numeric) end,
    'area', (select jsonb_build_object('name', pl.name, 'district', pl.district) from public.places pl where pl.id = v_project.place_id),
    'nearest', case when v_project.site_point is not null then (
      select jsonb_build_object('name', pl.name, 'district', pl.district, 'distance_m', round(extensions.st_distance(pl.point, v_project.site_point)::numeric))
      from public.places pl
      order by pl.point operator(extensions.<->) v_project.site_point
      limit 1
    ) end,
    'crew_cluster', (
      select case when count(*) >= 3 then jsonb_build_object(
        'distance_m', round(extensions.st_distance(v_project.site_point, extensions.st_setsrid(extensions.st_makepoint(
          percentile_cont(0.5) within group (order by extensions.st_x(x.point::extensions.geometry)),
          percentile_cont(0.5) within group (order by extensions.st_y(x.point::extensions.geometry))
        ), 4326)::extensions.geography)::numeric),
        'check_ins', count(*),
        'people', count(distinct x.worker_id)
      ) end
      from (
        select i.point, i.worker_id from public.check_ins i
        where i.project_id = v_project.id and i.point is not null and v_project.site_point is not null
          and i.worker_id is distinct from v_change.proposed_by
          and i.review_status in ('none', 'accepted') and i.device_at >= private.app_now() - interval '14 days'
      ) x
    ),
    'ghanapost_gps', v_project.ghanapost_gps,
    'has_site_lead', v_project.site_lead_contract_id is not null,
    -- The site lead's last try couldn't reach 10 m, so the client may place the pin by hand (SR-26).
    'capture_failed', exists (
      select from public.site_pin_changes s
      where s.project_id = v_project.id and s.pin_version = v_project.pin_version and s.method = 'gps'
        and s.new_point is null and s.proposed_by is not null and s.rejected_by is null
    )
  );
end;
$$;

-- 18. end_contract(): the contract's open check-in stops at its end, and its photo window with it, so
-- no hours or photos run on after the contract (the owner's answer of 24 Nov 2026 takes captures
-- made before the end). A check-out made earlier, still on the phone, still moves it earlier.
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
  update public.check_ins i
     set out_kind = private.auto_check_out_kind(v_contract.working_days, v_contract.hours_end, i.device_at),
         out_device_at = least(i.photo_window_ends_at, greatest(i.device_at, v_contract.ended_at)),
         out_received_at = v_contract.ended_at,
         photo_window_ends_at = least(i.photo_window_ends_at, greatest(i.device_at, v_contract.ended_at))
   where i.contract_id = v_contract.id and i.out_kind is null;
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
