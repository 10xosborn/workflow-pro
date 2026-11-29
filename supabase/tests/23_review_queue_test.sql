-- The admin's review queue (supabase/migrations/20261121090800_review_queue.sql; P3 build sheet,
-- step 8; PLAN.md section 5.9; CEO-14).
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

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

create function pg_temp.as_admin(p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000f5', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

create function pg_temp.as_person(p_who text, p_now text, p_sql text) returns text
language plpgsql
as $$
begin
  perform set_config('app.now', p_now, true);
  return pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || p_who)::uuid, p_sql);
end;
$$;

-- What the admin's read gives, as JSON.
create function pg_temp.admin_reads(p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
begin
  perform set_config('request.jwt.claims', '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000f5", "aal": "aal2", "wfp_admin": true}', true);
  set local role authenticated;
  execute p_sql into v;
  reset role;
  return v;
end;
$$;

create function pg_temp.done(p_result text) returns void
language plpgsql
as $$
begin
  if p_result is distinct from 'ok 1' then
    raise exception 'a setup step answered %', p_result;
  end if;
end;
$$;

-- A check-in at the project's approximate point with the given times.
create function pg_temp.check_in(p_who text, p_id text, p_contract uuid, p_t private.capture_times, p_mocked boolean default false) returns text
language plpgsql
as $$
declare
  v_point extensions.geography := (select p.approx_point from public.contracts c join public.projects p on p.id = c.project_id where c.id = p_contract);
begin
  return pg_temp.as_person(p_who, p_t.received_at::text, format(
    $q$ select * from public.record_check_in(%L::uuid, %L::uuid, %L::timestamptz, %L::timestamptz, %L::float8, %L::float8, 6, %L::boolean,
          %L::bigint, %L::bigint, %L::timestamptz, %L::timestamptz, %L::timestamptz, %L::bigint, null) $q$,
    p_id, p_contract, p_t.device_at, p_t.device_at, extensions.st_y(v_point::extensions.geometry), extensions.st_x(v_point::extensions.geometry),
    p_mocked, p_t.uptime_ms_capture, p_t.uptime_ms_upload, p_t.device_at_upload, p_t.anchor_server_at, p_t.anchor_device_at, p_t.anchor_uptime_ms));
end;
$$;

-- Captured at p_at and sent at once, with uptime 50,000,000 ms and an anchor 10 minutes before.
create function pg_temp.online(p_at text) returns private.capture_times
language sql
as $$
  select row(p_at::timestamptz, p_at::timestamptz + interval '3 seconds', p_at::timestamptz, 50000000::bigint, 50003000::bigint,
             p_at::timestamptz + interval '3 seconds', p_at::timestamptz - interval '10 minutes', p_at::timestamptz - interval '10 minutes',
             49400000::bigint)::private.capture_times
$$;

-- A photo begun, uploaded and completed: taken at p_at with uptime p_uptime, sent at p_sent with the
-- clock right.
create function pg_temp.photo(p_who text, p_id text, p_check_in text, p_spot text, p_at text, p_uptime bigint, p_sent text) returns text
language plpgsql
as $$
declare
  v_result text;
  v_upload bigint := p_uptime + (extract(epoch from p_sent::timestamptz - p_at::timestamptz) * 1000)::bigint;
begin
  v_result := pg_temp.as_person(p_who, p_sent, format(
    $q$ select * from public.begin_photo(%L::uuid, %L::uuid, %L::uuid, %L::timestamptz, %s, null, null, null, 180000, %L, 1600::smallint, 1200::smallint, null) $q$,
    p_id, p_check_in, p_spot, p_at, p_uptime, repeat('b', 64)));
  if v_result <> 'ok 1' then
    return v_result;
  end if;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  select 'site-photos', f.storage_path, '00000000-0000-4000-8000-0000000000' || p_who, '{"size": 180000, "mimetype": "image/jpeg"}'
  from public.photos f where f.id = p_id::uuid;
  return pg_temp.as_person(p_who, (p_sent::timestamptz + interval '5 seconds')::text, format(
    $q$ select * from public.complete_photo(%L::uuid, %s, %L::timestamptz) $q$, p_id, v_upload + 5000, p_sent::timestamptz + interval '5 seconds'));
end;
$$;

-- An open check-in closing at the end of its working day, as checkins_autoclose closes it.
create function pg_temp.closed(p_id text) returns void
language sql
as $$
  update public.check_ins set out_kind = 'auto_end_of_hours', out_device_at = photo_window_ends_at, out_received_at = photo_window_ends_at
   where id = p_id::uuid and out_kind is null
$$;

create function pg_temp.item_of(p_subject_id text) returns uuid
language sql
as $$ select id from public.review_items where check_in_id = p_subject_id::uuid or photo_id = p_subject_id::uuid $$;

-- The people: f1 the client, f3 Kwame (the site lead), f2 Kofi (crew), f5 the platform admin.
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000f1', '233200900611', now()),
  ('00000000-0000-4000-8000-0000000000f2', '233200900622', now()),
  ('00000000-0000-4000-8000-0000000000f3', '233200900633', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000f5', 'admin23@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Efua Mensah' where id = '00000000-0000-4000-8000-0000000000f1';
update public.profiles set is_worker = true, active_role = 'worker'
 where id in ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000f3');
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000f5');
do $$
declare
  v_place uuid := (select id from public.places where name = 'Kasoa' and kind = 'town' limit 1);
  v_mason uuid := (select id from public.trades where slug = 'mason');
  v_crew record;
begin
  perform pg_temp.done(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000f1', format(
    $q$ select public.create_project('68000000-0000-4000-8000-000000000001', 'House at Kasoa', %L, null, null, 31::smallint, '07:00', '16:00', null) $q$, v_place)));
  perform pg_temp.done(pg_temp.as_admin($q$ select public.set_project_pilot('68000000-0000-4000-8000-000000000001', true) $q$));
  for v_crew in select * from (values ('f2', 'Kofi'), ('f3', 'Kwame')) as v (who, name) loop
    perform pg_temp.done(pg_temp.as_admin(format(
      $q$ select public.invite_crew_member(%L, '68000000-0000-4000-8000-000000000001', %L, %L, %L, 'daily', 7000, null, 31::smallint, '07:00', '16:00', '2026-11-23') $q$,
      '77000000-0000-4000-8000-0000000000' || v_crew.who, '+2332009006' || right(v_crew.who, 1) || right(v_crew.who, 1), v_crew.name, v_mason)));
    perform pg_temp.done(pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-0000000000' || v_crew.who)::uuid,
      format($q$ select public.confirm_crew_invite(%L) $q$, '77000000-0000-4000-8000-0000000000' || v_crew.who)));
  end loop;
