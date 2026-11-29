-- The daily cleanup (PLAN.md section 6, housekeeping_purge; the P1 review, 18 Nov 2026), for the
-- tables that exist so far: rate-limit windows older than a day, read notices after 90 days and
-- unread ones after 180, and job runs after 90 days. The rest of PLAN's list (step-up codes, the
-- command log, provider events) joins this job with the slice that adds each table.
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
begin
  delete from public.rate_limits where window_start < v_now - interval '1 day';
  get diagnostics v_rate_limits = row_count;
  delete from public.notifications where read_at is not null and created_at < v_now - interval '90 days';
  get diagnostics v_read = row_count;
  delete from public.notifications where read_at is null and created_at < v_now - interval '180 days';
  get diagnostics v_unread = row_count;
  delete from public.job_runs where finished_at < v_now - interval '90 days';
  get diagnostics v_job_runs = row_count;
  -- Section 6, Success means the work ran: the job records what it removed.
  insert into public.job_runs (job, started_at, ok, counts)
  values ('housekeeping_purge', v_started, true, jsonb_build_object(
    'rate_limits', v_rate_limits,
    'notifications_read', v_read,
    'notifications_unread', v_unread,
    'job_runs', v_job_runs
  ));
end;
$$;

-- Daily at 03:30. pg_cron keeps UTC, which is Ghana time.
select cron.schedule('housekeeping_purge', '30 3 * * *', 'select private.housekeeping_purge()');
