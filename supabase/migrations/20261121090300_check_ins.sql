-- Check-ins and check-outs, and the rules that judge a capture's place and times (P3 build sheet,
-- step 3; PLAN.md sections 5.10, 9.2 and 14; CEO-21, ENG-10, R3-1, R3-10, R3-19, R3-44, R3-50,
-- SR-13, SR-24, SR-25, SR-45; the owner's answers P3-2, P3-4 and P3-6 of 21 Nov 2026). Each time
-- rule is its own function returning its flag, so each has its own table of test vectors;
-- record_check_in combines them, and complete_photo will too.

-- 1. What the rules need that step 1's tables lack (ADDITIONS).

-- When the lenient first week starts (P3-2; SR-70): null means the start date of the first pilot
-- contract; the owner may set a date instead. Not public: the app reads its effect through the
-- overviews.
insert into public.settings (key, value) values
  ('lenient_week_start', 'null');

-- What each check-in was measured against: the pin's state and how it was placed, for the proof
-- strip's variants ("proposed", "placed by hand"; section 14). All null when there was no pin.
alter table public.check_ins
  add column pin_status public.site_pin_status,
  add column pin_method public.pin_method,
  add constraint check_ins_pin_check check (
    (pin_version is null) = (pin_status is null) and (pin_version is null) = (pin_method is null)
    and (pin_status is null or pin_status <> 'none')
  );

-- The phone model a check-in was taken on, for the fix-time rule and the lenient week's readout by
-- model (step 8). The organisation and the admin read it with the flags; the worker doesn't.
alter table public.capture_flags
  add column device_model text check (
    device_model is null or (device_model = btrim(device_model) and char_length(device_model) between 1 and 80 and device_model !~ '[[:cntrl:]]')
  );

-- 2. A capture's times (section 9.2): the phone's clock at capture and at upload, the server's
-- receive time, the location fix's own time, the phone's uptime at capture and at upload, and its
-- last server-time anchor (the server's time, the phone's clock and its uptime then).
create type private.capture_times as (
  device_at timestamptz,
  received_at timestamptz,
  fix_at timestamptz,
  uptime_ms_capture bigint,
  uptime_ms_upload bigint,
  device_at_upload timestamptz,
  anchor_server_at timestamptz,
  anchor_device_at timestamptz,
  anchor_uptime_ms bigint
);

-- 3. The time rules, one function each (section 9.2). Each answers true or false, never null.
-- Uptime never runs faster than real time and starts again at a restart, so it shows a clock that
-- went backwards; Android's uptime also skips deep sleep, so a clock ahead of uptime proves nothing.

-- Sent within 2 minutes of capture, by uptime, which a clock change can't move.
create function private.rule_sent_online(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p.uptime_ms_upload >= p.uptime_ms_capture and p.uptime_ms_upload - p.uptime_ms_capture <= 120000, false);
$$;

-- The phone's anchor holds for this capture: it has one, with no restart since. One from before a
-- restart counts as none (eng review).
create function private.rule_anchor_usable(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p.anchor_server_at is not null and p.uptime_ms_capture >= p.anchor_uptime_ms, false);
$$;

-- The clock check (R3-50): how far the phone's clock is from the server's, in seconds, positive when
-- fast. Sent online, its clock at upload against the receive time; sent later, the offset its
-- anchor recorded; with neither, unknown. Clipped to the column's range for a clock decades out.
create function private.rule_clock_skew_s(p private.capture_times)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when s.skew is not null then greatest(-2147483647, least(2147483647, round(s.skew)))::integer end
  from (select case
    when private.rule_sent_online(p) then extract(epoch from p.device_at_upload - p.received_at)
    when private.rule_anchor_usable(p) then extract(epoch from p.anchor_device_at - p.anchor_server_at)
  end as skew) s;
$$;

