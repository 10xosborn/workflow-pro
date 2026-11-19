-- A worker's active engagements, as their My work screen shows them (P2 build sheet, step 4). The
-- client's name comes live from their profile, which a worker can't read directly (section 8), so
-- nothing personal is copied into the contract and deleting the client's account leaves no name.

create or replace function public.my_work()
returns table (
  contract_id uuid,
  project_id uuid,
  project_name text,
  place_name text,
  region text,
  client_name text,
  trade_key text,
  mode public.contract_mode,
  pay_basis public.pay_basis,
  daily_rate_pesewas bigint,
  weekly_wage_pesewas bigint,
  working_days smallint,
  hours_start time,
  hours_end time,
  start_date date
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, p.id, p.name, pl.name, pl.region,
         coalesce(o.name, owner.full_name),
         t.glyph_key, c.mode, c.pay_basis, c.daily_rate_pesewas, c.weekly_wage_pesewas,
         c.working_days, c.hours_start, c.hours_end, c.start_date
  from public.contracts c
  join public.projects p on p.id = c.project_id
  join public.organizations o on o.id = c.org_id
  join public.trades t on t.id = c.trade_id
  left join public.places pl on pl.id = p.place_id
  left join lateral (
    select pr.full_name
    from public.org_members m join public.profiles pr on pr.id = m.profile_id
    where m.org_id = o.id and m.role = 'owner' and m.status = 'active'
    order by m.created_at
    limit 1
  ) owner on true
  where c.worker_id = auth.uid() and c.status = 'active'
  order by c.activated_at;
$$;

grant execute on function public.my_work() to authenticated;
