-- Documents (slice 1.3, steps 1 to 4; PLAN.md sections 4.1, 6, 8 and 13; SR-33, SR-50): uploads
-- closed until the owner opens them, the documents bucket, the rules a worker's document follows,
-- who reads it, the admin's decision, badges, taking a document back, expiry, retention, the unused
-- files' cleanup and account deletion.
begin;
create extension if not exists pgtap with schema extensions;
select plan(75);

-- As in 26_worker_profile_test.sql: one statement as a Data API role. Returns 'ok' and the row
-- count, a wfp_refuse code, or the SQLSTATE of any other error.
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

-- One of this test's people, by the last three digits of their id.
create function pg_temp.as_user(p_who text, p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-000000000' || p_who)::uuid, p_sql) $$;

-- The admin, as the panel calls: a two-factor session with the admin claim.
create function pg_temp.as_admin(p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000275', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

-- A file in a person's documents folder, put there as the bucket's owner would, so a test can name
-- it without going through the upload rule.
create function pg_temp.file(p_who text, p_file text) returns text
language sql
as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('documents', '00000000-0000-4000-8000-000000000' || p_who || '/' || p_file || '.jpg',
          '00000000-0000-4000-8000-000000000' || p_who, '{"size": 200000, "mimetype": "image/jpeg"}')
  returning name;
$$;

-- The people:
--   271 Kofi, a worker who verifies who he is     272 Adwoa, another worker
--   273 Yaa, an employer, not a worker             274 Ebo, who hasn't chosen a role yet
--   275 the platform admin
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000271', '233200927001', now()),
  ('00000000-0000-4000-8000-000000000272', '233200927002', now()),
  ('00000000-0000-4000-8000-000000000273', '233200927003', now()),
  ('00000000-0000-4000-8000-000000000274', '233200927004', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000275', 'admin27@example.com', now());
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Kofi Mensah' where id = '00000000-0000-4000-8000-000000000271';
update public.profiles set is_worker = true, active_role = 'worker', full_name = 'Adwoa Boateng' where id = '00000000-0000-4000-8000-000000000272';
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Yaa Asantewaa' where id = '00000000-0000-4000-8000-000000000273';
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-000000000275');
insert into public.worker_profiles (profile_id) values ('00000000-0000-4000-8000-000000000271'), ('00000000-0000-4000-8000-000000000272');

-- The Ghana clock stands at Tuesday 1 Dec 2026, 09:00, until the jobs below.
do $$ begin perform set_config('app.now', '2026-12-01 09:00+00', true); end $$;

-- 1. The settings, and the switch: closed until the owner confirmed the data-protection steps (their
-- answers of 1 and 3 Dec 2026), open since.
select is((select value from public.settings where key = 'id_uploads_open'), 'true'::jsonb, 'ID uploads are open');
select ok((select public from public.settings where key = 'id_uploads_open'), 'the app can read whether they are open');
select is((select value from public.settings where key = 'id_image_retention_days'), '90'::jsonb, 'ID images are kept 90 days after the decision');
-- Closed again, the switch still holds everything back.
update public.settings set value = 'false' where key = 'id_uploads_open';
select is(
  pg_temp.as_user('271', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('documents', auth.uid() || '/27100000-0000-4000-8000-000000000001.jpg', auth.uid()::text, '{"size": 200000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'while closed, the bucket takes no upload'
);
select is(
  pg_temp.as_user('271', format($$ insert into public.documents (owner_profile_id, type, front_path) values (auth.uid(), 'selfie', %L) $$,
    pg_temp.file('271', '27100000-0000-4000-8000-0000000000f0'))),
  'id_uploads_closed',
  'and the database takes no document'
);

update public.settings set value = 'true' where key = 'id_uploads_open';

-- 2. The bucket (step 2): a worker's own folder, a new name each time, at most 20 files held.
select is(
  pg_temp.as_user('271', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('documents', auth.uid() || '/27100000-0000-4000-8000-000000000001.jpg', auth.uid()::text, '{"size": 200000, "mimetype": "image/jpeg"}') $$),
  'ok 1',
  'once open, Kofi uploads to his own folder'
);
select is(
  pg_temp.as_user('271', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('documents', '00000000-0000-4000-8000-000000000272/27100000-0000-4000-8000-000000000002.jpg', auth.uid()::text, '{"size": 200000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'not to another worker''s'
);
select is(
  pg_temp.as_user('271', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('documents', auth.uid() || '/ghana-card.jpg', auth.uid()::text, '{"size": 200000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'nor under a name of his own making'
);
select is(
  pg_temp.as_user('274', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('documents', auth.uid() || '/27400000-0000-4000-8000-000000000001.jpg', auth.uid()::text, '{"size": 200000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'and someone who hasn''t chosen a role uploads none (an employer may since combined slice 1)'
);
do $$ begin perform pg_temp.file('272', format('27200000-0000-4000-8000-%s', lpad(n::text, 12, '0'))) from generate_series(100, 119) n; end $$;
select is(
  pg_temp.as_user('272', $$ insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('documents', auth.uid() || '/27200000-0000-4000-8000-000000000999.jpg', auth.uid()::text, '{"size": 200000, "mimetype": "image/jpeg"}') $$),
  '42501',
  'a worker holding 20 files uploads no more'
);

-- 3. A worker's document (step 1): the rules a direct insert follows.
create temporary table files on commit drop as
select
  pg_temp.file('271', '27100000-0000-4000-8000-0000000000a1') as card_front,
  pg_temp.file('271', '27100000-0000-4000-8000-0000000000a2') as card_back,
  pg_temp.file('271', '27100000-0000-4000-8000-0000000000a3') as selfie,
  pg_temp.file('271', '27100000-0000-4000-8000-0000000000a4') as selfie_again,
  pg_temp.file('271', '27100000-0000-4000-8000-0000000000a5') as nvti,
  pg_temp.file('271', '27100000-0000-4000-8000-0000000000a6') as other_cert,
  pg_temp.file('271', '27100000-0000-4000-8000-0000000000a7') as passport,
  pg_temp.file('271', '27100000-0000-4000-8000-0000000000a8') as spare,
  pg_temp.file('272', '27200000-0000-4000-8000-0000000000b1') as adwoa_card,
  pg_temp.file('273', '27300000-0000-4000-8000-0000000000c1') as yaa_card;
grant select on files to authenticated;

select is(
  pg_temp.as_user('271', $$ insert into public.documents (id, owner_profile_id, type, front_path, back_path)
    select '27d00000-0000-4000-8000-000000000001', auth.uid(), 'ghana_card', card_front, card_back from files $$),
  'ok 1',
  'Kofi adds his Ghana Card, both sides'
);
select results_eq(
  $$ select status::text, version, reviewed_at is null from public.documents where id = '27d00000-0000-4000-8000-000000000001' $$,
  $$ values ('pending', 1, true) $$,
  'it waits for review, with no decision'
);
select is(
  (select payload ->> 'count' from public.notifications where recipient_id = '00000000-0000-4000-8000-000000000275' and type = 'admin.document_waiting'),
  '1',
  'the admin is emailed that a document waits, with a count and no name'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path, back_path)
    select auth.uid(), 'ghana_card', passport, spare from files $$),
  'document_pending',
  'a second Ghana Card while the first waits is refused, by name'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path, back_path)
    select auth.uid(), 'passport', passport, spare from files $$),
  'document_sides',
  'a passport takes one photo, its photo page'
);
select is(
  pg_temp.as_user('272', $$ insert into public.documents (owner_profile_id, type, front_path)
    select auth.uid(), 'ghana_card', adwoa_card from files $$),
  'document_sides',
  'and a Ghana Card takes both sides'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path)
    select auth.uid(), 'other_cert', other_cert from files $$),
  'document_label',
  'another certificate needs its name'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, label, front_path)
    select auth.uid(), 'nvti_cert', 'NVTI', nvti from files $$),
  'document_label',
  'and only that kind takes one'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path, expires_on)
    select auth.uid(), 'selfie', selfie, '2027-06-30' from files $$),
  'document_expiry_invalid',
  'only a certificate has an expiry date'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path, expires_on)
    select auth.uid(), 'nvti_cert', nvti, '2026-11-30' from files $$),
  'document_expiry_invalid',
  'and it can''t have passed'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path)
    values (auth.uid(), 'selfie', auth.uid() || '/27100000-0000-4000-8000-0000000000ee.jpg') $$),
  'document_not_uploaded',
  'a photo that never arrived is refused'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path)
    select auth.uid(), 'selfie', adwoa_card from files $$),
  'document_not_uploaded',
  'as is another worker''s file'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path)
    select auth.uid(), 'selfie', card_front from files $$),
  'document_not_uploaded',
  'and a photo another document already holds'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path)
    select auth.uid(), 'business_registration', spare from files $$),
  'document_type_not_allowed',
  'business documents wait for employer setup (1.4)'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path, status)
    select auth.uid(), 'selfie', selfie, 'approved' from files $$),
  '42501',
  'nobody inserts an approved document (SR-33)'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path, reviewed_by)
    select auth.uid(), 'selfie', selfie, auth.uid() from files $$),
  '42501',
  'nor names a reviewer'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (owner_profile_id, type, front_path)
    select '00000000-0000-4000-8000-000000000272', 'selfie', adwoa_card from files $$),
  '42501',
  'nor adds one for someone else'
);
select is(
  -- A photo in their own folder, so the insert rule refuses rather than the photo check.
  pg_temp.as_user('274', format($$ insert into public.documents (owner_profile_id, type, front_path) values (auth.uid(), 'selfie', %L) $$,
    pg_temp.file('274', '27400000-0000-4000-8000-000000000002'))),
  '42501',
  'and someone who hasn''t chosen a role adds none, even with a photo in their folder'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (id, owner_profile_id, type, front_path)
    select '27d00000-0000-4000-8000-000000000002', auth.uid(), 'selfie', selfie from files $$),
  'ok 1',
  'Kofi adds a selfie'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (id, owner_profile_id, type, front_path, expires_on)
    select '27d00000-0000-4000-8000-000000000003', auth.uid(), 'nvti_cert', nvti, '2027-06-30' from files $$),
  'ok 1',
  'an NVTI certificate, valid to the end of June 2027'
);
select is(
  pg_temp.as_user('271', $$ insert into public.documents (id, owner_profile_id, type, label, front_path)
    select '27d00000-0000-4000-8000-000000000004', auth.uid(), 'other_cert', '  City & Guilds  ', other_cert from files $$),
  'ok 1',
  'and another certificate, with its name'
);
select is((select label from public.documents where id = '27d00000-0000-4000-8000-000000000004'), 'City & Guilds', 'the name is kept trimmed');
select is(
  pg_temp.as_user('271', $$ update public.documents set status = 'approved' where id = '27d00000-0000-4000-8000-000000000002' $$),
  '42501',
  'a worker changes no document'
);
select is(
  pg_temp.as_user('271', $$ delete from public.documents where id = '27d00000-0000-4000-8000-000000000002' $$),
  '42501',
  'and deletes none directly'
);

