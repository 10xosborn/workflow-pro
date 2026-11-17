-- First, because later tests shift the clock: the test version of app_now() is installed (PLAN.md,
-- section 6, Testing time). If this fails, run `npm run db:test`, which installs
-- supabase/test-setup/app_now.sql before the tests.
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

set local app.now = '2026-11-20 07:30:00+00';
select is(
  private.app_now(),
  '2026-11-20 07:30:00+00'::timestamptz,
  'error[dev_app_now_missing] the shifted app_now() is installed (fix: npm run db:test)'
);

set local app.now = '';
select ok(private.app_now() = now(), 'with no shift set, app_now() is the transaction''s own time');

select * from finish();
rollback;
