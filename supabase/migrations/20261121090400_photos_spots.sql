-- Site photos and photo spots (P3 build sheet, step 3; PLAN.md sections 5.10, 9.3 and 11; ENG-11,
-- SR-14, SR-38, SR-74). A photo is begun, uploaded to the private site-photos bucket, and completed
-- once Storage holds a file of the size and type it was begun with; the time rules judge it then.
-- The site lead proposes spots and their reference photos during their own open check-in; the
-- client approves, rejects and retires spots and approves or rejects a re-base.

-- 1. The bucket and what the spots need.

-- Private, JPEG only, up to 1 MB (section 4's storage buckets). Step 4 adds who may upload and read
-- (section 8); until then no one can through the API.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-photos', 'site-photos', false, 1048576, array['image/jpeg']);

-- Why a reference was rejected, for the site lead's screen (an ADDITION, like photo_spots.reason),
-- and at most one reference waiting for the client per spot.
alter table public.photo_spot_references
  add column reason text check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 500 and reason !~ '[[:cntrl:]]')),
  add constraint photo_spot_references_rejected_check check (status <> 'rejected' or reason is not null);
create unique index photo_spot_references_one_proposed_idx on public.photo_spot_references (spot_id) where status = 'proposed';

-- 2. Helpers.

-- Three earlier helpers can refuse, which makes them volatile; plpgsql_check flags their marks.
alter function private.point_of(double precision, double precision) volatile;
alter function private.reason_of(text) volatile;
alter function private.place_point(uuid) volatile;

-- A photo's capture values as the phone sends them: sizes within the bucket's limits, a SHA-256 in
-- hex, a clock within a year of the server's, the anchor whole or absent, and a one-line caption.
create function private.check_photo_capture(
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
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_device_at is null or p_uptime_ms_capture is null or p_uptime_ms_capture < 0
     or abs(extract(epoch from p_device_at - private.app_now())) > 31536000
     or (p_anchor_server_at is null) <> (p_anchor_device_at is null)
     or (p_anchor_server_at is null) <> (p_anchor_uptime_ms is null)
     or p_anchor_uptime_ms < 0 or p_anchor_server_at > private.app_now()
     or abs(extract(epoch from p_anchor_device_at - p_anchor_server_at)) > 31536000
     or p_bytes is null or p_bytes not between 1 and 1048576
     or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_width is null or p_width not between 1 and 4096 or p_height is null or p_height not between 1 and 4096
     or (p_caption is not null and (btrim(p_caption) = '' or char_length(btrim(p_caption)) > 200 or p_caption ~ '[[:cntrl:]]')) then
    perform private.wfp_refuse('capture_invalid', 400);
  end if;
end;
$$;

-- When a check-in's photos may be taken, by capture time (section 9.3): from the check-in until its
-- check-out, the end of that day's working hours or 12 hours, whichever comes first.
create function private.photo_window_open(p_check_in public.check_ins, p_device_at timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_device_at >= p_check_in.device_at and p_device_at < least(p_check_in.photo_window_ends_at, p_check_in.out_device_at), false);
$$;

-- A photo's time flags (SR-38): section 9.2's rules, plus a clock set back since its check-in, which
-- would let a photo taken after the window claim a time inside it (section 9.3: the photo's time is
-- checked against its check-in's capture and the phone's uptime). The check-in serves as an anchor
-- of the phone's own clock and uptime.
create function private.photo_time_flags(p_photo public.photos, p_check_in public.check_ins, p_received_at timestamptz)
returns text[]
language sql
stable
set search_path = ''
as $$
  select private.capture_time_flags(t, null)
    || case when not 'clock_set_back' = any (private.capture_time_flags(t, null)) and private.rule_clock_set_back(
              row(p_photo.device_at, p_received_at, null, p_photo.uptime_ms_capture, p_photo.uptime_ms_upload, p_photo.device_at_upload,
                  p_check_in.received_at, p_check_in.device_at, p_check_in.uptime_ms_capture)::private.capture_times)
            then array['clock_set_back'] else '{}'::text[] end
  from (select row(p_photo.device_at, p_received_at, null, p_photo.uptime_ms_capture, p_photo.uptime_ms_upload, p_photo.device_at_upload,
                   p_photo.anchor_server_at, p_photo.anchor_device_at, p_photo.anchor_uptime_ms)::private.capture_times as t) s;
$$;

-- What the camera and the sending queue show the worker for a photo: the record, its upload and
-- review state, and notices as for a check-in (a late send, the clock; any other hold only `held`).
create function private.photo_card(p_id uuid)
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
language sql
stable
set search_path = ''
as $$
  select
    f.id, f.check_in_id, f.contract_id, f.project_id, f.spot_id, f.is_reference, f.storage_path, f.bytes,
    f.device_at, f.received_at, f.ghana_date, f.caption, f.upload_status, f.review_status,
    array_remove(array[
      case when abs(c.clock_skew_s) > 600 then 'clock_out' when abs(c.clock_skew_s) > 120 then 'clock_warning' end,
      case when 'late' = any (c.flags) then 'late' end,
      case when f.review_status = 'held' and not ('late' = any (c.flags) or coalesce(abs(c.clock_skew_s) > 600, false)) then 'held' end
    ], null),
    case when abs(c.clock_skew_s) > 120 then round(abs(c.clock_skew_s) / 60.0)::integer end
  from public.photos f
  left join public.capture_flags c on c.subject = 'photo' and c.subject_id = f.id
  where f.id = p_id;
$$;

-- The site lead of a project: the worker holding its site-lead contract.
create function private.site_lead_of(p_project public.projects)
returns uuid
language sql
stable
set search_path = ''
as $$
  select c.worker_id from public.contracts c where c.id = p_project.site_lead_contract_id;
$$;

-- A spot, with its project locked for the organisation's owner or admin (section 3's lock order: the
-- project, then the spot).
create function private.lock_spot_for_approver(p_spot_id uuid)
returns public.photo_spots
language plpgsql
set search_path = ''
as $$
declare
  v_spot public.photo_spots;
