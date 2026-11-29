-- The foundation (PLAN.md, section 16, Phase 0 step 4; section 3, Conventions for the database):
-- the extensions, the revoked default grants, the private schema, and the helpers every later
-- migration uses. It creates no table.

-- PostGIS for site pins and distances, in `extensions` so it stays out of `public`; with
-- search_path = '', its types and functions are schema-qualified (section 3).
create extension if not exists postgis with schema extensions;

-- pg_cron runs the scheduled System functions (section 6). It makes its own `cron` schema.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- pg_net lets those jobs call Edge Functions. It makes its own `net` schema; registering it in
-- `extensions` keeps it out of `public`.
create extension if not exists pg_net with schema extensions;

-- `if not exists` skips an extension that is already installed, even in another schema (one
-- enabled into `public` from the dashboard, say). Stop instead, so that drift is fixed, not kept.
do $$
declare
  v_misplaced text;
begin
  select string_agg(extname || ' in ' || extnamespace::regnamespace::text, ', ')
    into v_misplaced
  from pg_extension
  where (extname in ('postgis', 'pg_net') and extnamespace <> 'extensions'::regnamespace)
     or (extname = 'pg_cron' and extnamespace <> 'pg_catalog'::regnamespace);
  if v_misplaced is not null then
    raise exception 'extensions in the wrong schema: %', v_misplaced
      using hint = 'Move each into the schema this migration names (drop and re-create it), then run it again.';
  end if;
end;
$$;

-- Nothing is callable or writable unless granted (section 3). Postgres grants execute on every new
-- function to PUBLIC, and Supabase grants every new table, sequence and function in `public` to
-- `anon`, `authenticated` and `service_role`. These revoke all of it, as Supabase's guide gives
-- them; the function revoke has no `in schema`, because a schema-scoped one leaves Postgres's
-- global default in place. Revoking from `service_role` too keeps local, CI and the hosted projects
-- alike whatever the platform's own default is, so each table grants every role it needs by name,
-- `service_role` included where an Edge Function uses it.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;

-- System functions and the RLS helpers live in `private`, which PostgREST doesn't expose
-- (section 3). No client role may use it until a helper needs a grant.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

-- The time every time-dependent function reads (section 6, Testing time). Here it is plain now(),
-- so no setting or session can shift it in dev or prod. Local and CI tests swap in a shifted
-- version from supabase/test-setup/app_now.sql and put this one back after; it is never a
-- migration. Policies and scans call it as `(select private.app_now())`, so it runs once per
-- statement, not once per row.
create or replace function private.app_now()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select now();
$$;

-- How every command refuses (section 2, item 8): PostgREST's custom error, so the response carries
-- the HTTP status and a JSON body with the stable code. The message is the code too, because the
-- app maps each code to its i18n line and no copy lives in SQL. `details` holds the parameters and
-- the caller's request id as JSON text, and the request id comes back as a response header. The
-- body reaches the Postgres log, so parameters hold ids, states and times, never personal data
-- (CLAUDE.md). Raising rolls back the whole transaction (section 3, Writes that must survive a
-- refusal).
create or replace function private.wfp_refuse(p_code text, p_status integer default 400, p_params jsonb default '{}'::jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_request_id text;
begin
  -- A refusal without a code, or with a status that isn't an error, is a bug in the caller: fail
  -- loudly, rather than send PostgREST a body it can't read or a success status.
  if p_code is null or p_status is null or p_status not between 400 and 599 then
    raise exception 'wfp_refuse needs a code and a 4xx or 5xx status, not % and %', p_code, p_status;
  end if;

  -- The caller's request id, if it's a plain short id. Anything else is left out, not echoed into
  -- a header and the log.
  begin
    v_request_id := substring(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-request-id' from '^[A-Za-z0-9._-]{1,64}$');
  exception when others then
    v_request_id := null;
  end;

  raise sqlstate 'PGRST' using
    message = jsonb_build_object(
      'code', p_code,
      'message', p_code,
      'details', jsonb_build_object('params', coalesce(p_params, '{}'::jsonb), 'request_id', v_request_id)::text
    )::text,
    detail = jsonb_build_object(
      'status', p_status,
      'headers', case when v_request_id is null then '{}'::jsonb else jsonb_build_object('x-request-id', v_request_id) end
    )::text;
end;
$$;

-- Mutable tables keep `updated_at` with this trigger (section 3).
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