end
$$;
create temporary table ct on commit drop as
select
  (select id from public.contracts where crew_invite_id = '77000000-0000-4000-8000-0000000000f2') as x,
  (select id from public.contracts where crew_invite_id = '77000000-0000-4000-8000-0000000000f3') as w;
insert into public.consents (profile_id, kind, version)
select p, k::public.consent_kind, 1
from unnest(array['00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000f3']::uuid[]) p,
     unnest(array['location_at_check_in', 'site_photos']) k;
update public.settings set value = '"2026-01-05"' where key = 'lenient_week_start';

-- Monday: Kwame checks in, is made site lead, and "Front wall" goes live. Kofi checks in at 15:00 but
-- sends it the next morning (late), with a photo of the wall that rides along with it. On Wednesday
-- his phone reports a test location; on Thursday a photo of his sends late on its own.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('f3', '8b000000-0000-4000-8000-000000000001', (select w from ct), pg_temp.online('2026-11-23 07:00+00')));
  perform pg_temp.done(pg_temp.as_person('f1', '2026-11-23 07:01+00', format(
    $q$ select public.set_site_lead('68000000-0000-4000-8000-000000000001', null, 'c8000000-0000-4000-8000-000000000001', %L) $q$, (select w from ct))));
  perform pg_temp.done(pg_temp.as_person('f3', '2026-11-23 07:02+00',
    $q$ select public.propose_photo_spot('97000000-0000-4000-8000-000000000001', '68000000-0000-4000-8000-000000000001', 'Front wall') $q$));
  perform pg_temp.done(pg_temp.as_person('f3', '2026-11-23 07:03:05+00',
    $q$ select * from public.begin_reference_photo('aa000000-0000-4000-8000-000000000001', '97000000-0000-4000-8000-000000000001', '2026-11-23 07:03+00', 1000, null, null, null, 180000, repeat('c', 64), 1600::smallint, 1200::smallint) $q$));
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  select 'site-photos', storage_path, '00000000-0000-4000-8000-0000000000f3', '{"size": 180000, "mimetype": "image/jpeg"}'
  from public.photos where id = 'aa000000-0000-4000-8000-000000000001';
  perform pg_temp.done(pg_temp.as_person('f3', '2026-11-23 07:03:10+00',
    $q$ select * from public.complete_photo('aa000000-0000-4000-8000-000000000001', 11000, '2026-11-23 07:03:10+00') $q$));
  perform pg_temp.done(pg_temp.as_person('f1', '2026-11-23 07:04+00',
    $q$ select public.approve_photo_spot('97000000-0000-4000-8000-000000000001', 'proposed', 'c8000000-0000-4000-8000-000000000002') $q$));

  perform pg_temp.done(pg_temp.check_in('f2', '8c000000-0000-4000-8000-000000000001', (select x from ct),
    row('2026-11-23 15:00+00', '2026-11-24 07:30+00', '2026-11-23 15:00+00', 10000000, 69400000, '2026-11-24 07:30+00',
        '2026-11-23 14:00+00', '2026-11-23 14:00+00', 6400000)::private.capture_times));
  perform pg_temp.done(pg_temp.photo('f2', 'ab000000-0000-4000-8000-000000000001', '8c000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000001', '2026-11-23 15:30+00', 11800000, '2026-11-24 07:31+00'));
  perform pg_temp.closed('8c000000-0000-4000-8000-000000000001');
  perform pg_temp.done(pg_temp.check_in('f2', '8c000000-0000-4000-8000-000000000002', (select x from ct), pg_temp.online('2026-11-25 07:05+00'), true));
  perform pg_temp.closed('8c000000-0000-4000-8000-000000000002');
  perform pg_temp.done(pg_temp.check_in('f2', '8c000000-0000-4000-8000-000000000003', (select x from ct), pg_temp.online('2026-11-26 07:05+00')));
  perform pg_temp.done(pg_temp.photo('f2', 'ab000000-0000-4000-8000-000000000003', '8c000000-0000-4000-8000-000000000003',
    '97000000-0000-4000-8000-000000000001', '2026-11-26 09:00+00', 56900000, '2026-11-27 07:00+00'));
  perform pg_temp.closed('8c000000-0000-4000-8000-000000000003');
