-- The lenient week's suggested geofence has a floor (the owner's answer of 28 Nov 2026 to the design
-- review's FINDING-020, in docs/DECISIONS.md). "Geofence from it" was the 95th percentile of the
-- distances measured, rounded up to the next 10 m, so with every reading on the pin it read 0 m, and
-- a geofence of 0 m would hold every check-in. It now never reads below the pilot geofence setting
-- (geofence_m_pilot, 50 m), and each spread says when the floor applied (distance_floor), so the
-- panel can say so. A spread with no distance measured stays without a limit. Redefined from its
-- latest body, in 20261124100000_p3_review_fixes.sql; nothing else changes, so its grant stands.

create or replace function public.lenient_week_readout()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_floor numeric := (private.setting('geofence_m_pilot'))::numeric;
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
          'distance_p95_m', round(x.distance_p95::numeric, 1),
          'distance_limit_m', case when x.distance_p95 is null then null else greatest(ceil(x.distance_p95 / 10) * 10, v_floor) end,
          'distance_floor', x.distance_p95 is not null and ceil(x.distance_p95 / 10) * 10 < v_floor,
          'accuracy_p95_m', round(x.accuracy_p95::numeric, 1), 'accuracy_limit_m', ceil(x.accuracy_p95 / 10) * 10)
        from spread x where x.overall
      ),
      'by_model', coalesce((
        select jsonb_agg(jsonb_build_object('device_model', x.device_model, 'check_ins', x.check_ins, 'measured', x.measured,
          'distance_p95_m', round(x.distance_p95::numeric, 1),
          'distance_limit_m', case when x.distance_p95 is null then null else greatest(ceil(x.distance_p95 / 10) * 10, v_floor) end,
          'distance_floor', x.distance_p95 is not null and ceil(x.distance_p95 / 10) * 10 < v_floor,
          'accuracy_p95_m', round(x.accuracy_p95::numeric, 1), 'accuracy_limit_m', ceil(x.accuracy_p95 / 10) * 10)
          order by x.check_ins desc, x.device_model)
        from spread x where not x.overall
      ), '[]'::jsonb)
    )
  );
end;
$$;
