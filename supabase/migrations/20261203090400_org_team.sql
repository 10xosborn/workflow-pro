-- Combined slice 1, part 5: the team as the people who run it see it (docs/slices/c1-employers-and-
-- projects.md, step 5's Account; PLAN.md section 8: the owner, admins and hiring managers read their
-- organisation's members, a site supervisor only their own row). A profile is read only by its
-- owner, so teammates' names come through this command rather than a join the app makes. It gives a
-- name and a role, never a number or an address.
create function public.org_team(p_org_id uuid)
returns table (profile_id uuid, full_name text, role public.org_role, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.profile_id, p.full_name, m.role, m.created_at
  from public.org_members m
  join public.profiles p on p.id = m.profile_id
  where m.org_id = p_org_id
    and m.status = 'active'
    and p_org_id in (select private.my_org_ids_as(array['owner', 'admin', 'hiring_manager']::public.org_role[]))
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'hiring_manager' then 2 else 3 end, p.full_name nulls last, m.created_at;
$$;
grant execute on function public.org_team(uuid) to authenticated;