begin
  select s.* into v_spot from public.photo_spots s where s.id = p_spot_id;
  if not found then
    perform private.wfp_refuse('spot_missing', 404);
  end if;
  perform private.lock_project_for_approver(v_spot.project_id);
  select s.* into v_spot from public.photo_spots s where s.id = p_spot_id for update;
  return v_spot;
end;
$$;

-- 3. Crew photos (section 9.3). begin_photo checks the check-in's window by capture time, the live
-- spot and the contract, and gives the file's path, `<contract>/<photo>.jpg` in site-photos. The
-- phone makes the id, so a retry with the same capture returns the stored photo (section 3).
create function public.begin_photo(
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
  if v_contract.status <> 'active' then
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

-- complete_photo: Storage holds the file at the photo's path, uploaded by its worker, with the size
-- and type the photo was begun with, or `photo_object_mismatch` (ENG-11); Postgres never sees the
-- bytes, so the SHA-256 is checked where they're read (section 9.3). Then the receive time is set
-- and the time rules judge the photo (SR-38). A crew photo of a held check-in is held with it, under
-- its review item; one flagged on its own gets its own. A completed reference photo goes to the
-- client to approve. Completing a completed photo answers again.
create function public.complete_photo(p_id uuid, p_uptime_ms_upload bigint, p_device_at_upload timestamptz)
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
  if not v_photo.is_reference and (v_check_in.review_status = 'held' or cardinality(v_holds) > 0) then
    v_status := 'held'::public.capture_review_status;
  end if;

  update public.photos f
     set received_at = v_now, completed_at = v_now, upload_status = 'complete', uptime_ms_upload = p_uptime_ms_upload,
         device_at_upload = p_device_at_upload, review_status = v_status
   where f.id = p_id;
  insert into public.capture_flags (subject, subject_id, flags, clock_skew_s)
  values ('photo', p_id, v_flags, private.rule_clock_skew_s(
    row(v_photo.device_at, v_now, null, v_photo.uptime_ms_capture, p_uptime_ms_upload, p_device_at_upload,
        v_photo.anchor_server_at, v_photo.anchor_device_at, v_photo.anchor_uptime_ms)::private.capture_times));

  if not v_photo.is_reference and cardinality(v_holds) > 0 and v_check_in.review_status <> 'held' then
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

-- 4. Spots (section 5.10; SR-74). The site lead proposes one during their own open check-in, with a
-- name; its reference photo follows through begin_reference_photo.
create function public.propose_photo_spot(p_id uuid, p_project_id uuid, p_name text)
returns public.photo_spots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(p_name);
  v_spot public.photo_spots;
  v_project public.projects;
begin
  if p_id is null then
    perform private.wfp_refuse('command_id_required', 400);
  end if;
  select s.* into v_spot from public.photo_spots s where s.id = p_id;
  if found then
    if v_spot.proposed_by = auth.uid() and v_spot.project_id = p_project_id and v_spot.name = v_name then
      return v_spot;
    end if;
    perform private.wfp_refuse('command_id_reused', 409);
  end if;
  v_project := private.lock_project_for_site_lead(p_project_id);
  if v_name is null or v_name = '' or char_length(v_name) > 60 or v_name ~ '[[:cntrl:]]' then
    perform private.wfp_refuse('spot_name_invalid', 400);
  end if;
  if exists (select from public.photo_spots s where s.project_id = v_project.id and lower(s.name) = lower(v_name) and s.status in ('proposed', 'live')) then
    perform private.wfp_refuse('spot_name_taken', 409);
  end if;
  insert into public.photo_spots (id, project_id, name, proposed_by, sort)
  values (p_id, v_project.id, v_name, auth.uid(),
          coalesce((select max(s.sort) + 1 from public.photo_spots s where s.project_id = v_project.id), 0))
  returning * into v_spot;
  return v_spot;
end;
$$;

-- The spot's reference photo, by its site lead during their own open check-in, for a proposed spot
-- or to re-base a live one (sections 5.10 and 9.3): a path under the project's spot folder, which
-- every worker on the project can read (SR-14). One reference waits for the client at a time.
create function public.begin_reference_photo(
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

-- The client approves a proposed spot once its reference photo is uploaded: the spot goes live and
-- the reference becomes current (section 5.10). `p_expected_status` is the state the screen showed.
create function public.approve_photo_spot(p_id uuid, p_expected_status public.photo_spot_status, p_command_id uuid)
returns public.photo_spots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('spot', p_id, 'expected', p_expected_status);
  v_replay jsonb;
  v_spot public.photo_spots;
  v_reference public.photo_spot_references;
  v_recipient uuid;
begin
  v_replay := private.command_replay(p_command_id, 'approve_photo_spot', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.photo_spots, v_replay);
  end if;
  v_spot := private.lock_spot_for_approver(p_id);
  if v_spot.status is distinct from p_expected_status then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('status', v_spot.status));
  end if;
  if not private.allows('photo_spot', v_spot.status::text, 'approve_photo_spot') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_spot.status));
  end if;
  select r.* into v_reference from public.photo_spot_references r where r.spot_id = v_spot.id and r.status = 'proposed' for update;
  if not found or not exists (select from public.photos f where f.id = v_reference.photo_id and f.upload_status = 'complete') then
    perform private.wfp_refuse('reference_not_uploaded', 409);
  end if;
  update public.photo_spot_references r set status = 'approved', valid_from = private.app_now(), approved_by = auth.uid()
   where r.id = v_reference.id;
  update public.photo_spots s set status = 'live', approved_by = auth.uid(), current_reference_id = v_reference.id, reason = null
   where s.id = v_spot.id
  returning * into v_spot;
  for v_recipient in
    select r from private.project_client_org(v_spot.project_id) r
    union select r from private.project_workers(v_spot.project_id) r
    except select auth.uid()
  loop
    perform private.notify(v_recipient, 'photo_spot.live', 'photo_spot.live:' || v_spot.id || ':' || v_recipient,
      jsonb_build_object('project_id', v_spot.project_id, 'spot_id', v_spot.id));
  end loop;
  perform private.command_record(p_command_id, 'approve_photo_spot', v_payload, to_jsonb(v_spot));
  return v_spot;
