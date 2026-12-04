-- When a company's owner deletes their account (the owner's answer of 3 Dec 2026 in docs/DECISIONS.md,
-- from TODOS.md's "A company whose only owner deletes their account"). The admin who joined the team
-- first becomes the owner and is told. With no admin to take over, the company has no owner until
-- Kraphtsmen's team makes one of its members the owner from the admin panel, when a member asks; the
-- panel's first page lists the company as an ops issue meanwhile. The delete screen names who takes
-- over before the owner confirms. Deleting an account is never held up by any of this.
--  1. When each member joined, counted from their latest return to the team: org_members.joined_at.
--  2. Who takes over: private.org_successor().
--  3. Account deletion hands each company over first (delete_account, redefined), and so does an
--     Auth user deleted any other way (profile_on_auth_user_delete, redefined).
--  4. The delete screen's list: my_company_handovers().
--  5. The admin panel's: admin_ownerless_companies() and admin_make_org_owner().
--  6. The team list's joining date is the latest one (org_team, redefined).

-- 1. A member who left and came back counts from their return. created_at keeps the first time.
alter table public.org_members add column joined_at timestamptz;
update public.org_members set joined_at = created_at;
alter table public.org_members alter column joined_at set not null, alter column joined_at set default now();

create function private.org_members_joined_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    new.joined_at := private.app_now();
  end if;
  return new;
end;
$$;
create trigger org_members_joined_at before insert or update of status on public.org_members
  for each row execute function private.org_members_joined_at();

