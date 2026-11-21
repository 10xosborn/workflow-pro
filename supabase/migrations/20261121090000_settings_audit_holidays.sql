-- Phase 1 tables P3 needs, brought forward as P2 brought `places` and `trades` (P3 build sheet,
-- step 1; PLAN.md sections 3, 4.2 and 4.8): the adjustable values in `settings`, the append-only
-- `audit_log`, the log of commands that create no row keyed by the client's id, and Ghana's public
-- holidays. The admin's settings and holidays pages stay with slices 1.11 and 2.5; until then these
-- values change by migration.

-- Adjustable values (section 4.2). Each key's value has its zod schema in packages/shared
-- (src/settings.ts), which the admin command that changes a value checks (slice 1.11). Rows marked
-- `public` reach every signed-in user through public_settings(); the admin reads them all.
create table public.settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  value jsonb not null,
  public boolean not null default false,
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index settings_updated_by_idx on public.settings (updated_by);
create trigger settings_set_updated_at before update on public.settings
  for each row execute function private.set_updated_at();

-- The site record's starting values (sections 4.3, 5.10 and 9.2; SR-45). The geofence and accuracy
-- values are the plan's starting guesses; the owner sets the real ones from the lenient first week
-- (the owner's answer P3-2, 21 Nov 2026). The far-from-site distance is measured from the project's
-- approximate point: 5 km from a town's or an area's centre, 1 km from a point placed by hand
-- (section 9.2; the owner's answer P3-6). The lenient week labels check-ins against its own two
-- values and holds none for distance or accuracy (SR-70).
insert into public.settings (key, value) values
  ('geofence_m_default', '200'),
  ('geofence_m_pilot', '50'),
  ('accuracy_threshold_m', '30'),
  ('pin_accuracy_map_m', '25'),
  ('pin_accuracy_ghanapost_m', '15'),
  ('fix_time_models', '[]'),
  ('far_from_site_m', '1000'),
  ('far_from_site_place_m', '5000'),
  ('lenient_week_days', '7'),
  ('lenient_label_geofence_m', '150'),
  ('lenient_label_accuracy_m', '50');

-- The public rows, for every signed-in user (section 3).
create function public.public_settings()
returns table (key text, value jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select s.key, s.value from public.settings s where s.public order by s.key;
$$;

-- A setting's value, for the commands and jobs that read one. No role is granted it: the
-- SECURITY DEFINER commands call it as their owner.
create function private.setting(p_key text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select s.value from public.settings s where s.key = p_key;
$$;

-- Who did what (section 4.8; SR-20). Append-only: no role may update or delete a row, and a trigger
-- refuses both, and truncation, even for the table's owner. It keeps ids, the actor, the action,
-- the reason and the names of changed columns, never personal values (names, phone numbers, ID
-- numbers, coordinates), so account deletion leaves nothing personal in it (section 3).
create type public.audit_actor_kind as enum ('user', 'admin', 'system');
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id),
  actor_kind public.audit_actor_kind not null,
  action text not null check (action ~ '^[a-z][a-z_]*$'),
  entity text not null check (entity ~ '^[a-z][a-z_]*$'),
  entity_id text not null check (char_length(entity_id) between 1 and 100),
  changed_columns text[] not null default '{}',
  reason text check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 500)),
  created_at timestamptz not null default now(),
  constraint audit_log_actor_check check ((actor_kind = 'system') = (actor_id is null))
);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index audit_log_actor_id_idx on public.audit_log (actor_id);

create function private.audit_log_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;
create trigger audit_log_no_change before update or delete on public.audit_log
  for each row execute function private.audit_log_append_only();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.audit_log_append_only();

-- Commands that create no row keyed by the client's id record that id here in the same transaction,
-- so a second tap after a lost response replays the first answer (section 3; ENG-6). No client
-- reaches it; housekeeping_purge deletes rows after 30 days (P3 step 4).
create table private.command_log (
  command_id uuid primary key,
  actor_id uuid not null references public.profiles (id),
  function_name text not null check (function_name ~ '^[a-z][a-z_]*$'),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index command_log_actor_id_idx on private.command_log (actor_id);
create index command_log_created_at_idx on private.command_log (created_at);

-- Ghana's public holidays (section 4.3; an ADDITION subject to P-26), which aren't scheduled days
-- unless a project marks one worked (P-26, with P4). Since the Public Holidays and Commemorative
-- Days (Amendment) Act, 2025 (Act 1142), the President may move a holiday that falls on a Tuesday to
-- Thursday to the Monday or Friday, and give the Monday after one that falls at a weekend; Eid-ul-
-- Fitr, Shaqq Day, Eid-ul-Adha, Christmas Day and Boxing Day don't move. Each move is announced days
-- ahead (Republic Day 2026 was moved to Friday 3 July on 24 June). So this seed holds only the
-- pilot's dates that can't move: Farmers' Day 2026 (sources disagree between 5 December and the
-- first Friday), Constitution Day 2027 (a Thursday), Eid-ul-Fitr and Shaqq Day 2027, and any
-- declared substitute day join once the Ministry of the Interior announces them (TODOS.md).
create table public.public_holidays (
  day date primary key,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80)
);
insert into public.public_holidays (day, name) values
  ('2026-12-25', 'Christmas Day'),
  ('2026-12-26', 'Boxing Day'),
  ('2027-01-01', 'New Year''s Day'),
  ('2027-03-06', 'Independence Day'),
  ('2027-03-26', 'Good Friday'),
  ('2027-03-29', 'Easter Monday');

-- Access (section 8). Settings: the admin reads every row; others use public_settings(). The audit
-- log: the admin reads it; functions write it. Holidays: every signed-in user reads them. Writes
-- to all three go through admin commands (slices 1.11 and 2.5) or migrations.
alter table public.settings enable row level security;
alter table public.audit_log enable row level security;
alter table public.public_holidays enable row level security;

grant select on public.settings to authenticated;
create policy settings_select on public.settings for select to authenticated
  using ((select private.auth_is_admin()));
grant select on public.audit_log to authenticated;
create policy audit_log_select on public.audit_log for select to authenticated
  using ((select private.auth_is_admin()));
grant select on public.public_holidays to authenticated;
create policy public_holidays_select on public.public_holidays for select to authenticated
  using (true);

grant execute on function public.public_settings() to authenticated;