-- Held: the clock is more than 10 minutes out. Past 2 minutes the worker is only warned (section 14).
create function private.rule_clock_out(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(abs(private.rule_clock_skew_s(p)) > 600, false);
$$;

-- Held: the clock was set back since the anchor (eng review). With no restart since, the clock should
-- have moved forward at least as far as uptime did; held when it moved more than 2 minutes less.
create function private.rule_clock_set_back(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    private.rule_anchor_usable(p)
    and (p.uptime_ms_capture - p.anchor_uptime_ms) - extract(epoch from p.device_at - p.anchor_device_at) * 1000 > 120000,
    false
  );
$$;

-- Held: the fix's own time is more than 10 minutes from the phone's clock, on a phone model listed in
-- `fix_time_models` as giving the satellites' time. On other phones both come from one clock.
create function private.rule_fix_time(p private.capture_times, p_device_model text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    abs(extract(epoch from p.fix_at - p.device_at)) > 600
    and exists (
      select from jsonb_array_elements_text(private.setting('fix_time_models')) as m (model)
      where lower(btrim(m.model)) = lower(btrim(p_device_model))
    ),
    false
  );
$$;

-- Held: sent after its Ghana day, by the phone's clock (R3-10; every late capture is held, the
-- owner's answer P3-4).
create function private.rule_late(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce((p.device_at at time zone 'Africa/Accra')::date < (p.received_at at time zone 'Africa/Accra')::date, false);
$$;

-- Held: stamped more than 10 minutes after it was received (R3-1).
create function private.rule_future(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p.device_at - p.received_at > interval '10 minutes', false);
$$;

-- Held: sent within 2 minutes of capture, but stamped more than 10 minutes from its receive time.
create function private.rule_online_mismatch(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(private.rule_sent_online(p) and abs(extract(epoch from p.device_at - p.received_at)) > 600, false);
$$;

-- Held: with no restart between capture and upload, the clock moved forward more than 2 minutes less
-- than uptime did, so it was set back in between. After a restart the check can't run.
create function private.rule_clock_changed_offline(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p.uptime_ms_upload >= p.uptime_ms_capture
    and (p.uptime_ms_upload - p.uptime_ms_capture) - extract(epoch from p.device_at_upload - p.device_at) * 1000 > 120000,
    false
  );
$$;

-- Marked, not held: a restart since the anchor, and then a clock that moved forward between capture
-- and upload more than 2 minutes beyond uptime, the trace of a clock set back after a restart and
-- put right before sending (eng review). The phone sends the anchor it holds, and the server sees
-- the restart (uptime below the anchor's), then stores the anchor as none. Deep sleep makes some
-- honest captures look the same, which is why this only marks.
create function private.rule_clock_changed_after_restart(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p.anchor_server_at is not null and p.uptime_ms_capture < p.anchor_uptime_ms
    and p.uptime_ms_upload >= p.uptime_ms_capture
    and extract(epoch from p.device_at_upload - p.device_at) * 1000 - (p.uptime_ms_upload - p.uptime_ms_capture) > 120000,
    false
  );
$$;

-- Marked, not held: sent later with no anchor, or only one from before a restart (eng review).
create function private.rule_no_clock_anchor(p private.capture_times)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not private.rule_sent_online(p) and not private.rule_anchor_usable(p);
$$;

-- Held: the phone reported a test location. A phone that can't say raises nothing, and such a
-- check-in is never called mock-checked (R3-19).
create function private.rule_test_location(p_mocked boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_mocked, false);
$$;

-- The time rules' flags for one capture, in a fixed order. The last two only mark.
create function private.capture_time_flags(p private.capture_times, p_device_model text)
returns text[]
language sql
stable
set search_path = ''
as $$
  select array_remove(array[
    case when private.rule_clock_out(p) then 'clock_out' end,
    case when private.rule_clock_set_back(p) then 'clock_set_back' end,
    case when private.rule_fix_time(p, p_device_model) then 'fix_time' end,
    case when private.rule_late(p) then 'late' end,
    case when private.rule_future(p) then 'future' end,
    case when private.rule_online_mismatch(p) then 'online_mismatch' end,
    case when private.rule_clock_changed_offline(p) then 'clock_changed_offline' end,
    case when private.rule_clock_changed_after_restart(p) then 'clock_changed_after_restart' end,
    case when private.rule_no_clock_anchor(p) then 'no_clock_anchor' end
  ], null);
$$;

-- 4. Working hours, the lenient first week, the pin and consent.

-- The end of the contract's working hours on the capture's Ghana day, when the contract works that
-- day (bit 0 is Monday) and the capture came before the end; null otherwise. A check-in with none is
-- outside working hours: it's marked and gets the 12-hour limit (SR-25).
create function private.working_hours_end(p_working_days smallint, p_hours_end time, p_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case
    when (p_working_days & (1 << (extract(isodow from (p_at at time zone 'Africa/Accra'))::integer - 1))) <> 0
     and (p_at at time zone 'Africa/Accra')::time < p_hours_end
    then ((p_at at time zone 'Africa/Accra')::date + p_hours_end) at time zone 'Africa/Accra'
  end;
$$;

-- When a check-in's photo window ends and it checks out by itself (section 5.10; R3-44): at the end
-- of that day's working hours if it began before them, or 12 hours after it, whichever comes first.
create function private.check_in_window_end(p_working_days smallint, p_hours_end time, p_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select least(p_at + interval '12 hours', private.working_hours_end(p_working_days, p_hours_end, p_at));
$$;

create function private.auto_check_out_kind(p_working_days smallint, p_hours_end time, p_at timestamptz)
returns public.check_out_kind
language sql
immutable
set search_path = ''
as $$
  select (case when private.working_hours_end(p_working_days, p_hours_end, p_at) <= p_at + interval '12 hours'
               then 'auto_end_of_hours' else 'auto_12h' end)::public.check_out_kind;
$$;

-- The lenient first week's first day (P3-2): the owner's date in `lenient_week_start`, or else the
-- earliest start date of the pilot contracts that have become active.
create function private.lenient_week_start()
returns date
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (private.setting('lenient_week_start') #>> '{}')::date,
    (select min(c.start_date) from public.contracts c where c.origin = 'pilot_record' and c.activated_at is not null)
  );
$$;

-- Whether a Ghana date falls in the lenient first week, when distance and accuracy only label.
create function private.lenient_week_on(p_ghana_date date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(p_ghana_date >= s.first_day and p_ghana_date < s.first_day + (private.setting('lenient_week_days'))::integer, false)
  from (select private.lenient_week_start() as first_day) s;
$$;

-- How the project's pin at a version was placed: by GPS, or by hand on the map or from a GhanaPost
-- code (section 5.10). Every change at one version shares its method.
create function private.pin_method_of(p_project_id uuid, p_pin_version integer)
returns public.pin_method
language sql
stable
set search_path = ''
as $$
  select s.method from public.site_pin_changes s
  where s.project_id = p_project_id and s.pin_version = p_pin_version and s.new_point is not null
  order by s.created_at desc
  limit 1;
$$;

-- How far a pin placed by hand widens the geofence: its method's accuracy from `settings` (section
-- 5.10; P3-5). A GPS pin widens nothing.
create function private.pin_widening_m(p_method public.pin_method)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case p_method
    when 'map' then (private.setting('pin_accuracy_map_m'))::numeric
    when 'ghanapost' then (private.setting('pin_accuracy_ghanapost_m'))::numeric
    else 0
  end;
$$;

-- How far from the project's approximate point a check-in is "far from the site" (section 9.2;
-- SR-24; P3-6): 5 km from a town's or an area's centre, 1 km from a point placed by hand. In P3 the
-- approximate point always comes from a place.
create function private.far_from_site_limit_m(p_project public.projects)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case when p_project.place_id is not null then (private.setting('far_from_site_place_m'))::numeric
              else (private.setting('far_from_site_m'))::numeric end;
$$;

-- Whether a person's consent of a kind holds (section 4.1).
create function private.has_consent(p_profile_id uuid, p_kind public.consent_kind)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select from public.consents c where c.profile_id = p_profile_id and c.kind = p_kind and c.withdrawn_at is null);
$$;

-- What the check-in screen shows the worker (section 14's outcome table): the record, and notices
-- naming only the causes they can fix (the clock, accuracy, distance, a test location) and a late
-- send ("Sent after its day", P3-4). A hold for any other cause gets only `held` ("It will be checked
-- before it counts."), so the flags themselves stay with the organisation and the admin (ENG-2).
create function private.check_in_card(p_id uuid)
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
language sql
stable
set search_path = ''
as $$
  select
    i.id, i.contract_id, i.project_id, i.device_at, i.received_at, i.ghana_date,
    i.accuracy_m, i.distance_m, i.pin_version, i.pin_status, i.pin_method,
    i.passed, i.review_status, i.photo_window_ends_at,
    i.out_kind, i.out_device_at, i.out_received_at,
    array_remove(array[
      case when abs(f.clock_skew_s) > 600 then 'clock_out' when abs(f.clock_skew_s) > 120 then 'clock_warning' end,
      case when 'poor_accuracy' = any (r.reasons) then 'poor_accuracy' end,
      case when 'outside_geofence' = any (r.reasons) then 'outside_geofence' end,
      case when 'far_from_site' = any (r.reasons) then 'far_from_site' end,
      case when 'test_location' = any (r.reasons) then 'test_location' end,
      case when 'late' = any (r.reasons) then 'late' end,
      case when r.reasons is not null
            and not r.reasons && array['clock_out', 'poor_accuracy', 'outside_geofence', 'far_from_site', 'test_location', 'late']
           then 'held' end
    ], null),
    case when abs(f.clock_skew_s) > 120 then round(abs(f.clock_skew_s) / 60.0)::integer end
  from public.check_ins i
  left join public.capture_flags f on f.subject = 'check_in' and f.subject_id = i.id
  left join public.review_items r on r.subject = 'check_in' and r.check_in_id = i.id
  where i.id = p_id;
$$;

-- 5. record_check_in (sections 5.10 and 9.2). The phone makes the id, so a retry with the same id,
-- person and capture returns the stored check-in (section 3). It passes on distance within the
-- confirmed pin's geofence (wider for a pin placed by hand), accuracy within the project's limit, no
-- test location and no time flag. Before the pin is confirmed, distance to the proposed pin is only
-- recorded, and one far from the project's area is held (SR-24; P3-6). In the lenient first week
-- distance and accuracy only label, against its own limits (P3-2). Outside working hours is marked,
-- with the 12-hour limit, and never held (SR-25). A hold opens the review item and tells the worker.
create function public.record_check_in(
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
  select i.* into v_open from public.check_ins i where i.contract_id = v_contract.id and i.out_kind is null;
  if found then
    perform private.wfp_refuse('check_in_open', 409, jsonb_build_object('check_in_id', v_open.id, 'device_at', v_open.device_at));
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
    anchor_server_at, anchor_device_at, anchor_uptime_ms, photo_window_ends_at, ghana_date, passed, review_status, payload_hash
  ) values (
    p_id, v_contract.id, v_profile.id, v_project.id, p_device_at, v_now, p_fix_at, v_point, v_accuracy, p_mocked,
    v_distance, v_pin_version, v_pin_status, v_pin_method, p_uptime_ms_capture, p_uptime_ms_upload, p_device_at_upload,
    case when v_restarted then null else p_anchor_server_at end,
    case when v_restarted then null else p_anchor_device_at end,
    case when v_restarted then null else p_anchor_uptime_ms end,
    private.check_in_window_end(v_contract.working_days, v_contract.hours_end, p_device_at), v_ghana_date,
    cardinality(v_holds) = 0, (case when cardinality(v_holds) = 0 then 'none' else 'held' end)::public.capture_review_status, v_hash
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

-- 6. record_check_out (section 5.10; SR-13): a check-out by hand, judged by when it was captured. A
-- check-out can't come after it was received, so a clock set forward gains nothing. Captured at or
-- after the window's end, it finds the automatic check-out there first; captured before a recorded
-- check-out, automatic or by hand, it replaces it, so an offline one that arrives after the
-- automatic one still counts. It creates no row of its own, so its id goes in `command_log`, and a
-- retry answers with the check-in as it is now.
create function public.record_check_out(p_id uuid, p_command_id uuid, p_device_at timestamptz)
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
  v_payload jsonb := jsonb_build_object('check_in', p_id, 'device_at', extract(epoch from p_device_at));
  v_now timestamptz := private.app_now();
  v_profile public.profiles;
  v_check_in public.check_ins;
  v_contract public.contracts;
  v_out timestamptz;
begin
  if private.command_replay(p_command_id, 'record_check_out', v_payload) is not null then
    return query select * from private.check_in_card(p_id);
    return;
  end if;
  select * into v_profile from private.lock_my_active_profile();
  select i.* into v_check_in from public.check_ins i where i.id = p_id and i.worker_id = v_profile.id;
  if not found then
    perform private.wfp_refuse('check_in_missing', 404);
  end if;
  -- Lock order (ENG-4): the contract, then its check-in.
  select c.* into v_contract from public.contracts c where c.id = v_check_in.contract_id for update;
  select i.* into v_check_in from public.check_ins i where i.id = p_id for update;
  if p_device_at is null or p_device_at < v_check_in.device_at or abs(extract(epoch from p_device_at - v_now)) > 31536000 then
    perform private.wfp_refuse('capture_invalid', 400);
  end if;
  v_out := least(p_device_at, v_now);

  if v_check_in.out_kind is null and v_out >= v_check_in.photo_window_ends_at then
    update public.check_ins i
       set out_kind = private.auto_check_out_kind(v_contract.working_days, v_contract.hours_end, v_check_in.device_at),
           out_device_at = v_check_in.photo_window_ends_at, out_received_at = v_now
     where i.id = p_id;
  elsif v_check_in.out_kind is null or v_out < v_check_in.out_device_at then
    update public.check_ins i set out_kind = 'manual', out_device_at = v_out, out_received_at = v_now where i.id = p_id;
  end if;

  perform private.command_record(p_command_id, 'record_check_out', v_payload,
    (select to_jsonb(c) from private.check_in_card(p_id) c));
  return query select * from private.check_in_card(p_id);
end;
$$;

-- 7. Grants by name.
grant execute on function public.record_check_in(
  uuid, uuid, timestamptz, timestamptz, double precision, double precision, numeric, boolean, bigint, bigint, timestamptz,
  timestamptz, timestamptz, bigint, text
) to authenticated;
grant execute on function public.record_check_out(uuid, uuid, timestamptz) to authenticated;