-- 4. Who reads them (section 8; SR-50): their uploader and the admin only.
select is(pg_temp.as_user('271', $$ select from public.documents $$), 'ok 4', 'Kofi reads his own four documents');
select is(pg_temp.as_user('272', $$ select from public.documents where owner_profile_id = '00000000-0000-4000-8000-000000000271' $$), 'ok 0', 'another worker reads none of them');
select is(pg_temp.as_admin($$ select from public.documents where owner_profile_id = '00000000-0000-4000-8000-000000000271' $$), 'ok 4', 'the admin reads them all');
select is(
  pg_temp.as_user('272', $$ select from storage.objects where bucket_id = 'documents' and name like '00000000-0000-4000-8000-000000000271/%' $$),
  'ok 0',
  'another worker reads none of his files'
);
select isnt(
  pg_temp.as_admin($$ select from storage.objects where bucket_id = 'documents' and name like '00000000-0000-4000-8000-000000000271/%' $$),
  'ok 0',
  'the admin reads them, for the panel''s signed links'
);

-- 5. The admin's decision (step 1; section 14's verification queue).
select is(
  pg_temp.as_user('271', $$ select public.review_document('27d00000-0000-4000-8000-000000000001', 1, gen_random_uuid(), 'approved', null, null) $$),
  'admin_required',
  'only the admin decides'
);
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000001', 7, gen_random_uuid(), 'approved', null, null) $$),
  'state_changed',
  'a decision on a version that changed is refused'
);
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000001', 1, '27c00000-0000-4000-8000-000000000001', 'approved', null, null) $$),
  'ok 1',
  'the admin approves the Ghana Card'
);
select results_eq(
  $$ select status::text, version, reviewed_by::text, delete_after from public.documents where id = '27d00000-0000-4000-8000-000000000001' $$,
  $$ values ('approved', 2, '00000000-0000-4000-8000-000000000275', '2027-03-01 09:00+00'::timestamptz) $$,
  'approved by the admin, its images due to go 90 days on'
);
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000001', 1, '27c00000-0000-4000-8000-000000000001', 'approved', null, null) $$),
  'ok 1',
  'the same decision sent again returns the first answer'
);
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000001', 2, gen_random_uuid(), 'rejected', 'blurred', null) $$),
  'transition_not_allowed',
  'a decided document isn''t decided again'
);
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000002', 1, gen_random_uuid(), 'rejected', null, null) $$),
  'reject_reason_required',
  'a rejection needs a reason'
);
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000002', 1, gen_random_uuid(), 'rejected', 'other', null) $$),
  'reason_required',
  'and "other" a note'
);
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000002', 1, gen_random_uuid(), 'rejected', 'selfie_mismatch', null) $$),
  'ok 1',
  'the admin rejects the selfie: it doesn''t match the card'
);
select results_eq(
  $$ select status::text, reject_code::text, delete_after from public.documents where id = '27d00000-0000-4000-8000-000000000002' $$,
  $$ values ('rejected', 'selfie_mismatch', '2027-03-01 09:00+00'::timestamptz) $$,
  'rejected with its reason, its image due to go 90 days on'
);
select results_eq(
  $$ select type, payload ->> 'reject_code' from public.notifications where recipient_id = '00000000-0000-4000-8000-000000000271' and type like 'document.%' order by created_at, type $$,
  $$ values ('document.approved', null::text), ('document.rejected', 'selfie_mismatch') $$,
  'Kofi is told of each decision'
);
select is(
  (select count(*)::integer from public.audit_log where action = 'review_document' and reason = 'selfie_mismatch'),
  1,
  'the audit log keeps the decision and its reason code'
);
select is((select badges from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000271'), '{}'::text[], 'no badge yet: the selfie wasn''t accepted');

select is(
  pg_temp.as_user('271', $$ insert into public.documents (id, owner_profile_id, type, front_path)
    select '27d00000-0000-4000-8000-000000000005', auth.uid(), 'selfie', selfie_again from files $$),
  'ok 1',
  'Kofi takes his selfie again; the rejected one stays as history'
);
do $$ begin
  perform pg_temp.as_admin($q$ select public.review_document('27d00000-0000-4000-8000-000000000005', 1, gen_random_uuid(), 'approved', null, null) $q$);
  perform pg_temp.as_admin($q$ select public.review_document('27d00000-0000-4000-8000-000000000003', 1, gen_random_uuid(), 'approved', null, null) $q$);
  perform pg_temp.as_admin($q$ select public.review_document('27d00000-0000-4000-8000-000000000004', 1, gen_random_uuid(), 'approved', null, null) $q$);
end $$;
select results_eq(
  $$ select badges, other_certificates from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000271' $$,
  $$ values ('{id_verified,nvti_cert,other_cert}'::text[], '{"City & Guilds"}'::text[]) $$,
  'the card shows "ID verified" and both certificates, the other one by its name'
);
select is(
  (select delete_after from public.documents where id = '27d00000-0000-4000-8000-000000000003'),
  null,
  'an approved certificate''s image stays while it''s valid'
);

-- 6. Taking a document back while it waits (step 1).
select is(
  pg_temp.as_user('271', $$ insert into public.documents (id, owner_profile_id, type, front_path)
    select '27d00000-0000-4000-8000-000000000006', auth.uid(), 'passport', passport from files $$),
  'ok 1',
  'Kofi adds his passport too'
);
select is(pg_temp.as_user('272', $$ select public.remove_document('27d00000-0000-4000-8000-000000000006') $$), 'document_missing', 'nobody else takes it back');
select is(pg_temp.as_user('271', $$ select public.remove_document('27d00000-0000-4000-8000-000000000001') $$), 'document_not_pending', 'a decided document can''t be taken back');
select is(pg_temp.as_user('271', $$ select public.remove_document('27d00000-0000-4000-8000-000000000006') $$), 'ok 1', 'but one still waiting can');
select ok(
  not exists (select from public.documents where id = '27d00000-0000-4000-8000-000000000006')
    and exists (select from private.storage_deletions where bucket_id = 'documents' and name = (select passport from files) and reason = 'document_removed'),
  'it''s gone, and its photo is marked for storage-sweep'
);

-- 7. Retention and expiry (step 3; the owner's answers of 1 Dec 2026).
do $$ begin perform set_config('app.now', '2027-02-28 09:00+00', true); perform private.documents_retention(); end $$;
select isnt((select front_path from public.documents where id = '27d00000-0000-4000-8000-000000000001'), null, 'before 90 days, the Ghana Card''s images stay');
do $$ begin perform set_config('app.now', '2027-03-02 09:00+00', true); perform private.documents_retention(); end $$;
select results_eq(
  $$ select status::text, front_path is null and back_path is null, files_deleted_at is not null from public.documents where id = '27d00000-0000-4000-8000-000000000001' $$,
  $$ values ('approved', true, true) $$,
  'after 90 days its images go, and the approval stays'
);
select is(
  (select count(*)::integer from private.storage_deletions where bucket_id = 'documents' and reason = 'document_retention'),
  4,
  'both sides of the card and both selfies, approved and rejected, are marked for storage-sweep'
);
select is((select badges from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000271'), '{id_verified,nvti_cert,other_cert}'::text[], 'and the badge outlives the images');
select isnt((select front_path from public.documents where id = '27d00000-0000-4000-8000-000000000003'), null, 'a valid certificate''s image stays');

do $$ begin perform set_config('app.now', '2027-06-30 22:00+00', true); perform private.documents_expire(); end $$;
select is((select status::text from public.documents where id = '27d00000-0000-4000-8000-000000000003'), 'approved', 'the certificate is valid through its last day');
do $$ begin perform set_config('app.now', '2027-07-01 09:00+00', true); perform private.documents_expire(); perform private.documents_retention(); end $$;
select results_eq(
  $$ select status::text, front_path is null from public.documents where id = '27d00000-0000-4000-8000-000000000003' $$,
  $$ values ('expired', true) $$,
  'the day after, it has expired and its image is gone'
);
select results_eq(
  $$ select badges from public.worker_cards where worker_id = '00000000-0000-4000-8000-000000000271' $$,
  $$ values ('{id_verified,other_cert}'::text[]) $$,
  'its badge goes'
);
select ok(
  exists (select from public.notifications where recipient_id = '00000000-0000-4000-8000-000000000271' and type = 'document.expired'),
  'and Kofi is told'
);

-- A file no document names is marked a day after its upload; a named one isn't.
do $$ begin perform set_config('app.now', (now() + interval '2 days')::text, true); perform private.documents_unused_cleanup(); end $$;
select ok(
  exists (select from private.storage_deletions where bucket_id = 'documents' and name = (select spare from files) and reason = 'document_unused')
    and not exists (select from private.storage_deletions where bucket_id = 'documents' and name = (select other_cert from files)),
  'an upload no document names is marked for storage-sweep, and a named one isn''t'
);

-- Regression: a certificate that expired while it waited could be approved, so its worker was told
-- "approved", then "expired" that night. Found by /review on 2026-12-02.
do $$ begin perform set_config('app.now', '2027-08-01 09:00+00', true); end $$;
select is(
  pg_temp.as_user('271', format($$ insert into public.documents (id, owner_profile_id, type, front_path, expires_on)
    values ('27d00000-0000-4000-8000-000000000007', auth.uid(), 'site_safety_card', %L, '2027-08-31') $$,
    pg_temp.file('271', '27100000-0000-4000-8000-0000000000a9'))),
  'ok 1',
  'Kofi adds a site safety card, valid to the end of August 2027'
);
do $$ begin perform set_config('app.now', '2027-09-02 09:00+00', true); end $$;
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000007', 1, gen_random_uuid(), 'approved', null, null) $$),
  'document_expired',
  'once it has expired while waiting, the admin can''t approve it'
);
select is(
  pg_temp.as_admin($$ select public.review_document('27d00000-0000-4000-8000-000000000007', 1, gen_random_uuid(), 'rejected', 'expired_document', null) $$),
  'ok 1',
  'and rejects it as expired instead'
);

-- 8. Account deletion (step 1): the documents go, and every file in the folder is marked.
select lives_ok($$ select private.anonymise_profile('00000000-0000-4000-8000-000000000271') $$, 'Kofi deletes his account');
select ok(
  not exists (select from public.documents where owner_profile_id = '00000000-0000-4000-8000-000000000271')
    and not exists (
      select from storage.objects o
      where o.bucket_id = 'documents' and o.name like '00000000-0000-4000-8000-000000000271/%'
        and not exists (select from private.storage_deletions s where s.bucket_id = o.bucket_id and s.name = o.name)
    ),
  'no document is left, and every file in his folder is marked for deletion'
);

select * from finish();
rollback;