end;
$$;

-- The client rejects a proposed spot with a reason; the row and its photo are kept, and the site
-- lead is told (section 5.10).
create function public.reject_photo_spot(p_id uuid, p_expected_status public.photo_spot_status, p_command_id uuid, p_reason text)
returns public.photo_spots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('spot', p_id, 'expected', p_expected_status, 'reason', p_reason);
  v_replay jsonb;
  v_spot public.photo_spots;
  v_reason text;
begin
  v_replay := private.command_replay(p_command_id, 'reject_photo_spot', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.photo_spots, v_replay);
  end if;
  v_spot := private.lock_spot_for_approver(p_id);
  if v_spot.status is distinct from p_expected_status then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('status', v_spot.status));
  end if;
  if not private.allows('photo_spot', v_spot.status::text, 'reject_photo_spot') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_spot.status));
  end if;
  v_reason := private.reason_of(p_reason);
  update public.photo_spot_references r set status = 'rejected', reason = v_reason where r.spot_id = v_spot.id and r.status = 'proposed';
  update public.photo_spots s set status = 'rejected', reason = v_reason where s.id = v_spot.id returning * into v_spot;
  perform private.notify(v_spot.proposed_by, 'photo_spot.rejected', 'photo_spot.rejected:' || v_spot.id,
    jsonb_build_object('project_id', v_spot.project_id, 'spot_id', v_spot.id));
  perform private.command_record(p_command_id, 'reject_photo_spot', v_payload, to_jsonb(v_spot));
  return v_spot;
