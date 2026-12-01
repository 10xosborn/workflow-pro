-- Slice 1.2's /review fixes (the owner's answers of 29 Nov 2026, in docs/DECISIONS.md): a worker
-- holds at most 10 portrait files at once, so one account can't grow the bucket without bound, and
-- the daily cleanup marks every file due rather than the first 1,000.

-- How many files the caller holds in their own portraits folder, marked for deletion or not. The
-- upload rule counts through it, as definer, because it must count every file, not only the ones
-- the caller's read rule shows.
create function private.portrait_files_held()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects o
  where o.bucket_id = 'portraits' and o.name like (auth.uid()::text || '/%');
$$;
grant execute on function private.portrait_files_held() to authenticated;

-- Redefined from 20261129100000_worker_profile.sql: the site-photos rule is unchanged, and the
-- portraits rule gains the limit.
drop policy objects_upload on storage.objects;
create policy objects_upload on storage.objects for insert to authenticated
  with check (
    (
      bucket_id = 'site-photos'
      and exists (
        select from public.photos f
        where f.storage_path = name and f.upload_status = 'pending' and f.contract_id in (select private.my_contract_ids())
      )
    )
    or (
      bucket_id = 'portraits'
      and (storage.foldername(name))[1] = (select auth.uid())::text
      and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
      and (select private.is_active_worker())
      and (select private.portrait_files_held()) < 10
    )
  );

-- Redefined from 20261129100000_worker_profile.sql: every file due is marked in one run. With at
-- most 10 files a worker, that's bounded by the number of workers.
create or replace function private.portraits_unused_cleanup()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_marked integer;
begin
  insert into private.storage_deletions (bucket_id, name, reason, marked_at)
  select o.bucket_id, o.name, 'portrait_unused', v_now
  from storage.objects o
  where o.bucket_id = 'portraits'
    and o.created_at <= v_now - interval '1 day'
    and not exists (select from public.profiles p where p.portrait_path = o.name)
    and not exists (select from private.storage_deletions d where d.bucket_id = o.bucket_id and d.name = o.name)
  on conflict (bucket_id, name) do nothing;
  get diagnostics v_marked = row_count;
  perform private.job_run_finish('portraits_unused_cleanup', v_started, jsonb_build_object('marked', v_marked));
end;
$$;
