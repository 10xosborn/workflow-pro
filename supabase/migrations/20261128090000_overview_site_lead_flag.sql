-- A client can name the first site lead (/qa ISSUE-001, 28 Nov 2026; the owner's answer in
-- docs/DECISIONS.md). project_overview() built each crew row's is_site_lead with =, so until a project
-- had a site lead, or after its lead's contract ended, the flag was null for everyone; the app's schema
-- refused the whole answer, and the client's project screen never offered "Name the site lead".
-- It now compares with is not distinct from, as contract_overview() does, so the flag is always true
-- or false. Redefined from its latest (and only) body, in 20261121090500_overviews.sql; nothing else
-- changes, so its grant stands.

create or replace function public.project_overview(p_project_id uuid, p_ghana_date date)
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
        'is_site_lead', c.id is not distinct from v_project.site_lead_contract_id,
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
