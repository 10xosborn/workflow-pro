-- Who may upload and read site photos, and the site record's jobs (P3 build sheet, step 4; PLAN.md
-- sections 4, 6 and 8; ENG-7, ENG-8, ENG-13, CEO-18, R3-44, SR-14, SR-74).

-- 1. The site-photos bucket's rules (section 8). A file is read by whoever may read its photo row:
-- the worker on their own contract, the project's organisation, every worker with an active
-- contract on the project for a spot's reference photo, and the admin with aal2. The policy reads
-- through the photos table's own rules, so the two can't drift apart. A file is uploaded only by the
-- worker whose photo row is waiting for it, at that row's path: begin_photo and
-- begin_reference_photo have checked the window, the spot and the check-in. There are no update or
-- delete rules, so no file is overwritten or deleted through the API; storage-sweep deletes with the
-- service role (ENG-8).
create policy site_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'site-photos' and exists (select from public.photos f where f.storage_path = name));

create policy site_photos_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'site-photos'
    and exists (
      select from public.photos f
      where f.storage_path = name and f.upload_status = 'pending' and f.contract_id in (select private.my_contract_ids())
    )
  );

-- 2. Section 6's rules for every job, built once (ENG-7): a job takes its start time, handles each
-- due row in its own block, files an ops issue for a row that fails (which alerts the admin), and
-- records what it did in job_runs, which scheduler_heartbeat reads.
create function private.job_run_start()
returns timestamptz
language sql
volatile
set search_path = ''
as $$
  select clock_timestamp();
$$;

-- The finish time is the clock's, not the transaction's start, which `now()` would give.
create function private.job_run_finish(p_job text, p_started_at timestamptz, p_counts jsonb, p_failed integer default 0)
returns void
language sql
set search_path = ''
as $$
  insert into public.job_runs (job, started_at, finished_at, ok, counts, error_code)
  values (p_job, p_started_at, clock_timestamp(), coalesce(p_failed, 0) = 0,
          coalesce(p_counts, '{}'::jsonb) || jsonb_build_object('failed', coalesce(p_failed, 0)),
          case when coalesce(p_failed, 0) > 0 then 'row_failed' end);
$$;

-- One row a job couldn't handle: its id, the SQLSTATE and the constraint's name, never the error's
-- message, which can quote a row's values (section 4.7: codes and constraint names only).
create function private.job_row_failed(p_job text, p_ref text, p_sqlstate text, p_constraint text)
returns void
language sql
set search_path = ''
as $$
  insert into public.ops_issues (source, ref, code, message)
  values (p_job, p_ref, coalesce(nullif(p_sqlstate, ''), 'unknown'), nullif(p_constraint, ''));
$$;

-- 3. checkins_autoclose, every 5 minutes (section 6; R3-44): an open check-in closes at the end of
-- its photo window, the end of that day's working hours if it began before them or 12 hours after
-- it, recorded as the automatic check-out of that kind. A manual check-out captured earlier still
-- replaces it when it arrives (record_check_out).
create index check_ins_open_window_idx on public.check_ins (photo_window_ends_at) where out_kind is null;

create function private.checkins_autoclose()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_due record;
  v_closed integer := 0;
  v_failed integer := 0;
  v_sqlstate text;
  v_constraint text;
begin
  for v_due in
    select i.id from public.check_ins i
    where i.out_kind is null and i.photo_window_ends_at <= v_now
    order by i.photo_window_ends_at
    limit 1000
    for update skip locked
  loop
    begin
      update public.check_ins i
         set out_kind = private.auto_check_out_kind(c.working_days, c.hours_end, i.device_at),
             out_device_at = i.photo_window_ends_at,
             out_received_at = v_now
        from public.contracts c
       where i.id = v_due.id and c.id = i.contract_id and i.out_kind is null;
      if found then
        v_closed := v_closed + 1;
      end if;
    exception when others then
      get stacked diagnostics v_sqlstate = returned_sqlstate, v_constraint = constraint_name;
      v_failed := v_failed + 1;
      perform private.job_row_failed('checkins_autoclose', v_due.id::text, v_sqlstate, v_constraint);
    end;
  end loop;
  perform private.job_run_finish('checkins_autoclose', v_started, jsonb_build_object('closed', v_closed), v_failed);
end;
$$;

-- 4. Files marked for deletion (ENG-8): SQL never deletes a Storage object. The jobs mark files here;
-- storage-sweep deletes each through the Storage API and records it, and the marks go 30 days later.
create table private.storage_deletions (
  bucket_id text not null,
  name text not null,
  reason text not null check (reason ~ '^[a-z][a-z_]*$'),
  marked_at timestamptz not null,
  claim_id uuid,
  claimed_until timestamptz,
  deleted_at timestamptz,
  primary key (bucket_id, name)
);
create index storage_deletions_due_idx on private.storage_deletions (marked_at) where deleted_at is null;