end
$$;

-- 1. The queue: the admin only, with aal2 (section 8; SR-1).
select is(pg_temp.as_person('f1', '2026-11-27 08:00+00', $$ select public.review_queue() $$), 'admin_required', 'the client reads no review queue');
select is(pg_temp.run_as('authenticated', '00000000-0000-4000-8000-0000000000f5', $$ select public.review_queue() $$, '{"wfp_admin": true}'),
  'admin_required', 'nor does the admin without aal2');
create temporary table queue on commit drop as select pg_temp.admin_reads('select public.review_queue()') as v;
select is(
  (select array_agg((e ->> 'subject') || ' ' || (e -> 'reasons')::text || ' ' || (e ->> 'worker_name') order by e -> 'capture' ->> 'device_at')
   from queue, jsonb_array_elements(v) e),
  array['check_in ["late"] Kofi', 'check_in ["test_location"] Kofi', 'photo ["late"] Kofi'],
  'it holds each open item with its reasons and the crew member: the late check-in, the test location, the photo sent late on its own'
);
select is(
  (select e -> 'capture' -> 'photos' -> 0 ->> 'id' from queue, jsonb_array_elements(v) e where e -> 'capture' ->> 'id' = '8c000000-0000-4000-8000-000000000001'),
  'ab000000-0000-4000-8000-000000000001',
  'a held check-in shows its photos inline'
);
select is((select review_status::text from public.photos where id = 'ab000000-0000-4000-8000-000000000001'), 'held',
  'its photo is held with it, under its item');

