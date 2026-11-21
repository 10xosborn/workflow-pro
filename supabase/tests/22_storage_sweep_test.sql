-- storage-sweep's side in the database (supabase/migrations/20261121090700_storage_sweep.sql; P3
-- build sheet, step 4; ENG-7, ENG-8).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- As in 12_crew_test.sql: one statement as a Data API role, returning 'ok <rows>', a refusal code or
-- a SQLSTATE.
create function pg_temp.run_as(p_role text, p_sub uuid, p_sql text, p_claims jsonb default '{}') returns text
language plpgsql
as $$
declare
  v_rows bigint;
begin
  perform set_config(
    'request.jwt.claims',
    (jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub, 'aal', 'aal1')) || p_claims)::text,
    true
  );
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

-- Three marks: two waiting, one storage-sweep finished. One waiting file is still in Storage.
insert into private.storage_deletions (bucket_id, name, reason, marked_at, deleted_at) values
  ('site-photos', 'c-1/p-1.jpg', 'photo_pending', '2026-12-07 02:45+00', null),
  ('site-photos', 'c-1/p-2.jpg', 'photo_pending', '2026-12-07 02:45+00', null),
  ('site-photos', 'c-1/p-0.jpg', 'photo_pending', '2026-12-01 02:45+00', '2026-12-01 03:04+00');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('site-photos', 'c-1/p-2.jpg', 'w', '{"size": 1, "mimetype": "image/jpeg"}');
set local app.now = '2026-12-07 03:04:00+00';

-- 1. The lease (section 6, Functions claim their own work).
select is(
  pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000f1', $$ select * from public.claim_storage_deletions('c7000000-0000-4000-8000-000000000001') $$),
  '42501', 'only the service role claims marks');
select is(
  pg_temp.run_as('service_role', null, $$ select * from public.claim_storage_deletions('c7000000-0000-4000-8000-000000000001', 0) $$),
  'claim_invalid', 'a claim takes between 1 and 1,000 marks');
select is(
  pg_temp.run_as('service_role', null, $$ select * from public.claim_storage_deletions('c7000000-0000-4000-8000-000000000001') $$),
  'ok 2', 'the function claims the two waiting marks, not the finished one');
select is(
  pg_temp.run_as('service_role', null, $$ select * from public.claim_storage_deletions('c7000000-0000-4000-8000-000000000002') $$),
  'ok 0', 'while the lease holds, no other run takes them');

-- 2. The report: a mark is done only once Storage no longer holds its file.
select is(
  pg_temp.run_as('service_role', null, $$ select public.report_storage_deletions('c7000000-0000-4000-8000-000000000001') $$),
  'ok 1', 'the report answers');
select is(
  (select array_agg(row(name, deleted_at, claim_id)::text order by name) from private.storage_deletions where deleted_at is null or name <> 'c-1/p-0.jpg'),
  array[
    row('c-1/p-1.jpg', '2026-12-07 03:04+00'::timestamptz, null::uuid)::text,
    row('c-1/p-2.jpg', null::timestamptz, null::uuid)::text
  ],
  'the mark whose file is gone is done; the one whose file Storage still holds is let go for the next run'
);
set local app.now = '2026-12-07 03:20:00+00';
select is(
  pg_temp.run_as('service_role', null, $$ select * from public.claim_storage_deletions('c7000000-0000-4000-8000-000000000003') $$),
  'ok 1', 'the next run claims it again');

-- 3. The job: no call while nothing is due, none without the functions' URL, and with it a call
-- carrying only a single-use token.
set local app.now = '2026-12-07 03:21:00+00';
create temporary table queued_before on commit drop as select count(*) as n from net.http_request_queue;
do $$ begin perform private.storage_sweep_tick(); end $$;
select is(
  (select count(*) from net.http_request_queue) - (select n from queued_before),
  0::bigint,
  'while the only waiting mark is claimed, the job makes no call'
);
set local app.now = '2026-12-07 03:30:00+00';
do $$ begin perform private.storage_sweep_tick(); end $$;
select is(
  (select error_code from public.job_runs where job = 'storage_sweep' order by finished_at desc limit 1),
  'functions_url_missing',
  'once it''s due again, without the functions URL in Vault the job records why and calls nothing'
);
do $$ begin perform vault.create_secret('http://host.docker.internal:54321/functions/v1', 'functions_url'); perform private.storage_sweep_tick(); end $$;
select is(
  (select jsonb_build_object(
     'url', q.url,
     'headers', (select array_agg(k order by k) from jsonb_object_keys(q.headers) as k),
     'token', (q.headers ->> 'x-dispatch-token') ~ '^[0-9a-f]{64}$')
   from net.http_request_queue q order by q.id desc limit 1),
  jsonb_build_object('url', 'http://host.docker.internal:54321/functions/v1/storage-sweep', 'headers', array['content-type', 'x-dispatch-token'], 'token', true),
  'with it, pg_net''s queue holds a call to storage-sweep with only a single-use token'
);
select ok(exists (select from cron.job where jobname = 'storage_sweep' and schedule = '4-59/15 * * * *'), 'the job runs every 15 minutes');

select * from finish();
rollback;
