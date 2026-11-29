-- storage-sweep's side in the database (P3 build sheet, step 4; PLAN.md sections 6 and 7; ENG-7,
-- ENG-8). The every-15-minutes job calls the function when files are marked for deletion; the
-- function claims the marks with a lease, deletes the files through the Storage API, the only way
-- Supabase allows, and reports back. A mark counts as done only once Storage no longer holds its
-- file, whatever the function says. Copying new files to the second store waits for the owner's
-- choice of store (D-BACKUP).

-- The function claims up to 1,000 marks for 2 minutes; a claim that lapses returns them to the queue
-- (section 6, Functions claim their own work).
create function public.claim_storage_deletions(p_claim_id uuid, p_limit integer default 1000)
returns table (bucket_id text, name text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_claim_id is null or p_limit is null or p_limit not between 1 and 1000 then
    perform private.wfp_refuse('claim_invalid', 400);
  end if;
  return query
  update private.storage_deletions d
     set claim_id = p_claim_id, claimed_until = private.app_now() + interval '2 minutes'
   where (d.bucket_id, d.name) in (
     select x.bucket_id, x.name from private.storage_deletions x
     where x.deleted_at is null and (x.claimed_until is null or x.claimed_until < private.app_now())
     order by x.marked_at
     limit p_limit
     for update skip locked
   )
  returning d.bucket_id, d.name;
end;
$$;

-- The function's report: each claimed mark whose file Storage no longer holds is done, and the rest
-- are let go for the next run. Answers how many are done.
create function public.report_storage_deletions(p_claim_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_done integer;
begin
  if p_claim_id is null then
    perform private.wfp_refuse('claim_invalid', 400);
  end if;
  update private.storage_deletions d
     set deleted_at = private.app_now(), claim_id = null, claimed_until = null
   where d.claim_id = p_claim_id
     and not exists (select from storage.objects o where o.bucket_id = d.bucket_id and o.name = d.name);
  get diagnostics v_done = row_count;
  update private.storage_deletions d set claim_id = null, claimed_until = null where d.claim_id = p_claim_id;
  return v_done;
end;
$$;

-- The job (section 6): when marks are due, it calls storage-sweep through pg_net with a fresh
-- single-use token; when none are, it makes no call. The functions' base URL comes from Vault
-- (`functions_url`), as for notify_dispatch; without it the job records that and does nothing.
create function private.storage_sweep_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_url text;
  v_due integer;
begin
  select count(*) into v_due from private.storage_deletions d
   where d.deleted_at is null and (d.claimed_until is null or d.claimed_until < private.app_now());
  if v_due = 0 then
    return;
  end if;
  begin
    select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'functions_url';
  exception when others then
    v_url := null;
  end;
  if v_url is null or v_url = '' then
    insert into public.job_runs (job, started_at, finished_at, ok, counts, error_code)
    values ('storage_sweep', v_started, clock_timestamp(), false, jsonb_build_object('due', v_due), 'functions_url_missing');
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/storage-sweep',
    headers := jsonb_build_object('content-type', 'application/json', 'x-dispatch-token', private.mint_dispatch_token('storage-sweep')),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;

grant execute on function public.claim_storage_deletions(uuid, integer) to service_role;
grant execute on function public.report_storage_deletions(uuid) to service_role;

-- Every 15 minutes, at 4, 19, 34 and 49 past the hour, clear of the other jobs.
select cron.schedule('storage_sweep', '4-59/15 * * * *', 'select private.storage_sweep_tick()');
