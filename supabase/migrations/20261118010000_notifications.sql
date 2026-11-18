-- The notification outbox (P1 sign-in, step 6; PLAN.md sections 4.7, 6, 7 and 11): every notice
-- is a row here, delivered by the notify-dispatch Edge Function on each channel it needs (push,
-- SMS for critical events, email), after the recipient's quiet hours. Device tokens for push, and
-- job_runs, the record each job and function writes when it finishes.

create type public.delivery_status as enum ('none', 'pending', 'sending', 'sent', 'failed');

-- One notice to one person. `payload` holds ids only, never names, phone numbers or amounts: the
-- inbox and the senders render those when the notice goes out, so a deleted account leaves nothing
-- personal here, and push text names no person or amount (section 4.7).
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id),
  type text not null check (type ~ '^[a-z][a-z_]*(\.[a-z][a-z_]*)+$'),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  critical boolean not null default false,
  deliver_after timestamptz not null default now(),
  push_status public.delivery_status not null default 'none',
  sms_status public.delivery_status not null default 'none',
  email_status public.delivery_status not null default 'none',
  attempts integer not null default 0 check (attempts >= 0),
  claim_id uuid,
  claimed_until timestamptz,
  last_error text,
  read_at timestamptz,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notifications_dedupe_key_key unique (dedupe_key)
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
-- What notify-dispatch looks for: a channel still to send, in delivery order.
create index notifications_due_idx on public.notifications (deliver_after)
  where push_status in ('pending', 'sending') or sms_status in ('pending', 'sending') or email_status in ('pending', 'sending');

create trigger notifications_set_updated_at before update on public.notifications
  for each row execute function private.set_updated_at();