-- 2. One decision (section 5.9).
select is(pg_temp.as_admin(format($$ select public.decide_review_item(%L, 7, 'c8000000-0000-4000-8000-000000000003', 'accepted', 'Checked with the client') $$,
    pg_temp.item_of('8c000000-0000-4000-8000-000000000001'))),
  'state_changed', 'a version other than the one the queue showed answers state_changed');
select is(pg_temp.as_admin(format($$ select public.decide_review_item(%L, 1, 'c8000000-0000-4000-8000-000000000004', 'accepted', '  ') $$,
    pg_temp.item_of('8c000000-0000-4000-8000-000000000001'))),
  'reason_required', 'a decision needs a reason');
select is(pg_temp.as_admin(format($$ select public.decide_review_item(%L, 1, 'c8000000-0000-4000-8000-000000000005', 'accepted', 'Checked with the client') $$,
    pg_temp.item_of('8c000000-0000-4000-8000-000000000001'))),
  'ok 1', 'the admin accepts the late check-in');
select is(
  (select row(r.status, r.version, r.decided_by, r.decision_note, i.review_status, f.review_status)::text
   from public.review_items r join public.check_ins i on i.id = r.check_in_id join public.photos f on f.id = 'ab000000-0000-4000-8000-000000000001'
   where r.check_in_id = '8c000000-0000-4000-8000-000000000001'),
  row('accepted', 2, '00000000-0000-4000-8000-0000000000f5'::uuid, 'Checked with the client', 'accepted', 'accepted')::text,
  'the item records the decision; the check-in and the photo riding along now count'
);
select is(
  (select row(
     (select count(*) from public.audit_log where action = 'review_decided' and entity_id = pg_temp.item_of('8c000000-0000-4000-8000-000000000001')::text),
     (select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-0000000000f2' and type = 'review.decided'
        and dedupe_key = 'review.decided:' || pg_temp.item_of('8c000000-0000-4000-8000-000000000001') || ':2'))::text),
  row(1::bigint, 1::bigint)::text,
  'the decision is audited, and the worker is told'
);
select is(pg_temp.as_admin(format($$ select public.decide_review_item(%L, 2, 'c8000000-0000-4000-8000-000000000006', 'rejected', 'Wrong day') $$,
    pg_temp.item_of('8c000000-0000-4000-8000-000000000001'))),
  'transition_not_allowed', 'a decided item isn''t decided again: it''s reopened first');
select is(pg_temp.as_person('f1', '2026-11-27 08:00+00', format($$ select public.decide_review_item(%L, 2, 'c8000000-0000-4000-8000-000000000007', 'rejected', 'No') $$,
    pg_temp.item_of('8c000000-0000-4000-8000-000000000001'))),
  'admin_required', 'only the admin decides');

-- 3. Reopening, after the undo has passed (section 5.9).
select is(pg_temp.as_admin(format($$ select public.reopen_review_item(%L, 2, 'c8000000-0000-4000-8000-000000000008', 'Accepted by mistake') $$,
    pg_temp.item_of('8c000000-0000-4000-8000-000000000001'))),
  'ok 1', 'the admin reopens a decision with a reason');
select is(
  (select row(r.status, r.version, r.decided_by, r.decision_note, i.review_status, f.review_status,
              (select count(*) from public.audit_log a where a.action = 'review_reopened' and a.entity_id = r.id::text))::text
   from public.review_items r join public.check_ins i on i.id = r.check_in_id join public.photos f on f.id = 'ab000000-0000-4000-8000-000000000001'
   where r.check_in_id = '8c000000-0000-4000-8000-000000000001'),
  row('open', 3, null::uuid, null::text, 'held', 'held', 1::bigint)::text,
  'it''s open again, the check-in and its photo are held again, and the reopening is audited'
);

-- 4. A stretch in one decision, all or nothing (CEO-14).
select is(pg_temp.as_admin(format($$ select public.decide_review_stretch('c8000000-0000-4000-8000-000000000009', %L, 'accepted', 'Late sync after a day without signal') $$,
    jsonb_build_array(
      jsonb_build_object('id', pg_temp.item_of('8c000000-0000-4000-8000-000000000001'), 'version', 3),
      jsonb_build_object('id', pg_temp.item_of('ab000000-0000-4000-8000-000000000003'), 'version', 9)))),
  'stretch_changed', 'if any item changed since the queue showed it, the stretch answers stretch_changed');
