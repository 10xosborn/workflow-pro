-- One spot, day by day (PLAN.md section 14; P3 build sheet, step 7; DS-3, DS-10): the client's
-- same-angle series of one photo spot, read a page of days at a time (section 18: "paged spot
-- series").
--
-- The days of a live spot run from the one it went live, when its first reference was approved, to
-- today once today's working hours have begun or the spot has a photo today, else to the day before.
-- A day is one the project works (section 9.4's scheduled days) or one on which the spot was
-- photographed anyway. Its photo is chosen as
-- project_overview() chooses one: the latest that counts, else the latest being checked, else the
-- latest that doesn't count; rejected photos are hidden from the client (section 9.4).
--
-- The page is the latest `p_limit` days (1 to 60, 30 when not given) before `p_before`, oldest first,
-- with `earlier` when more days come before it. `first` is the spot's first photo that counts, for
-- "Compare two days", and `totals` count, over the spot's whole run, its scheduled days, those with a
-- photo that counts ("Photographed on 9 of 12 scheduled days") and the days whose photo is being
-- checked, so neither line depends on how many pages the client has read.
--
-- Read by the project's organisation, in any role, and the admin. A crew member reads only their own
-- photos (section 8), so the spot is missing to them, as is a spot that isn't live.
create function public.spot_days(p_spot_id uuid, p_before date default null, p_limit integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_spot public.photo_spots;
  v_project public.projects;
  v_now timestamptz := private.app_now();
  v_today date := (private.app_now() at time zone 'Africa/Accra')::date;
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 60);
  v_start date;
  v_end date;
  v_last date;
  v_starts time;
  v_page date[];
  v_earlier boolean := false;
begin
  select s.* into v_spot from public.photo_spots s
   where s.id = p_spot_id and s.status = 'live'
     and (s.project_id in (select private.my_org_project_ids()) or private.auth_is_admin());
  if not found then
    perform private.wfp_refuse('spot_missing', 404);
  end if;
  select p.* into v_project from public.projects p where p.id = v_spot.project_id;

  select (min(r.valid_from) at time zone 'Africa/Accra')::date into v_start
    from public.photo_spot_references r where r.spot_id = v_spot.id and r.valid_from is not null;
  v_start := coalesce(v_start, (v_spot.created_at at time zone 'Africa/Accra')::date);
  v_end := v_today;
  select min(c.hours_start) into v_starts from public.contracts c
   where c.project_id = v_project.id and private.contract_works_on(c, v_today);
  if (v_starts is null or (v_now at time zone 'Africa/Accra')::time < v_starts)
     and not exists (
       select from public.photos f
       where f.spot_id = v_spot.id and f.ghana_date = v_today and not f.is_reference and f.upload_status = 'complete'
         and f.review_status <> 'rejected'
     ) then
    v_end := v_today - 1;
  end if;
  -- least() passes over a null, so with no p_before the page ends on the last day.
  v_last := least(v_end, p_before - 1);

  -- One more day than the page holds says whether earlier days exist.
  select coalesce(array_agg(x.d order by x.d), '{}') into v_page
  from (
    select v_start + g.n as d
    from generate_series(0, v_last - v_start) as g (n)
    where private.project_works_on(v_project.id, v_start + g.n)
       or exists (
         select from public.photos f
         where f.spot_id = v_spot.id and f.ghana_date = v_start + g.n and not f.is_reference and f.upload_status = 'complete'
           and f.review_status <> 'rejected'
       )
    order by 1 desc
    limit v_limit + 1
  ) x;
  if cardinality(v_page) > v_limit then
    v_earlier := true;
    v_page := v_page[2:];
  end if;

  return jsonb_build_object(
    'project', jsonb_build_object('id', v_project.id, 'name', v_project.name),
    'spot', jsonb_build_object(
      'id', v_spot.id,
      'name', v_spot.name,
      -- Its place among the live spots, in the overview's order ("Spot 2 of 4").
      'position', (
        select r.n from (
          select s.id, row_number() over (order by s.sort, s.created_at) as n
          from public.photo_spots s where s.project_id = v_project.id and s.status = 'live'
        ) r
        where r.id = v_spot.id
      ),
      'live_spots', (select count(*) from public.photo_spots s where s.project_id = v_project.id and s.status = 'live')
    ),
    'today', v_today,
    'earlier', v_earlier,
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.d,
        'scheduled', private.project_works_on(v_project.id, d.d),
        'photo', (
          select private.overview_photo(f) from public.photos f
          where f.spot_id = v_spot.id and f.ghana_date = d.d and not f.is_reference and f.upload_status = 'complete'
            and f.review_status <> 'rejected'
          order by f.review_status in ('none', 'accepted') desc, f.review_status = 'held' desc, f.device_at desc
          limit 1
        )
      ) order by d.d)
      from unnest(v_page) as d (d)
    ), '[]'::jsonb),
    'first', (
      select jsonb_build_object('day', f.ghana_date, 'photo', private.overview_photo(f))
      from public.photos f
      where f.spot_id = v_spot.id and not f.is_reference and f.upload_status = 'complete' and f.review_status in ('none', 'accepted')
      order by f.device_at
      limit 1
    ),
    -- Over the whole run, not the page: the scheduled days, those with a photo that counts, and the
    -- days whose photo is being checked (no photo of the day counts yet, and one is held).
    'totals', (
      select jsonb_build_object(
        'scheduled', count(*) filter (where t.scheduled),
        'photographed', count(*) filter (where t.scheduled and t.counts),
        'held', count(*) filter (where t.held and not t.counts)
      )
      from (
        select
          private.project_works_on(v_project.id, v_start + g.n) as scheduled,
          exists (
            select from public.photos f
            where f.spot_id = v_spot.id and f.ghana_date = v_start + g.n and not f.is_reference and f.upload_status = 'complete'
              and f.review_status in ('none', 'accepted')
          ) as counts,
          exists (
            select from public.photos f
            where f.spot_id = v_spot.id and f.ghana_date = v_start + g.n and not f.is_reference and f.upload_status = 'complete'
              and f.review_status = 'held'
          ) as held
        from generate_series(0, v_end - v_start) as g (n)
      ) t
    )
  );
end;
$$;

grant execute on function public.spot_days(uuid, date, integer) to authenticated;
