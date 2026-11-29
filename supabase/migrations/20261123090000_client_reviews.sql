-- P3, step 7: what the client reads to decide on the site pin and the photo spots (sections 5.10
-- and 14; DS-17). project_overview says that something waits; these give what the client decides
-- on. Both are read by the project's organisation, in any role, and the admin.

-- 1. The site pin as the client checks it: the proposed pin beside the approximate point or the
-- GhanaPost code, the distance between them and the median accuracy (DS-17), and the nearest place
-- (section 4.2). The map waits for the Maps key (OPEN-10), so the screen words these instead.
create function public.site_pin_review(p_project_id uuid)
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

-- 2. The photo spots the client decides on, with the live ones for retiring and re-basing (section
-- 5.10): each spot with its current reference, and the reference photo waiting for an answer, when
-- one has finished uploading, with who took it and when.
create function public.spot_reviews(p_project_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
begin
  select p.* into v_project from public.projects p
   where p.id = p_project_id and (p.id in (select private.my_org_project_ids()) or private.auth_is_admin());
  if not found then
    perform private.wfp_refuse('project_missing', 404);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'spot_id', s.id,
      'name', s.name,
      'status', s.status,
      'current', private.spot_reference(s),
      'waiting', (
        select jsonb_build_object(
          'reference_id', r.id, 'photo_id', f.id, 'path', f.storage_path, 'device_at', f.device_at,
          'taken_by', (select private.crew_name(c) from public.contracts c where c.id = f.contract_id)
        )
        from public.photo_spot_references r
        join public.photos f on f.id = r.photo_id and f.upload_status = 'complete'
        where r.spot_id = s.id and r.status = 'proposed'
        order by r.created_at desc
        limit 1
      )
    ) order by s.sort, s.created_at)
    from public.photo_spots s
    where s.project_id = v_project.id and s.status in ('proposed', 'live')
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.site_pin_review(uuid) to authenticated;
grant execute on function public.spot_reviews(uuid) to authenticated;