end;
$$;

-- The client retires a live spot, with or without a reason; its photos and references stay, and the
-- project's workers are told (section 5.10).
create function public.retire_photo_spot(p_id uuid, p_expected_status public.photo_spot_status, p_command_id uuid, p_reason text)
returns public.photo_spots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('spot', p_id, 'expected', p_expected_status, 'reason', p_reason);
  v_replay jsonb;
  v_spot public.photo_spots;
  v_reason text;
  v_recipient uuid;
begin
  v_replay := private.command_replay(p_command_id, 'retire_photo_spot', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.photo_spots, v_replay);
  end if;
  v_spot := private.lock_spot_for_approver(p_id);
  if v_spot.status is distinct from p_expected_status then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('status', v_spot.status));
  end if;
  if not private.allows('photo_spot', v_spot.status::text, 'retire_photo_spot') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_spot.status));
  end if;
  if p_reason is not null then
    v_reason := private.reason_of(p_reason);
  end if;
  -- A re-base still waiting stays as it was: no reference of a retired spot can be approved.
  update public.photo_spots s set status = 'retired', reason = v_reason where s.id = v_spot.id returning * into v_spot;
  for v_recipient in
    select r from private.project_client_org(v_spot.project_id) r
    union select r from private.project_workers(v_spot.project_id) r
    except select auth.uid()
  loop
    perform private.notify(v_recipient, 'photo_spot.retired', 'photo_spot.retired:' || v_spot.id || ':' || v_recipient,
      jsonb_build_object('project_id', v_spot.project_id, 'spot_id', v_spot.id));
  end loop;
  perform private.command_record(p_command_id, 'retire_photo_spot', v_payload, to_jsonb(v_spot));
  return v_spot;
end;
$$;

-- A re-base: the client approves a live spot's new reference, which closes the old one's `valid_to`
-- and becomes current, or rejects it with a reason (section 5.10). The subject's card is the spot.
create function public.approve_spot_reference(p_id uuid, p_expected_status public.spot_reference_status, p_command_id uuid)
returns public.photo_spots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('reference', p_id, 'expected', p_expected_status);
  v_replay jsonb;
  v_reference public.photo_spot_references;
  v_spot public.photo_spots;
  v_now timestamptz := private.app_now();
  v_recipient uuid;
