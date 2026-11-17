-- What the send-sms Edge Function needs from the database (P1 sign-in, step 4; PLAN.md section 7):
-- a per-number hourly cap on sign-in codes, on top of Auth's own limits, and whether the account
-- behind a code is suspended.

-- Counted uses per bucket, key and time window (section 4.7). The key is a hash, never the raw
-- phone number. No client reads or writes it; take_rate_limit does, for the service role. Old
-- windows are cleared by a scheduled job once the scheduler arrives (step 6).
create table public.rate_limits (
  bucket text not null,
  key_hash text not null,
  window_start timestamptz not null,
  count integer not null default 0 check (count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (bucket, key_hash, window_start),
  constraint rate_limits_key_hash_check check (key_hash ~ '^[0-9a-f]{64}$')
);
alter table public.rate_limits enable row level security;

create trigger rate_limits_set_updated_at before update on public.rate_limits
  for each row execute function private.set_updated_at();

-- Counts one use of `p_bucket` for `p_key_hash` (a SHA-256 hex digest) in the current window of
-- `p_window_seconds`, and says whether that use is still within `p_limit`. The window comes from
-- the app clock, so tests can move it.
create or replace function public.take_rate_limit(p_bucket text, p_key_hash text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if p_bucket is null or p_bucket = '' or p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$'
     or p_limit is null or p_limit < 1 or p_window_seconds is null or p_window_seconds < 1 then
    perform private.wfp_refuse('rate_limit_invalid', 400);
  end if;
  v_window := to_timestamp(floor(extract(epoch from private.app_now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits as r (bucket, key_hash, window_start, count)
  values (p_bucket, p_key_hash, v_window, 1)
  on conflict (bucket, key_hash, window_start) do update set count = r.count + 1
  returning r.count into v_count;
  return v_count <= p_limit;
end;
$$;

grant execute on function public.take_rate_limit(text, text, integer, integer) to service_role;

-- send-sms sends no code to a suspended account (section 7). It reads only the id and the status.
grant select (id, status) on public.profiles to service_role;
