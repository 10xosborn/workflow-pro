-- The per-number cap on sign-in codes (P1 sign-in, step 4; PLAN.md section 7): take_rate_limit counts
-- uses per bucket, key and window, only the service role may call it, and nobody reads the counts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Runs one statement as a Data API role; returns 'ok' and the rows read, the code of a refusal, or
-- the SQLSTATE of any other error (as in 05_accounts_test.sql).
create function pg_temp.run_as(p_role text, p_sql text) returns text
language plpgsql
as $$
declare
  v_rows bigint;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', p_role)::text, true);
  execute format('set local role %I', p_role);
  execute p_sql;
  get diagnostics v_rows = row_count;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return 'ok ' || v_rows;
exception
  when sqlstate 'PGRST' then
    return sqlerrm::jsonb ->> 'code';
  when others then
    return sqlstate;
end;
$$;

-- A sample key: the SHA-256 of a test number, as send-sms sends it.
create function pg_temp.key(p_text text) returns text language sql as $$ select encode(extensions.digest(p_text, 'sha256'), 'hex') $$;

set local app.now = '2026-11-17 10:05:00+00';
select is(
  array(select public.take_rate_limit('sms_code', pg_temp.key('+233200000001'), 3, 3600) from generate_series(1, 4)),
  array[true, true, true, false],
  'a number gets as many codes as the limit allows in a window, then no more'
);
select is(
  public.take_rate_limit('sms_code', pg_temp.key('+233200000002'), 3, 3600),
  true,
  'another number has its own count'
);
select is(
  public.take_rate_limit('step_up', pg_temp.key('+233200000001'), 3, 3600),
  true,
  'and so does another bucket'
);

set local app.now = '2026-11-17 11:00:00+00';
select is(
  public.take_rate_limit('sms_code', pg_temp.key('+233200000001'), 3, 3600),
  true,
  'the next window, by the app clock, starts a new count'
);
select is(
  (select count from public.rate_limits where bucket = 'sms_code' and key_hash = pg_temp.key('+233200000001') and window_start = '2026-11-17 10:00:00+00'),
  4,
  'each window keeps its own count, the refused use included'
);
set local app.now = '';

select is(
  array[
    pg_temp.run_as('service_role', $$ select public.take_rate_limit('sms_code', 'not-a-hash', 3, 3600) $$),
    pg_temp.run_as('service_role', $$ select public.take_rate_limit('sms_code', repeat('a', 64), 0, 3600) $$),
    pg_temp.run_as('service_role', $$ select public.take_rate_limit('', repeat('a', 64), 3, 3600) $$)
  ],
  array['rate_limit_invalid', 'rate_limit_invalid', 'rate_limit_invalid'],
  'a key that is not a hash, a limit under one or an empty bucket is refused'
);
select is(
  pg_temp.run_as('service_role', $$ select public.take_rate_limit('sms_code', repeat('b', 64), 3, 3600) $$),
  'ok 1',
  'the service role may count a use'
);
select is(
  array[
    pg_temp.run_as('authenticated', $$ select public.take_rate_limit('sms_code', repeat('c', 64), 3, 3600) $$),
    pg_temp.run_as('anon', $$ select public.take_rate_limit('sms_code', repeat('c', 64), 3, 3600) $$)
  ],
  array['42501', '42501'],
  'a signed-in or signed-out caller may not'
);
select is(
  array[
    pg_temp.run_as('authenticated', 'select from public.rate_limits'),
    pg_temp.run_as('service_role', 'select from public.rate_limits')
  ],
  array['42501', '42501'],
  'nobody reads the counts through the API, the service role included'
);

select * from finish();
rollback;