begin
  v_replay := private.command_replay(p_command_id, 'approve_spot_reference', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.photo_spots, v_replay);
  end if;
  select r.* into v_reference from public.photo_spot_references r where r.id = p_id;
  if not found then
    perform private.wfp_refuse('spot_missing', 404);
  end if;
  v_spot := private.lock_spot_for_approver(v_reference.spot_id);
  select r.* into v_reference from public.photo_spot_references r where r.id = p_id for update;
  if v_reference.status is distinct from p_expected_status then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('status', v_reference.status));
  end if;
  -- A new spot's first reference is approved with the spot (approve_photo_spot); this is a re-base.
  if v_spot.status <> 'live' or not private.allows('spot_reference', v_reference.status::text, 'approve_spot_reference') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_reference.status, 'spot_status', v_spot.status));
  end if;
  if not exists (select from public.photos f where f.id = v_reference.photo_id and f.upload_status = 'complete') then
    perform private.wfp_refuse('reference_not_uploaded', 409);
  end if;
  update public.photo_spot_references r set valid_to = v_now where r.id = v_spot.current_reference_id;
  update public.photo_spot_references r set status = 'approved', valid_from = v_now, approved_by = auth.uid() where r.id = v_reference.id;
  update public.photo_spots s set current_reference_id = v_reference.id where s.id = v_spot.id returning * into v_spot;
  for v_recipient in
    select r from private.project_client_org(v_spot.project_id) r
    union select r from private.project_workers(v_spot.project_id) r
    except select auth.uid()
  loop
    perform private.notify(v_recipient, 'photo_spot.rebased', 'photo_spot.rebased:' || v_reference.id || ':' || v_recipient,
      jsonb_build_object('project_id', v_spot.project_id, 'spot_id', v_spot.id));
  end loop;
  perform private.command_record(p_command_id, 'approve_spot_reference', v_payload, to_jsonb(v_spot));
  return v_spot;
end;
$$;

create function public.reject_spot_reference(p_id uuid, p_expected_status public.spot_reference_status, p_command_id uuid, p_reason text)
returns public.photo_spots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('reference', p_id, 'expected', p_expected_status, 'reason', p_reason);
  v_replay jsonb;
  v_reference public.photo_spot_references;
  v_spot public.photo_spots;
  v_reason text;
  v_taker uuid;
begin
  v_replay := private.command_replay(p_command_id, 'reject_spot_reference', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.photo_spots, v_replay);
  end if;
  select r.* into v_reference from public.photo_spot_references r where r.id = p_id;
  if not found then
    perform private.wfp_refuse('spot_missing', 404);
  end if;
  v_spot := private.lock_spot_for_approver(v_reference.spot_id);
  select r.* into v_reference from public.photo_spot_references r where r.id = p_id for update;
  if v_reference.status is distinct from p_expected_status then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('status', v_reference.status));
  end if;
  if v_spot.status <> 'live' or not private.allows('spot_reference', v_reference.status::text, 'reject_spot_reference') then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_reference.status, 'spot_status', v_spot.status));
  end if;
  v_reason := private.reason_of(p_reason);
  update public.photo_spot_references r set status = 'rejected', reason = v_reason where r.id = v_reference.id;
  select c.worker_id into v_taker from public.photos f join public.contracts c on c.id = f.contract_id where f.id = v_reference.photo_id;
  perform private.notify(v_taker, 'photo_spot.rejected', 'photo_spot.rejected:' || v_reference.id,
    jsonb_build_object('project_id', v_spot.project_id, 'spot_id', v_spot.id));
  perform private.command_record(p_command_id, 'reject_spot_reference', v_payload, to_jsonb(v_spot));
  return v_spot;
end;
$$;

-- 5. Grants by name.
grant execute on function public.begin_photo(
  uuid, uuid, uuid, timestamptz, bigint, timestamptz, timestamptz, bigint, integer, text, smallint, smallint, text
) to authenticated;
grant execute on function public.complete_photo(uuid, bigint, timestamptz) to authenticated;
grant execute on function public.propose_photo_spot(uuid, uuid, text) to authenticated;
grant execute on function public.begin_reference_photo(
  uuid, uuid, timestamptz, bigint, timestamptz, timestamptz, bigint, integer, text, smallint, smallint
) to authenticated;
grant execute on function public.approve_photo_spot(uuid, public.photo_spot_status, uuid) to authenticated;
grant execute on function public.reject_photo_spot(uuid, public.photo_spot_status, uuid, text) to authenticated;
grant execute on function public.retire_photo_spot(uuid, public.photo_spot_status, uuid, text) to authenticated;
grant execute on function public.approve_spot_reference(uuid, public.spot_reference_status, uuid) to authenticated;
grant execute on function public.reject_spot_reference(uuid, public.spot_reference_status, uuid, text) to authenticated;
