-- The test version of app_now() (PLAN.md, section 6, Testing time), for local and CI databases
-- only: `npm run db:test` installs it before the pgTAP tests. It is never a migration, and
-- promote-prod checks that prod's app_now() is the plain one. A test shifts the clock for its own
-- transaction only:
--   set local app.now = '2026-11-20 07:30:00+00';
create or replace function private.app_now()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now());
$$;