-- 2. The company's admin who joined first, leaving out the person who is going and anyone whose
-- account is suspended or deleted. Ties go by id, so the delete screen and the deletion agree.
create function private.org_successor(p_org_id uuid, p_leaving uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select m.profile_id
  from public.org_members m
  join public.profiles p on p.id = m.profile_id
  where m.org_id = p_org_id
    and m.role = 'admin'
    and m.status = 'active'
    and m.profile_id <> p_leaving
    and p.status = 'active'
  order by m.joined_at, m.profile_id
  limit 1;
$$;

-- 3. Each company the person owns goes to its successor before their memberships end. An
-- organisation has one owner (org_members_one_owner_idx), so the owner's row goes first. An
-- individual's organisation is the person themselves and has no admin, so it isn't handed over.
create function private.hand_over_companies(p_profile_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_successor uuid;
begin
  for v_org_id in
    select m.org_id
    from public.org_members m
    join public.organizations o on o.id = m.org_id
    where m.profile_id = p_profile_id and m.role = 'owner' and m.status = 'active' and o.type = 'company'
    order by m.org_id
  loop
    perform 1 from public.organizations o where o.id = v_org_id for update;
    v_successor := private.org_successor(v_org_id, p_profile_id);
    update public.org_members m set status = 'removed' where m.org_id = v_org_id and m.profile_id = p_profile_id;
    if v_successor is not null then
      update public.org_members m set role = 'owner' where m.org_id = v_org_id and m.profile_id = v_successor;
      perform private.audit('org_owner_succeeded', 'org_members', v_org_id || ':' || v_successor, '{role}',
        'The owner deleted their account, and the admin who joined first took over.');
      perform private.notify(v_successor, 'org.made_owner', 'org.made_owner:' || v_org_id || ':' || v_successor,
        jsonb_build_object('org_id', v_org_id, 'reason', 'owner_left'));
    else
      perform private.audit('org_owner_left', 'organizations', v_org_id::text, '{}',
        'The owner deleted their account, with no admin to take over.');
      if exists (select from public.org_members m where m.org_id = v_org_id and m.status = 'active') then
        perform private.file_ops_issue('delete_account', v_org_id::text, 'org_without_owner',
          'The owner deleted their account and no admin could take over. Make a member the owner from Companies when one asks.');
      end if;
    end if;
  end loop;
end;
$$;

-- Redefined from 20261120090000_review_fixes.sql: the companies are handed over, then the profile is
-- anonymised. The refusals are unchanged.
create or replace function public.delete_account(p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_profile_id is null then
    perform private.wfp_refuse('profile_required', 400);
  end if;
  perform 1 from public.profiles where id = p_profile_id for update;
  if not found then
    return;
  end if;
  -- Section 5.10: no deletion while the person has a contract awaiting signatures or active, or is
  -- the only active owner of an organisation that has one. The admin ends a pilot contract
  -- (end_contract), which is always a way out.
  if exists (select from public.contracts c where c.worker_id = p_profile_id and c.status in ('awaiting_signatures', 'active')) then
    perform private.wfp_refuse('contract_live', 409);
  end if;
  if exists (
    select from public.org_members m
    join public.contracts c on c.org_id = m.org_id and c.status in ('awaiting_signatures', 'active')
    where m.profile_id = p_profile_id and m.role = 'owner' and m.status = 'active'
      and not exists (
        select from public.org_members o
        where o.org_id = m.org_id and o.role = 'owner' and o.status = 'active' and o.profile_id <> p_profile_id
      )
  ) then
    perform private.wfp_refuse('owner_contract_live', 409);
  end if;
  perform private.hand_over_companies(p_profile_id);
  perform private.anonymise_profile(p_profile_id);
end;
$$;

-- Redefined from 20261117090000_accounts.sql: an Auth user deleted any other way than account-delete
-- (from the dashboard, say) hands its companies over too before nothing personal is left behind. On
-- the account-delete path delete_account has already done both, so this finds nothing more to do. It
-- never fails the deletion: a failure files an ops issue.
create or replace function private.profile_on_auth_user_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_constraint text;
begin
  begin
    perform private.hand_over_companies(old.id);
    perform private.anonymise_profile(old.id);
  exception when others then
    get stacked diagnostics v_constraint = constraint_name;
    perform private.file_ops_issue('trigger ' || tg_name, old.id::text, 'profile_not_anonymised', concat_ws(' ', sqlstate, nullif(v_constraint, '')));
  end;
  return null;
end;
$$;

-- 4. For the delete screen: each company the caller owns, who would take it over (their name, which
-- the owner already reads in their team list), and whether anyone else is on its team.
create function public.my_company_handovers()
returns table (org_id uuid, org_name text, successor_id uuid, successor_name text, has_team boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.name, s.id, s.full_name,
         exists (
           select from public.org_members x
           where x.org_id = o.id and x.status = 'active' and x.profile_id <> m.profile_id
         )
  from public.org_members m
  join public.organizations o on o.id = m.org_id and o.type = 'company'
  left join public.profiles s on s.id = private.org_successor(o.id, m.profile_id)
  where m.profile_id = auth.uid() and m.role = 'owner' and m.status = 'active'
  order by o.name, o.id;
$$;
grant execute on function public.my_company_handovers() to authenticated;

-- 5. The admin panel's Companies page: each company with no owner, with the members who could be
-- made its owner (active, with an account that isn't suspended). Refused to anyone but an admin, like
-- the panel's other reads (review_queue).
create function public.admin_ownerless_companies()
returns table (org_id uuid, org_name text, member_id uuid, member_name text, member_role public.org_role, joined_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  return query
  select o.id, o.name, m.profile_id, p.full_name, m.role, m.joined_at
  from public.organizations o
  join public.org_members m on m.org_id = o.id and m.status = 'active'
  join public.profiles p on p.id = m.profile_id and p.status = 'active'
  where o.type = 'company'
    and not exists (
      select from public.org_members w where w.org_id = o.id and w.role = 'owner' and w.status = 'active'
    )
  order by o.name, o.id, m.joined_at, m.profile_id;
end;
$$;
grant execute on function public.admin_ownerless_companies() to authenticated;

-- Kraphtsmen's team makes a member the owner of a company that has none, when a member asks, with the
-- reason for the record. Asking again for the same person returns the same answer; the company's
-- open ops issue closes, and the new owner is told.
create function public.admin_make_org_owner(p_org_id uuid, p_profile_id uuid, p_reason text)
returns public.org_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_member public.org_members;
  v_reason text;
begin
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  v_reason := private.reason_of(p_reason);
  select o.* into v_org from public.organizations o where o.id = p_org_id for update;
  if not found then
    perform private.wfp_refuse('organization_missing', 404);
  end if;
  if v_org.type <> 'company' then
    perform private.wfp_refuse('company_required', 409);
  end if;
  select m.* into v_member from public.org_members m where m.org_id = p_org_id and m.role = 'owner' and m.status = 'active';
  if found then
    if v_member.profile_id = p_profile_id then
      return v_member;
    end if;
    perform private.wfp_refuse('org_has_owner', 409);
  end if;
  select m.* into v_member
  from public.org_members m
  join public.profiles p on p.id = m.profile_id and p.status = 'active'
  where m.org_id = p_org_id and m.profile_id = p_profile_id and m.status = 'active'
  for update of m;
  if not found then
    perform private.wfp_refuse('member_missing', 404);
  end if;
  update public.org_members m set role = 'owner'
   where m.org_id = p_org_id and m.profile_id = p_profile_id
  returning * into v_member;
  perform private.audit('org_owner_assigned', 'org_members', p_org_id || ':' || p_profile_id, '{role}', v_reason);
  update public.ops_issues i set resolved_at = private.app_now()
   where i.code = 'org_without_owner' and i.ref = p_org_id::text and i.resolved_at is null;
  perform private.notify(p_profile_id, 'org.made_owner', 'org.made_owner:' || p_org_id || ':' || p_profile_id,
    jsonb_build_object('org_id', p_org_id, 'reason', 'assigned'));
  return v_member;
end;
$$;
grant execute on function public.admin_make_org_owner(uuid, uuid, text) to authenticated;

-- 6. Redefined from 20261203090400_org_team.sql: a member who came back shows when they came back.
create or replace function public.org_team(p_org_id uuid)
returns table (profile_id uuid, full_name text, role public.org_role, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.profile_id, p.full_name, m.role, m.joined_at
  from public.org_members m
  join public.profiles p on p.id = m.profile_id
  where m.org_id = p_org_id
    and m.status = 'active'
    and p_org_id in (select private.my_org_ids_as(array['owner', 'admin', 'hiring_manager']::public.org_role[]))
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'hiring_manager' then 2 else 3 end, p.full_name nulls last, m.joined_at;
$$;