select is((select status::text from public.review_items where check_in_id = '8c000000-0000-4000-8000-000000000001'), 'open', 'and nothing was decided');
select is(pg_temp.as_admin(format($$ select public.decide_review_stretch('c8000000-0000-4000-8000-00000000000a', %L, 'accepted', 'Late sync') $$,
    jsonb_build_array(
      jsonb_build_object('id', pg_temp.item_of('8c000000-0000-4000-8000-000000000001'), 'version', 3),
      jsonb_build_object('id', pg_temp.item_of('8c000000-0000-4000-8000-000000000001'), 'version', 3)))),
  'stretch_invalid', 'a stretch names each item once');
select is(pg_temp.as_admin(format($$ select public.decide_review_stretch('c8000000-0000-4000-8000-00000000000b', %L, 'accepted', 'Late sync after a day without signal') $$,
    jsonb_build_array(
      jsonb_build_object('id', pg_temp.item_of('8c000000-0000-4000-8000-000000000001'), 'version', 3),
      jsonb_build_object('id', pg_temp.item_of('ab000000-0000-4000-8000-000000000003'), 'version', 1)))),
  'ok 1', 'with the versions the queue showed, the stretch is decided');
select is(
  (select array_agg(row(r.subject, r.status, r.version)::text order by r.subject) from public.review_items r
   where r.id in (pg_temp.item_of('8c000000-0000-4000-8000-000000000001'), pg_temp.item_of('ab000000-0000-4000-8000-000000000003'))),
  array[row('check_in', 'accepted', 4)::text, row('photo', 'accepted', 2)::text],
  'each item in it records its own decision'
);

-- 5. A rejected check-in's photo sent later follows it, so it can't count.
select is(pg_temp.as_admin(format($$ select public.decide_review_item(%L, 1, 'c8000000-0000-4000-8000-00000000000c', 'rejected', 'A test location was on') $$,
    pg_temp.item_of('8c000000-0000-4000-8000-000000000002'))),
  'ok 1', 'the admin rejects the test-location check-in');
do $$
begin
  perform pg_temp.done(pg_temp.photo('f2', 'ab000000-0000-4000-8000-000000000002', '8c000000-0000-4000-8000-000000000002',
    '97000000-0000-4000-8000-000000000001', '2026-11-25 09:00+00', 56900000, '2026-11-25 09:00:05+00'));
end
$$;
select is(
  (select row(f.review_status, (select count(*) from public.review_items r where r.photo_id = f.id))::text
   from public.photos f where f.id = 'ab000000-0000-4000-8000-000000000002'),
  row('rejected', 0::bigint)::text,
  'a photo of a rejected check-in, sent after the decision, takes the rejection and no item of its own'
);

-- 6. The "Marked" list: check-ins that counted with a mark the admin should see.
do $$
begin
  perform pg_temp.done(pg_temp.check_in('f2', '8c000000-0000-4000-8000-000000000004', (select x from ct),
    row('2026-11-30 07:10+00', '2026-11-30 09:00+00', '2026-11-30 07:10+00', 1000000, 7600000, '2026-11-30 09:00+00', null, null, null)::private.capture_times));
end
$$;
select is(
  (select array_agg((e ->> 'id') || ' ' || (e -> 'marks')::text) from jsonb_array_elements(pg_temp.admin_reads($$ select public.marked_check_ins('2026-11-01') $$)) e),
  array['8c000000-0000-4000-8000-000000000004 ["no_clock_anchor"]'],
  'a check-in sent offline with no clock anchor is listed with its mark'
);

-- 7. The lenient week's readout (P3-2; SR-70): 95th percentiles, rounded up to the next 10 m.
insert into public.check_ins (id, contract_id, worker_id, project_id, device_at, received_at, point, accuracy_m, distance_m, pin_version, pin_status, pin_method,
                              photo_window_ends_at, ghana_date, passed, review_status, payload_hash, out_kind, out_device_at, out_received_at)
