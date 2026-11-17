-- Puts back the plain app_now() after the tests: `npm run db:test` runs this last, so the local
-- database matches the migrations again and `supabase db diff` can't carry the test version into a
-- new migration. scripts/supabase-files.test.mjs keeps this identical to the migration's version.
create or replace function private.app_now()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select now();
$$;
