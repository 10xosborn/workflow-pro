-- P3, step 6 (found while building the phone's check-in): check-ins that arrive after their day.
--
-- record_check_in refused any check-in while another on the contract was open, and left closing a
-- check-in at the end of its window to checkins_autoclose, every 5 minutes. A crew member offline
-- for a day sends Monday's check-in and Tuesday's together: Monday's went in open, its window long
-- ended, and Tuesday's was refused ("check_in_open") a second later, to the "Not accepted" list.
-- Now:
-- - an open check-in whose window has ended is closed first, as the job would close it, and
-- - a check-in whose own window ended before it arrived is recorded with its automatic check-out at
--   once, so it's never open: an open one doesn't refuse it, and it doesn't refuse the next.
-- A check-out by hand captured earlier still replaces the automatic one when it arrives
-- (record_check_out), as before.

-- record_check_in, as 20261121090300_check_ins.sql defines it (sections 5.10 and 9.2), with the
-- two changes above. Its signature and grants are unchanged.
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
  if v_contract.status <> 'active' then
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
  if private.lenient_week_on(v_ghana_date) then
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
