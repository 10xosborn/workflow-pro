-- One read per busy screen (P3 build sheet, step 3; PLAN.md sections 3, 9.4 and 14; CEO-21): the
-- client's project screen reads project_overview() and the worker's active contract reads
-- contract_overview(), each gathering in SQL what its screen shows. They return storage paths, which
-- the app signs in one batch. Neither returns phone numbers or notes (OPEN-2), and
-- contract_overview() returns no capture flags (ENG-2). Check-ins and photos count when they passed
-- or were accepted in review; held ones are being checked; kept flagged ones don't count; rejected
-- photos are hidden from the client (section 9.4).

-- Section 4's index for project_overview, which reads a project's photos for one day; it leads with
-- the project, so it also serves the foreign key.
drop index public.photos_project_id_idx;
create index photos_project_date_idx on public.photos (project_id, ghana_date);

-- 1. Scheduled days (section 9.4, subject to P-26: site-closed days and holidays marked worked wait
-- for its answer).

-- Whether a contract works a Ghana date: it had become active and started by then and hadn't ended,
-- the date is one of its working days (bit 0 is Monday), and it isn't a public holiday.
create function private.contract_works_on(p_contract public.contracts, p_day date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    p_contract.activated_at is not null
    and p_day >= p_contract.start_date
    and (p_contract.ended_at is null or p_day <= (p_contract.ended_at at time zone 'Africa/Accra')::date)
    and (p_contract.working_days & (1 << (extract(isodow from p_day)::integer - 1))) <> 0
    and not exists (select from public.public_holidays h where h.day = p_day),
    false
  );
$$;

-- A project's scheduled day: any of its contracts works it.
create function private.project_works_on(p_project_id uuid, p_day date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select from public.contracts c where c.project_id = p_project_id and private.contract_works_on(c, p_day));
$$;

-- A contract's next working day after a date, within 60 days ("Next working day Mon 2 Nov").
create function private.next_working_day(p_contract public.contracts, p_after date)
returns date
language sql
stable
set search_path = ''
as $$
  select min(p_after + g.n) from generate_series(1, 60) as g (n) where private.contract_works_on(p_contract, p_after + g.n);
$$;

-- What a crew member is known as on the project: the name the client gave their crew record, else
-- their own.
create function private.crew_name(p_contract public.contracts)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select i.name_given from public.crew_invites i where i.id = p_contract.crew_invite_id),
    (select pr.full_name from public.profiles pr where pr.id = p_contract.worker_id)
  );
$$;

-- A photo for the client's overview: its path and times, how it stands, and the check-in it inherits
-- its place from, for the proof strip ("during the 07:12 check-in · 31 m from the site pin · ±12 m",
-- and "pin moved on Thu 29 Oct" once a later pin replaced the one it was measured against; section 14).
create function private.overview_photo(p_photo public.photos)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'photo_id', p_photo.id,
    'path', p_photo.storage_path,
    'device_at', p_photo.device_at,
    'received_at', p_photo.received_at,
    'caption', p_photo.caption,
    'state', case when p_photo.review_status in ('none', 'accepted') then 'counts' when p_photo.review_status = 'held' then 'held' else 'doesnt_count' end,
    'reviewed', p_photo.review_status = 'accepted',
    'worker_name', (select private.crew_name(c) from public.contracts c where c.id = p_photo.contract_id),
    'check_in', (
      select jsonb_build_object(
        'device_at', i.device_at, 'distance_m', i.distance_m, 'accuracy_m', i.accuracy_m, 'pin_status', i.pin_status,
        'pin_method', i.pin_method,
        'pin_moved_on', (
          select min((m.created_at at time zone 'Africa/Accra')::date) from public.site_pin_changes m
          where m.project_id = i.project_id and m.pin_version > i.pin_version and m.new_point is not null
        )
      )
      from public.check_ins i where i.id = p_photo.check_in_id
    )
  );
$$;

-- A spot's current reference photo.
create function private.spot_reference(p_spot public.photo_spots)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('photo_id', f.id, 'path', f.storage_path, 'valid_from', r.valid_from)
  from public.photo_spot_references r join public.photos f on f.id = r.photo_id
  where r.id = p_spot.current_reference_id;
$$;