-- A device's push token belongs to one account at a time (section 4.7): registering it moves it to
-- whoever signed in on that phone, and signing out removes it.
create table public.push_tokens (
  token text primary key check (char_length(token) between 10 and 300),
  profile_id uuid not null references public.profiles (id),
  platform text not null check (platform in ('android', 'ios')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_tokens_profile_id_idx on public.push_tokens (profile_id);

create trigger push_tokens_set_updated_at before update on public.push_tokens
  for each row execute function private.set_updated_at();

-- What each job and function did when it finished (section 6): scheduler_heartbeat reads these,
-- not pg_cron's own log, which counts a queued request as a success.
create table public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  ok boolean not null,
  counts jsonb not null default '{}'::jsonb,
  error_code text,
  created_at timestamptz not null default now()
);
create index job_runs_job_idx on public.job_runs (job, finished_at desc);

-- Single-use tokens for the scheduler's calls to Edge Functions (the database review): pg_net keeps
-- each request's headers in its queue, so the call carries a token good for one call within two
-- minutes, never a secret that could be replayed. Only the hash is kept.
create table private.dispatch_tokens (
  token_hash text primary key,
  function_name text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- The moment quiet hours end, for a notice due at `p_at` (section 11): quiet hours run from
-- `p_start` to `p_end` in the person's own time zone, and may cross midnight. Outside them, `p_at`.
create or replace function private.after_quiet_hours(p_at timestamptz, p_zone text, p_start time, p_end time)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_local timestamp := p_at at time zone p_zone;
  v_time time := v_local::time;
  v_end timestamp;
begin
  if p_start = p_end then
    return p_at;
  end if;
  if p_start < p_end then
    -- Inside one day, such as 13:00 to 15:00.
    if v_time >= p_start and v_time < p_end then
      v_end := v_local::date + p_end;
    else
      return p_at;
    end if;
  else
    -- Across midnight, such as 21:00 to 06:00.
    if v_time >= p_start then
      v_end := (v_local::date + 1) + p_end;
    elsif v_time < p_end then
      v_end := v_local::date + p_end;
    else
      return p_at;
    end if;
  end if;
  return v_end at time zone p_zone;
end;
$$;

-- Queues a notice (section 11). Push and the inbox are for everyone but admins, who work in the web
-- panel and get email instead; SMS only for critical events, to a verified number; email when asked
-- for and the person has a verified address. Critical notices and admin alerts ignore quiet hours. The dedupe key
-- makes a repeat a no-op. Returns the notice's id, or null when it was already queued or the person
-- can't be reached (deleted, say).
create or replace function private.notify(
  p_recipient uuid,
  p_type text,
  p_dedupe_key text,
  p_payload jsonb default '{}'::jsonb,
  p_critical boolean default false,
  p_sms boolean default false,
  p_email boolean default false
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_admin boolean;
  v_id uuid;
begin
  select * into v_profile from public.profiles where id = p_recipient;
  if not found or v_profile.status = 'deleted' then
    return null;
  end if;
  v_admin := exists (select from public.admin_users a where a.profile_id = p_recipient);
  insert into public.notifications (recipient_id, type, payload, critical, deliver_after, push_status, sms_status, email_status, dedupe_key)
  values (
    p_recipient,
    p_type,
    coalesce(p_payload, '{}'::jsonb),
    p_critical,
    -- Admin alerts go at once (section 11); admins get no push to wake them.
    case when p_critical or v_admin then private.app_now()
         else private.after_quiet_hours(private.app_now(), v_profile.time_zone, v_profile.quiet_start, v_profile.quiet_end) end,
    (case when v_admin then 'none' else 'pending' end)::public.delivery_status,
    (case when p_sms and p_critical and v_profile.phone_e164 is not null then 'pending' else 'none' end)::public.delivery_status,
    (case when p_email and v_profile.email is not null then 'pending' else 'none' end)::public.delivery_status,
    p_dedupe_key
  )
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- A new ops issue tells every admin by email (section 11: "yes, at once"), at most one email a
-- minute each, so a run of issues doesn't bury the owner in mail; the email gives the count of open
-- issues when it goes out. A failure here never stops the issue being filed.
create or replace function private.notify_admins_of_ops_issue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid;
  v_minute text := to_char(date_trunc('minute', private.app_now()), 'YYYY-MM-DD"T"HH24:MI');
begin
  for v_admin in select a.profile_id from public.admin_users a loop
    begin
      perform private.notify(v_admin, 'admin.ops_issue', 'admin.ops_issue:' || v_admin || ':' || v_minute, '{}'::jsonb, false, false, true);
    exception when others then
      raise warning 'ops issue alert not queued (sqlstate %)', sqlstate;
    end;
  end loop;
  return null;
end;
$$;

create trigger ops_issues_notify_admins after insert on public.ops_issues
  for each row execute function private.notify_admins_of_ops_issue();

-- Mints a single-use token for one scheduler call to an Edge Function, and clears spent ones.
create or replace function private.mint_dispatch_token(p_function text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from private.dispatch_tokens where expires_at < private.app_now() - interval '1 hour';
  insert into private.dispatch_tokens (token_hash, function_name, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), p_function, private.app_now() + interval '2 minutes');
  return v_token;
end;
$$;

-- The Edge Function's side: true once, for an unspent, unexpired token minted for it.
create or replace function public.redeem_dispatch_token(p_token text, p_function text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_found boolean;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  update private.dispatch_tokens
     set used_at = private.app_now()
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and function_name = p_function
     and used_at is null
     and expires_at > private.app_now()
  returning true into v_found;
  return coalesce(v_found, false);
end;
$$;

-- The every-minute job (section 6): when notices are due, it calls notify-dispatch through pg_net
-- with a fresh single-use token; when none are due it makes no call. The functions' base URL comes
-- from Supabase Vault (`functions_url`), set per environment, never in a migration; without it the
-- job records that and does nothing.
create or replace function private.notify_dispatch_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_started timestamptz := clock_timestamp();
  v_url text;
  v_due integer;
begin
  select count(*) into v_due
  from public.notifications n
  where n.deliver_after <= private.app_now()
    and (n.claimed_until is null or n.claimed_until < private.app_now())
    and (n.push_status = 'pending' or n.sms_status = 'pending' or n.email_status = 'pending'
         or (n.claimed_until < private.app_now() and (n.push_status = 'sending' or n.sms_status = 'sending' or n.email_status = 'sending')));
  if v_due = 0 then
    return;
  end if;
  begin
    select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'functions_url';
  exception when others then
    v_url := null;
  end;
  if v_url is null or v_url = '' then
    insert into public.job_runs (job, started_at, ok, counts, error_code)
    values ('notify_dispatch', v_started, false, jsonb_build_object('due', v_due), 'functions_url_missing');
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/notify-dispatch',
    headers := jsonb_build_object('content-type', 'application/json', 'x-dispatch-token', private.mint_dispatch_token('notify-dispatch')),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;

-- notify-dispatch claims due notices for itself (section 6, Functions claim their own work): each
-- claimed channel moves pending -> sending, and a claim that lapses after two minutes returns the
-- notice to the queue. It returns what the senders need: the recipient's number and address, their
-- push tokens, and whether they're an admin.
create or replace function public.claim_notifications(p_claim_id uuid, p_limit integer default 50)
returns table (
  id uuid,
  type text,
  payload jsonb,
  critical boolean,
  push_status public.delivery_status,
  sms_status public.delivery_status,
  email_status public.delivery_status,
  attempts integer,
  phone_e164 text,
  email text,
  push_tokens text[]
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_claim_id is null or p_limit is null or p_limit < 1 or p_limit > 200 then
    perform private.wfp_refuse('claim_invalid', 400);
  end if;
  return query
  with due as (
    select n.id
    from public.notifications n
    where n.deliver_after <= private.app_now()
      and (n.claimed_until is null or n.claimed_until < private.app_now())
      and (n.push_status in ('pending', 'sending') or n.sms_status in ('pending', 'sending') or n.email_status in ('pending', 'sending'))
    order by n.deliver_after
    limit p_limit
    for update skip locked
  ),
  claimed as (
    update public.notifications n
       set claim_id = p_claim_id,
           claimed_until = private.app_now() + interval '2 minutes',
           attempts = n.attempts + 1,
           push_status = case when n.push_status in ('pending', 'sending') then 'sending'::public.delivery_status else n.push_status end,
           sms_status = case when n.sms_status in ('pending', 'sending') then 'sending'::public.delivery_status else n.sms_status end,
           email_status = case when n.email_status in ('pending', 'sending') then 'sending'::public.delivery_status else n.email_status end
      from due
     where n.id = due.id
    returning n.*
  )
  select c.id, c.type, c.payload, c.critical, c.push_status, c.sms_status, c.email_status, c.attempts,
         p.phone_e164, p.email,
         array(select t.token from public.push_tokens t where t.profile_id = c.recipient_id order by t.last_seen_at desc)
  from claimed c
  join public.profiles p on p.id = c.recipient_id;
end;
$$;

-- notify-dispatch reports each channel's outcome for a notice it claimed. A channel that fails goes
-- back to pending for the next run, until the third attempt marks it failed; a critical SMS that
-- fails for good is raised to the admin (section 7).
create or replace function public.report_notification(
  p_id uuid,
  p_claim_id uuid,
  p_push public.delivery_status default null,
  p_sms public.delivery_status default null,
  p_email public.delivery_status default null,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note public.notifications;
  v_final boolean;
  v_next public.delivery_status;
begin
  select * into v_note from public.notifications n where n.id = p_id and n.claim_id = p_claim_id for update;
  if not found then
    return;
  end if;
  v_final := v_note.attempts >= 3;
  v_next := case when v_final then 'failed'::public.delivery_status else 'pending'::public.delivery_status end;
  update public.notifications n
     set push_status = case when v_note.push_status <> 'sending' or p_push is null then n.push_status
                            when p_push = 'failed' then v_next else p_push end,
         sms_status = case when v_note.sms_status <> 'sending' or p_sms is null then n.sms_status
                           when p_sms = 'failed' then v_next else p_sms end,
         email_status = case when v_note.email_status <> 'sending' or p_email is null then n.email_status
                             when p_email = 'failed' then v_next else p_email end,
         last_error = left(p_error, 200),
         claim_id = null,
         claimed_until = null
   where n.id = p_id;
  if v_final and v_note.critical and v_note.sms_status = 'sending' and p_sms = 'failed' then
    perform private.file_ops_issue('function notify-dispatch', p_id::text, 'critical_sms_failed', left(p_error, 200));
  end if;
end;
$$;

-- A push token Expo says is no longer registered goes (section 7).
create or replace function public.drop_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = p_token;
$$;

-- What each Edge Function writes when it finishes (section 6).
create or replace function public.record_job_run(p_job text, p_started_at timestamptz, p_ok boolean, p_counts jsonb default '{}'::jsonb, p_error_code text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.job_runs (job, started_at, ok, counts, error_code)
  values (p_job, p_started_at, p_ok, coalesce(p_counts, '{}'::jsonb), p_error_code);
$$;

-- The app registers this phone's push token for the signed-in person, taking it from any account
-- that had it, and removes it at sign-out (section 4.7).
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    perform private.wfp_refuse('not_signed_in', 401);
  end if;
  if p_token is null or char_length(p_token) not between 10 and 300 or p_platform is null or p_platform not in ('android', 'ios') then
    perform private.wfp_refuse('push_token_invalid', 400);
  end if;
  insert into public.push_tokens (token, profile_id, platform, last_seen_at)
  values (p_token, v_uid, p_platform, private.app_now())
  on conflict (token) do update set profile_id = excluded.profile_id, platform = excluded.platform, last_seen_at = excluded.last_seen_at;
end;
$$;

create or replace function public.remove_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and profile_id = auth.uid();
$$;

-- Account deletion now also drops the person's push tokens and unread notices (section 7: deletes
-- push tokens); notices already read stay, holding ids only.
create or replace function private.anonymise_profile(p_profile_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.profiles
     set full_name = null,
         phone_e164 = null,
         email = null,
         active_role = null,
         time_zone = default,
         quiet_start = default,
         quiet_end = default,
         status = 'deleted',
         deleted_at = private.app_now()
   where id = p_profile_id
     and status <> 'deleted';
  update public.consents
     set withdrawn_at = private.app_now()
   where profile_id = p_profile_id
     and withdrawn_at is null;
  delete from public.admin_users where profile_id = p_profile_id;
  delete from public.push_tokens where profile_id = p_profile_id;
  delete from public.notifications where recipient_id = p_profile_id and read_at is null;
end;
$$;

-- The schedule (section 6). pg_cron runs the tick as the job's owner.
select cron.schedule('notify_dispatch', '* * * * *', 'select private.notify_dispatch_tick()');

-- Access (sections 3 and 8): the inbox is the recipient's own, and they may only mark a notice
-- read; inserts come from database functions only. Push tokens are read through RLS and written
-- through the commands. job_runs is the admin's. The service role gets only the dispatcher's
-- functions, never the tables.
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;
alter table public.job_runs enable row level security;

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()) or (select private.auth_is_admin()));
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

grant select on public.push_tokens to authenticated;
create policy push_tokens_select on public.push_tokens for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.auth_is_admin()));

grant select on public.job_runs to authenticated;
create policy job_runs_select on public.job_runs for select to authenticated
  using ((select private.auth_is_admin()));

grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.remove_push_token(text) to authenticated;
grant execute on function public.redeem_dispatch_token(text, text) to service_role;
grant execute on function public.claim_notifications(uuid, integer) to service_role;
grant execute on function public.report_notification(uuid, uuid, public.delivery_status, public.delivery_status, public.delivery_status, text) to service_role;
grant execute on function public.drop_push_token(text) to service_role;
grant execute on function public.record_job_run(text, timestamptz, boolean, jsonb, text) to service_role;
