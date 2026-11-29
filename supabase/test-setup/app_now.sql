-- The test version of app_now() (PLAN.md, section 6, Testing time), for local and CI databases
-- only. `npm run db:test` installs it before the pgTAP tests and puts the plain one back after
-- (app_now_plain.sql), so `supabase db diff` never sees it. It is never a migration, and
-- promote-prod checks that prod's app_now() is the plain one. A test shifts the clock for its own
-- transaction, relative to now so the test never goes stale:
--   select set_config('app.now', (now() + interval '7 days')::text, true);
create or replace function private.app_now()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now());
$$;