-- 2. The client's project screen (section 14): the day it shows, setup, what waits for the client,
-- who's on site, photos by spot and this week's days.
--
-- With no date given, the day is today once the earliest of today's working hours has begun, and
-- before then the last scheduled day of the past fortnight ("Last working day · Mon 26 Oct"),
-- or today when there's none. Read by the project's organisation, in any role, and the admin.
create function public.project_overview(p_project_id uuid, p_ghana_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_now timestamptz := private.app_now();
  v_today date := (private.app_now() at time zone 'Africa/Accra')::date;
  v_day date := p_ghana_date;
  v_kind text := 'chosen';
  v_starts time;
  v_week_start date;
  v_live_spots bigint;
begin
  select p.* into v_project from public.projects p
   where p.id = p_project_id and (p.id in (select private.my_org_project_ids()) or private.auth_is_admin());
  if not found then
    perform private.wfp_refuse('project_missing', 404);
  end if;
  if v_day is null then
    v_kind := 'today';
    v_day := v_today;
    select min(c.hours_start) into v_starts from public.contracts c
     where c.project_id = v_project.id and private.contract_works_on(c, v_today);
    if v_starts is null or (v_now at time zone 'Africa/Accra')::time < v_starts then
      select max(v_today - g.n) into v_day from generate_series(1, 14) as g (n) where private.project_works_on(v_project.id, v_today - g.n);
      if v_day is null then
        v_day := v_today;
      else
        v_kind := 'last_working_day';
      end if;
    end if;
  end if;
  v_week_start := v_day - (extract(isodow from v_day)::integer - 1);
  select count(*) into v_live_spots from public.photo_spots s where s.project_id = v_project.id and s.status = 'live';

  return jsonb_build_object(
    'project', jsonb_build_object(
      'id', v_project.id, 'name', v_project.name, 'status', v_project.status, 'is_pilot', v_project.is_pilot,
      'site_pin_status', v_project.site_pin_status, 'pin_version', v_project.pin_version,
      'site_lead_contract_id', v_project.site_lead_contract_id
    ),
    'today', v_today,
    'day', v_day,
    'day_kind', v_kind,
    'work_starts_at', (select min(c.hours_start) from public.contracts c where c.project_id = v_project.id and private.contract_works_on(c, v_day)),
    'setup', jsonb_build_object(
      'has_site_lead', v_project.site_lead_contract_id is not null,
      'live_spots', v_live_spots,
      'any_check_in', exists (select from public.check_ins i where i.project_id = v_project.id)
    ),
    'waiting', jsonb_build_object(
      'pin_proposed', v_project.site_pin_status = 'proposed',
      'spots', coalesce((
        select jsonb_agg(jsonb_build_object('spot_id', s.id, 'name', s.name, 'reference_id', r.id, 'rebase', s.status = 'live')
                         order by s.sort, s.created_at)
        from public.photo_spots s
        join public.photo_spot_references r on r.spot_id = s.id and r.status = 'proposed'
        join public.photos f on f.id = r.photo_id and f.upload_status = 'complete'
        where s.project_id = v_project.id and s.status in ('proposed', 'live')
      ), '[]'::jsonb)
    ),
    -- Who's on site that day: "In since 07:05", "Checked out 16:30", "Being checked", "Far from the
    -- site", "Outside working hours", "Not scheduled today" or "Not in yet".
    'crew', coalesce((
      select jsonb_agg(jsonb_build_object(
        'contract_id', c.id,
        'name', private.crew_name(c),
        'trade_key', t.glyph_key,
        'is_site_lead', c.id = v_project.site_lead_contract_id,
        'scheduled', private.contract_works_on(c, v_day),
        'state', case
          when d.counting > 0 and d.counting_open then 'in'
          when d.counting > 0 then 'out'
          when d.held > 0 then 'held'
          when private.contract_works_on(c, v_day) then 'not_in'
          else 'not_scheduled'
        end,
        'in_since', d.first_at,
        'out_at', case when not d.any_open then d.last_out end,
        'far_from_site', coalesce(d.far, false),
        'outside_working_hours', coalesce(d.outside, false)
      ) order by c.activated_at, c.id)
      from public.contracts c
      join public.trades t on t.id = c.trade_id
      cross join lateral (
        select
          count(*) filter (where i.review_status in ('none', 'accepted')) as counting,
          count(*) filter (where i.review_status = 'held') as held,
          coalesce(bool_or(i.out_kind is null and i.review_status in ('none', 'accepted')), false) as counting_open,
          coalesce(bool_or(i.out_kind is null), false) as any_open,
          min(i.device_at) filter (where i.review_status in ('none', 'accepted', 'held')) as first_at,
          max(i.out_device_at) filter (where i.review_status in ('none', 'accepted', 'held')) as last_out,
          bool_or('far_from_site' = any (f.flags)) as far,
          bool_or('outside_working_hours' = any (f.flags)) as outside
        from public.check_ins i
        left join public.capture_flags f on f.subject = 'check_in' and f.subject_id = i.id
        where i.contract_id = c.id and i.ghana_date = v_day
      ) d
      where c.project_id = v_project.id and c.activated_at is not null
        and (c.ended_at is null or (c.ended_at at time zone 'Africa/Accra')::date >= v_day)
    ), '[]'::jsonb),
    -- Photos by spot: each live spot's reference, and that day's photo, its latest one that counts,
    -- else its latest one being checked (section 14).
    'spots', coalesce((
      select jsonb_agg(jsonb_build_object(
        'spot_id', s.id,
        'name', s.name,
        'reference', private.spot_reference(s),
        'photo', (
          select private.overview_photo(f) from public.photos f
          where f.spot_id = s.id and not f.is_reference and f.upload_status = 'complete' and f.ghana_date = v_day
            and f.review_status <> 'rejected'
          order by f.review_status in ('none', 'accepted') desc, f.review_status = 'held' desc, f.device_at desc
          limit 1
        )
      ) order by s.sort, s.created_at)
      from public.photo_spots s
      where s.project_id = v_project.id and s.status = 'live'
    ), '[]'::jsonb),
    -- This week's days, Monday to Sunday (section 9.4): a scheduled day with no check-in is "No
    -- check-in received", one whose only check-ins are held is "Check-in under review", and each day
    -- sums its spots ("2 of 4 spots photographed").
    'week', (
      select jsonb_agg(jsonb_build_object(
        'day', w.d,
        'future', w.d > v_today,
        'scheduled', private.project_works_on(v_project.id, w.d),
        'crew_scheduled', (select count(*) from public.contracts c where c.project_id = v_project.id and private.contract_works_on(c, w.d)),
        'crew_checked_in', x.counting_crew,
        'crew_held', x.held_crew,
        'photographed_spot_ids', p.spot_ids,
        'spots_photographed', jsonb_array_length(p.spot_ids),
        'spots_total', v_live_spots,
        'gap', case
          when w.d > v_today then null
          when x.counting_crew = 0 and x.held_crew > 0 then 'under_review'
          when x.counting_crew = 0 and private.project_works_on(v_project.id, w.d) then 'no_check_in'
        end
      ) order by w.d)
      from (select v_week_start + g.n as d from generate_series(0, 6) as g (n)) w
      cross join lateral (
        select count(*) filter (where k.counting) as counting_crew, count(*) filter (where not k.counting and k.held) as held_crew
        from (
          select bool_or(i.review_status in ('none', 'accepted')) as counting, bool_or(i.review_status = 'held') as held
          from public.check_ins i
          where i.project_id = v_project.id and i.ghana_date = w.d
          group by i.contract_id
        ) k
      ) x
      cross join lateral (
        select coalesce(jsonb_agg(distinct f.spot_id), '[]'::jsonb) as spot_ids
        from public.photos f
        join public.photo_spots s on s.id = f.spot_id and s.status = 'live'
        where f.project_id = v_project.id and f.ghana_date = w.d and not f.is_reference and f.upload_status = 'complete'
          and f.review_status in ('none', 'accepted')
      ) p
    )
  );
end;
$$;

-- 3. The worker's active contract (section 14): today's check-in, the live spots with their overlay,
-- what the check-in screen measures against, consents, and the site lead's own tasks. Read by the
-- contract's worker and the admin.
create function public.contract_overview(p_contract_id uuid)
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
      'lenient_week', private.lenient_week_on(v_today),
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
          'reference_waiting', exists (select from public.photo_spot_references r where r.spot_id = s.id and r.status = 'proposed'),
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

grant execute on function public.project_overview(uuid, date) to authenticated;
grant execute on function public.contract_overview(uuid) to authenticated;