select ('8d000000-0000-4000-8000-00000000000' || n)::uuid, (select x from ct), '00000000-0000-4000-8000-0000000000f2', '68000000-0000-4000-8000-000000000001',
       d.at, d.at, p.approx_point, d.accuracy, d.distance, case when d.distance is null then null else 1 end,
       case when d.distance is null then null else 'confirmed' end::public.site_pin_status,
       case when d.distance is null then null else 'gps' end::public.pin_method,
       d.at + interval '8 hours', (d.at at time zone 'Africa/Accra')::date, true, 'none', repeat('e', 64), 'manual', d.at + interval '8 hours', d.at + interval '8 hours'
from (values (1, '2026-01-05 07:00+00'::timestamptz, 5.0, 10.0), (2, '2026-01-06 07:00+00', 8.0, 20.0), (3, '2026-01-07 07:00+00', 33.0, 47.0), (4, '2026-01-08 07:00+00', 12.0, null))
       as d (n, at, accuracy, distance),
     public.projects p
where p.id = '68000000-0000-4000-8000-000000000001';
insert into public.capture_flags (subject, subject_id, flags, device_model)
select 'check_in', ('8d000000-0000-4000-8000-00000000000' || n)::uuid, '{lenient_week}', case when n = 4 then 'itel A70' else 'Pixel 7' end
from generate_series(1, 4) n;
create temporary table readout on commit drop as select pg_temp.admin_reads('select public.lenient_week_readout()') as v;
select is(
  (select v -> 'overall' from readout),
  '{"check_ins": 4, "measured": 3, "distance_p95_m": 44.3, "distance_limit_m": 50, "distance_floor": false, "accuracy_p95_m": 29.9, "accuracy_limit_m": 30}'::jsonb,
  'overall: the 95th percentile of the distances measured and of every accuracy, each rounded up to the next 10 m'
);
select is(
  (select array_agg((e ->> 'device_model') || ' ' || (e ->> 'check_ins') || ' ' || coalesce(e ->> 'distance_limit_m', '-') || ' ' || (e ->> 'accuracy_limit_m'))
   from readout, jsonb_array_elements(v -> 'by_model') e),
  array['Pixel 7 3 50 40', 'itel A70 1 - 20'],
  'and by phone model, most check-ins first'
);

-- The suggested geofence's floor (the owner's answer of 28 Nov 2026, FINDING-020): readings all on
-- the pin suggest the pilot geofence, 50 m, not 0 m, and say the floor applied.
insert into public.check_ins (id, contract_id, worker_id, project_id, device_at, received_at, point, accuracy_m, distance_m, pin_version, pin_status, pin_method,
                              photo_window_ends_at, ghana_date, passed, review_status, payload_hash, out_kind, out_device_at, out_received_at)
select ('8d000000-0000-4000-8000-00000000000' || n)::uuid, (select x from ct), '00000000-0000-4000-8000-0000000000f2', '68000000-0000-4000-8000-000000000001',
       d.at, d.at, p.approx_point, 6.0, d.distance, 1, 'confirmed'::public.site_pin_status, 'gps'::public.pin_method,
       d.at + interval '8 hours', (d.at at time zone 'Africa/Accra')::date, true, 'none', repeat('e', 64), 'manual', d.at + interval '8 hours', d.at + interval '8 hours'
from (values (5, '2026-01-09 07:00+00'::timestamptz, 0.0), (6, '2026-01-10 07:00+00', 1.0), (7, '2026-01-12 07:00+00', 2.0)) as d (n, at, distance),
     public.projects p
where p.id = '68000000-0000-4000-8000-000000000001';
insert into public.capture_flags (subject, subject_id, flags, device_model)
select 'check_in', ('8d000000-0000-4000-8000-00000000000' || n)::uuid, '{lenient_week}', 'Tecno Spark 20'
from generate_series(5, 7) n;
select is(
  (select (e ->> 'distance_limit_m') || ' ' || (e ->> 'distance_floor')
   from jsonb_array_elements(pg_temp.admin_reads('select public.lenient_week_readout()') -> 'by_model') e
   where e ->> 'device_model' = 'Tecno Spark 20'),
  '50 true',
  'readings all on the pin suggest the pilot geofence, 50 m, and say the floor applied'
);

select * from finish();
rollback;