-- 5. photos_pending_cleanup, daily at 02:45 (section 6; CEO-18): a photo still pending 14 days after
-- it was begun (its receive time, which begin_photo sets) has its uploaded file, if any, marked for
-- storage-sweep, and goes once no file is left: the phone keeps its capture 14 days too, and one it
-- sends again later begins again and is judged late (section 12). A reference photo's waiting
-- reference goes with it, so the site lead can take another.
create function private.photos_pending_cleanup()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_due record;
  v_marked integer := 0;
  v_deleted integer := 0;
  v_failed integer := 0;
  v_sqlstate text;
  v_constraint text;
begin
  for v_due in
    select f.id, f.storage_path from public.photos f
    where f.upload_status = 'pending' and f.received_at <= v_now - interval '14 days'
    order by f.received_at
    limit 1000
    for update skip locked
  loop
    begin
      if exists (select from storage.objects o where o.bucket_id = 'site-photos' and o.name = v_due.storage_path) then
        insert into private.storage_deletions (bucket_id, name, reason, marked_at)
        values ('site-photos', v_due.storage_path, 'photo_pending', v_now)
        on conflict (bucket_id, name) do nothing;
        if found then
          v_marked := v_marked + 1;
        end if;
      else
        delete from public.photo_spot_references r where r.photo_id = v_due.id and r.status = 'proposed';
        delete from public.photos f where f.id = v_due.id;
        v_deleted := v_deleted + 1;
      end if;
    exception when others then
      get stacked diagnostics v_sqlstate = returned_sqlstate, v_constraint = constraint_name;
      v_failed := v_failed + 1;
      perform private.job_row_failed('photos_pending_cleanup', v_due.id::text, v_sqlstate, v_constraint);
    end;
  end loop;
  perform private.job_run_finish('photos_pending_cleanup', v_started, jsonb_build_object('marked', v_marked, 'deleted', v_deleted), v_failed);
end;
$$;

-- 6. The daily clean-up, from its latest body (20261119110000_crew.sql), now also clears the command
-- log after 30 days (ENG-13) and the deletion marks storage-sweep finished 30 days ago.
create or replace function private.housekeeping_purge()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := clock_timestamp();
  v_now timestamptz := private.app_now();
  v_rate_limits integer;
  v_read integer;
  v_unread integer;
  v_job_runs integer;
  v_invites_expired integer;
  v_invites_cleared integer;
  v_commands integer;
  v_deletions integer;
begin
  delete from public.rate_limits where window_start < v_now - interval '1 day';
  get diagnostics v_rate_limits = row_count;
  delete from public.notifications where read_at is not null and created_at < v_now - interval '90 days';
  get diagnostics v_read = row_count;
  delete from public.notifications where read_at is null and created_at < v_now - interval '180 days';
  get diagnostics v_unread = row_count;
  delete from public.job_runs where finished_at < v_now - interval '90 days';
  get diagnostics v_job_runs = row_count;
  update public.crew_invites set status = 'expired', ended_at = expires_at where status = 'sent' and expires_at <= v_now;
  get diagnostics v_invites_expired = row_count;
  update public.crew_invites
     set phone_e164 = null, name_given = null
   where worker_id is null and ended_at < v_now - interval '30 days' and (phone_e164 is not null or name_given is not null);
  get diagnostics v_invites_cleared = row_count;
  delete from private.command_log where created_at < v_now - interval '30 days';
  get diagnostics v_commands = row_count;
  delete from private.storage_deletions where deleted_at < v_now - interval '30 days';
  get diagnostics v_deletions = row_count;
  -- Section 6, Success means the work ran: the job records what it removed.
  insert into public.job_runs (job, started_at, ok, counts)
  values ('housekeeping_purge', v_started, true, jsonb_build_object(
    'rate_limits', v_rate_limits,
    'notifications_read', v_read,
    'notifications_unread', v_unread,
    'job_runs', v_job_runs,
    'crew_invites_expired', v_invites_expired,
    'crew_invites_cleared', v_invites_cleared,
    'command_log', v_commands,
    'storage_deletions', v_deletions
  ));
end;
$$;

-- 7. The schedule (section 6), on minutes that keep clear of the other jobs: checkins_autoclose at 2,
-- 7, 12 and so on past each hour; photos_pending_cleanup daily at 02:45, apart from
-- housekeeping_purge at 03:30.
select cron.schedule('checkins_autoclose', '2-59/5 * * * *', 'select private.checkins_autoclose()');
select cron.schedule('photos_pending_cleanup', '45 2 * * *', 'select private.photos_pending_cleanup()');
