-- An employer's documents and verification (combined slice 1, part 3; PLAN.md sections 4.1 and 8;
-- SUPER_PROMPT 5.3's step 3; docs/slices/c1-employers-and-projects.md; the owner's answers of 3 Dec
-- 2026): who adds a company's documents and which, who reads them, taking one back, the admin's
-- decisions and what they verify, retention and expiry, an individual employer's own ID and selfie,
-- and account deletion.
begin;
create extension if not exists pgtap with schema extensions;
select plan(76);

-- As in 27_documents_test.sql.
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

create function pg_temp.as_user(p_who text, p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', ('00000000-0000-4000-8000-000000000' || p_who)::uuid, p_sql) $$;

create function pg_temp.as_admin(p_sql text) returns text
language sql
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000309', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

create function pg_temp.uid(p_who text) returns uuid
language sql
as $$ select ('00000000-0000-4000-8000-000000000' || p_who)::uuid $$;

create function pg_temp.org_of(p_who text) returns uuid
language sql
as $$ select m.org_id from public.org_members m where m.profile_id = pg_temp.uid(p_who) and m.role = 'owner' $$;

-- A photo in a person's documents folder, put there as the bucket's owner would: the person's
-- number, then the photo's (each person's photos are 3NN00000-0000-4000-8000-0000000000NN).
create function pg_temp.file(p_who text, p_n integer) returns text
language sql
as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('documents',
          '00000000-0000-4000-8000-000000000' || p_who || '/' || p_who || '00000-0000-4000-8000-' || lpad(p_n::text, 12, '0') || '.jpg',
          '00000000-0000-4000-8000-000000000' || p_who, '{"size": 200000, "mimetype": "image/jpeg"}')
  returning name;
$$;

-- A company's document of a type: the one waiting if there is one, else the newest.
create function pg_temp.doc(p_org uuid, p_type text) returns public.documents
language sql
as $$
  select d.* from public.documents d
  where d.org_id = p_org and d.type = p_type::public.document_type
  order by d.status = 'pending' desc, d.created_at desc
  limit 1
$$;

-- A person's own document of a type.
create function pg_temp.own(p_who text, p_type text) returns public.documents
language sql
as $$ select d.* from public.documents d where d.owner_profile_id = pg_temp.uid(p_who) and d.type = p_type::public.document_type $$;

-- The platform admin's decision on a document.
create function pg_temp.decide(p_doc public.documents, p_decision text, p_code text default null) returns text
language sql
as $$
  select pg_temp.as_admin(format(
    'select public.review_document(%L, %s, gen_random_uuid(), %L, %L, null)',
    p_doc.id, p_doc.version, p_decision, p_code
  ))
$$;

-- An organisation's verification and its card's tick, as 'approved true'.
create function pg_temp.verification(p_org uuid) returns text
language sql
as $$
  select o.verification_status::text || ' ' || c.verified
  from public.organizations o join public.org_cards c on c.org_id = o.id
  where o.id = p_org
$$;

-- The people:
--   301 Adjoa, who owns a company     302 Kobby, its admin
--   303 Esi, its hiring manager        304 Mansa, an individual employer, not a worker
--   309 the platform admin
insert into auth.users (id, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-000000000301', '233200930001', now()),
  ('00000000-0000-4000-8000-000000000302', '233200930002', now()),
  ('00000000-0000-4000-8000-000000000303', '233200930003', now()),
  ('00000000-0000-4000-8000-000000000304', '233200930004', now());
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000309', 'admin30@example.com', now());
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Adjoa Mensah' where id = pg_temp.uid('301');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Kobby Asante' where id = pg_temp.uid('302');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Esi Owusu' where id = pg_temp.uid('303');
update public.profiles set is_employer = true, active_role = 'employer', full_name = 'Mansa Boakye' where id = pg_temp.uid('304');
insert into public.admin_users (profile_id) values (pg_temp.uid('309'));
do $$ begin perform set_config('app.now', '2026-12-03 10:00+00', true); end $$;

select is(pg_temp.as_user('301', $$ select public.set_up_organization('company', 'Mensah Construction Ltd') $$), 'ok 1', 'Adjoa sets up her company');
select is(pg_temp.as_user('304', $$ select public.set_up_organization('individual') $$), 'ok 1', 'Mansa sets up as an individual');
insert into public.org_members (org_id, profile_id, role) values
  (pg_temp.org_of('301'), pg_temp.uid('302'), 'admin'),
  (pg_temp.org_of('301'), pg_temp.uid('303'), 'hiring_manager');
select is(
  pg_temp.verification(pg_temp.org_of('301')) || ', ' || pg_temp.verification(pg_temp.org_of('304')),
  'unverified false, unverified false', 'both start unverified'
);

-- 1. Who adds a company's documents, and which: its owner and admins, its own types.
select is(
  pg_temp.as_user('301', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'business_registration', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('301', 1))),
  'ok 1', 'the owner adds the registration certificate'
);
select is((select d.uploaded_by from public.documents d where d.org_id = pg_temp.org_of('301')), pg_temp.uid('301'), 'recorded as hers');
select is(pg_temp.verification(pg_temp.org_of('301')), 'pending false', 'and the company waits for its check');
-- The insert rule says the same; the document's own check refuses first.
select is(
  pg_temp.as_user('303', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'tin_certificate', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('303', 1))),
  'organization_missing', 'the hiring manager adds none'
);
select is(
  pg_temp.as_user('304', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'tin_certificate', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('304', 1))),
  'organization_missing', 'nor does someone outside the company'
);
select is(
  pg_temp.as_user('302', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'tin_certificate', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('302', 1))),
  'ok 1', 'the admin adds the TIN certificate'
);
select is(
  pg_temp.as_user('302', format($$ insert into public.documents (org_id, type, front_path, back_path) values (%L, 'director_id', %L, %L) $$,
    pg_temp.org_of('301'), pg_temp.file('302', 2), pg_temp.file('302', 3))),
  'ok 1', 'and the director''s Ghana Card, both sides'
);
select is(
  pg_temp.as_user('301', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'business_registration', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('301', 2))),
  'document_pending', 'one of each type waits at a time'
);
-- Two added at the same moment take turns (the owner's request of 3 Dec 2026): each insert holds its
-- company and type's turn until it's done, so a second one waits, then is refused as above, not
-- failed by the unique index. The two-session race itself was checked by hand (see the commit).
select ok(
  exists (
    select from pg_locks l
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.objsubid = 1
      and l.classid::bigint = ((hashtextextended('documents_pending:' || pg_temp.org_of('301') || ':business_registration', 0) >> 32) & 4294967295)
      and l.objid::bigint = (hashtextextended('documents_pending:' || pg_temp.org_of('301') || ':business_registration', 0) & 4294967295)
  ),
  'adding one holds its company and type''s turn until it''s done'
);
select is(
  pg_temp.as_user('301', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'selfie', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('301', 3))),
  'document_type_not_allowed', 'a company has no selfie'
);
select is(
  pg_temp.as_user('301', format($$ insert into public.documents (owner_profile_id, type, front_path) values (auth.uid(), 'business_registration', %L) $$,
    pg_temp.file('301', 4))),
  'document_type_not_allowed', 'and a person no registration certificate'
);
select is(
  pg_temp.as_user('304', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'business_registration', %L) $$,
    pg_temp.org_of('304'), pg_temp.file('304', 2))),
  'organization_missing', 'an individual adds no company documents'
);
select is(
  pg_temp.as_user('302', format($$ insert into public.documents (org_id, type, front_path, uploaded_by) values (%L, 'licence', %L, %L) $$,
    pg_temp.org_of('301'), pg_temp.file('302', 4), pg_temp.uid('301'))),
  '42501', 'and no one names someone else as the uploader'
);

-- 2. Who reads them (section 8): the business documents to the owner and admins, a director's ID to
-- whoever added it and the platform admin only.
select is(pg_temp.as_user('301', format('select 1 from public.documents where org_id = %L', pg_temp.org_of('301'))), 'ok 2', 'the owner reads the registration and TIN');
select is(pg_temp.as_user('301', format('select 1 from public.documents where org_id = %L and type = ''director_id''', pg_temp.org_of('301'))), 'ok 0', 'but not the director''s ID');
select is(pg_temp.as_user('302', format('select 1 from public.documents where org_id = %L', pg_temp.org_of('301'))), 'ok 3', 'the admin who added it reads all three');
select is(pg_temp.as_user('303', format('select 1 from public.documents where org_id = %L', pg_temp.org_of('301'))), 'ok 0', 'the hiring manager reads none');
select is(pg_temp.as_user('304', format('select 1 from public.documents where org_id = %L', pg_temp.org_of('301'))), 'ok 0', 'nor does someone outside the company');
select is(pg_temp.as_admin(format('select 1 from public.documents where org_id = %L', pg_temp.org_of('301'))), 'ok 3', 'the platform admin reads them all');

-- Taking one back while it waits: whoever added it, or for a business document the owner or an admin.
select is(
  pg_temp.as_user('303', format('select public.remove_document(%L)', (pg_temp.doc(pg_temp.org_of('301'), 'tin_certificate')).id)),
  'document_missing', 'the hiring manager can''t take back the TIN certificate'
);
select is(
  pg_temp.as_user('301', format('select public.remove_document(%L)', (pg_temp.doc(pg_temp.org_of('301'), 'director_id')).id)),
  'document_missing', 'nor can the owner take back the director''s ID the admin added'
);
select is(
  pg_temp.as_user('301', format('select public.remove_document(%L)', (pg_temp.doc(pg_temp.org_of('301'), 'tin_certificate')).id)),
  'ok 1', 'the owner takes back the TIN certificate'
);
select ok(
  exists (
    select from private.storage_deletions s
    where s.bucket_id = 'documents' and s.reason = 'document_removed'
      and s.name = '00000000-0000-4000-8000-000000000302/30200000-0000-4000-8000-000000000001.jpg'
  ),
  'and its photo is marked for deletion'
);
select is(
  pg_temp.as_user('302', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'tin_certificate', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('302', 5))),
  'ok 1', 'the admin adds it again'
);

-- 3. The admin's decisions, and what they verify (the owner's retention answer of 3 Dec 2026).
select is(pg_temp.decide(pg_temp.doc(pg_temp.org_of('301'), 'business_registration'), 'approved'), 'ok 1', 'the registration is approved');
select is(
  (pg_temp.doc(pg_temp.org_of('301'), 'business_registration')).delete_after,
  '2026-12-03 10:00+00'::timestamptz + interval '90 days', 'its images go 90 days on'
);
select is(
  (select count(*)::int from public.notifications n where n.type = 'document.approved' and n.payload ->> 'org_id' = pg_temp.org_of('301')::text),
  2, 'the owner and the admin are told'
);
select is(pg_temp.decide(pg_temp.doc(pg_temp.org_of('301'), 'tin_certificate'), 'approved'), 'ok 1', 'the TIN is approved');
select is(pg_temp.verification(pg_temp.org_of('301')), 'pending false', 'still pending while the director''s ID waits');
select is(pg_temp.decide(pg_temp.doc(pg_temp.org_of('301'), 'director_id'), 'rejected', 'blurred'), 'ok 1', 'the director''s ID is rejected as blurred');
select is(pg_temp.verification(pg_temp.org_of('301')), 'rejected false', 'so the company is not verified');
select is(
  (select count(*)::int from public.notifications n
   where n.type = 'document.rejected' and n.payload ->> 'org_id' = pg_temp.org_of('301')::text and n.payload ->> 'reject_code' = 'blurred'),
  2, 'the admin who added it and the owner are told why'
);
select is(
  (pg_temp.doc(pg_temp.org_of('301'), 'director_id')).delete_after,
  '2026-12-03 10:00+00'::timestamptz + interval '90 days', 'its images go 90 days on too'
);
select is(
  pg_temp.as_user('302', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'director_id', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('302', 6))),
  'ok 1', 'a clear passport photo page goes in, one side'
);
select is(pg_temp.verification(pg_temp.org_of('301')), 'pending false', 'and the company waits again');
select is(pg_temp.decide(pg_temp.doc(pg_temp.org_of('301'), 'director_id'), 'approved'), 'ok 1', 'it is approved');
select is(pg_temp.verification(pg_temp.org_of('301')), 'approved true', 'so the company is verified and its card shows the tick');
select is((select o.verified_at from public.organizations o where o.id = pg_temp.org_of('301')), '2026-12-03 10:00+00'::timestamptz, 'from now');
select is(
  (select count(*)::int from public.notifications n where n.type = 'org.verified' and n.payload ->> 'org_id' = pg_temp.org_of('301')::text),
  2, 'and the owner and the admin each hear it'
);

-- A replacement (a new director, say) leaves the approved one standing, as a worker's does.
select is(
  pg_temp.as_user('302', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'director_id', %L) $$,
    pg_temp.org_of('301'), pg_temp.file('302', 7))),
  'ok 1', 'a new director''s ID goes in'
);
select is(pg_temp.verification(pg_temp.org_of('301')), 'approved true', 'the company stays verified while it waits');
select is(pg_temp.decide(pg_temp.doc(pg_temp.org_of('301'), 'director_id'), 'rejected', 'wrong_document'), 'ok 1', 'it is rejected as the wrong document');
select is(pg_temp.verification(pg_temp.org_of('301')), 'approved true', 'and the company is still verified');

-- Insurance and licences: kept while valid, then expired.
select is(
  pg_temp.as_user('301', format($$ insert into public.documents (org_id, type, front_path, expires_on) values (%L, 'licence', %L, '2026-12-01') $$,
    pg_temp.org_of('301'), pg_temp.file('301', 5))),
  'document_expiry_invalid', 'a licence that has already expired isn''t added'
);
select is(
  pg_temp.as_user('301', format($$ insert into public.documents (org_id, type, front_path, expires_on) values (%L, 'business_registration', %L, '2027-06-30') $$,
    pg_temp.org_of('301'), pg_temp.file('301', 6))),
  'document_expiry_invalid', 'and a registration certificate has no expiry'
);
select is(
  pg_temp.as_user('301', format($$ insert into public.documents (org_id, type, front_path, expires_on) values (%L, 'insurance', %L, '2026-12-31') $$,
    pg_temp.org_of('301'), pg_temp.file('301', 7))),
  'ok 1', 'the owner adds the insurance, valid to the end of the year'
);
select is(pg_temp.decide(pg_temp.doc(pg_temp.org_of('301'), 'insurance'), 'approved'), 'ok 1', 'it is approved');
select is((pg_temp.doc(pg_temp.org_of('301'), 'insurance')).delete_after, null, 'and kept while valid');
do $$ begin perform set_config('app.now', '2027-01-01 03:00+00', true); end $$;
select lives_ok('select private.documents_expire()', 'the nightly expiry runs in the new year');
select is((pg_temp.doc(pg_temp.org_of('301'), 'insurance')).status::text, 'expired', 'the insurance has expired');
select is(
  (select count(*)::int from public.notifications n where n.type = 'document.expired' and n.payload ->> 'org_id' = pg_temp.org_of('301')::text),
  2, 'the owner and the admin are told'
);
select is(pg_temp.verification(pg_temp.org_of('301')), 'approved true', 'which a company''s check doesn''t need');

-- 4. An individual employer shows their own ID and selfie, as a worker does.
select is(
  pg_temp.as_user('304', format($$ insert into public.documents (owner_profile_id, type, front_path, back_path) values (auth.uid(), 'ghana_card', %L, %L) $$,
    pg_temp.file('304', 3), pg_temp.file('304', 4))),
  'ok 1', 'Mansa adds her Ghana Card'
);
select is(pg_temp.verification(pg_temp.org_of('304')), 'pending false', 'and waits for its check');
select is(
  pg_temp.as_user('304', format($$ insert into public.documents (owner_profile_id, type, front_path) values (auth.uid(), 'nvti_cert', %L) $$,
    pg_temp.file('304', 5))),
  'document_type_not_allowed', 'she adds no trade certificate, as she isn''t a worker'
);
select is(
  pg_temp.as_user('304', format($$ insert into public.documents (owner_profile_id, type, front_path) values (auth.uid(), 'selfie', %L) $$,
    pg_temp.file('304', 6))),
  'ok 1', 'but adds her selfie'
);
select is(pg_temp.decide(pg_temp.own('304', 'ghana_card'), 'approved'), 'ok 1', 'her card is approved');
select is(pg_temp.verification(pg_temp.org_of('304')), 'pending false', 'still pending while the selfie waits');
select is(pg_temp.decide(pg_temp.own('304', 'selfie'), 'approved'), 'ok 1', 'her selfie is approved');
select is(
  pg_temp.verification(pg_temp.org_of('304')) || ' '
    || (select count(*) from public.notifications n where n.type = 'org.verified' and n.recipient_id = pg_temp.uid('304')),
  'approved true 1', 'so Mansa is a verified employer, and told so'
);

-- 5. Someone who leaves the team (the owner's answer of 3 Dec 2026, after /review): what they added
-- stays the company's, and they read none of it and take none of it back.
select is(
  pg_temp.as_user('302', format($$ insert into public.documents (org_id, type, front_path, expires_on) values (%L, 'insurance', %L, '2027-06-30') $$,
    pg_temp.org_of('301'), pg_temp.file('302', 8))),
  'ok 1', 'Kobby adds the new insurance'
);
select is(
  pg_temp.as_user('301', format('select public.remove_member(%L, %L)', pg_temp.org_of('301'), pg_temp.uid('302'))),
  'ok 1', 'Adjoa removes him from the team'
);
select is(
  pg_temp.as_user('302', format('select 1 from public.documents where org_id = %L', pg_temp.org_of('301'))),
  'ok 0', 'he reads none of the company''s documents, not even those he added'
);
select is(
  pg_temp.as_user('302', format('select public.remove_document(%L)', (pg_temp.doc(pg_temp.org_of('301'), 'insurance')).id)),
  'document_missing', 'nor takes back the insurance he added'
);
select is(
  pg_temp.as_user('301', format('select public.remove_document(%L)', (pg_temp.doc(pg_temp.org_of('301'), 'insurance')).id)),
  'ok 1', 'Adjoa still can'
);
update public.org_members set status = 'active' where profile_id = pg_temp.uid('302') and org_id = pg_temp.org_of('301');
select is(
  pg_temp.as_user('302', format('select 1 from public.documents where org_id = %L and type = ''director_id''', pg_temp.org_of('301'))),
  'ok ' || (select count(*) from public.documents d where d.org_id = pg_temp.org_of('301') and d.type = 'director_id' and d.uploaded_by = pg_temp.uid('302')),
  'back on the team, he reads the directors'' IDs he added again'
);

-- 6. Account deletion. The company's documents Kobby added lose their photos and keep their
-- decisions; Mansa's own go, and with them her tick.
select lives_ok($$ select private.anonymise_profile('00000000-0000-4000-8000-000000000302') $$, 'Kobby deletes his account');
select is(
  (select count(*) || ' ' || count(*) filter (where d.status = 'approved')
   from public.documents d
   where d.org_id = pg_temp.org_of('301') and d.uploaded_by = pg_temp.uid('302')
     and d.files_deleted_at is not null and d.front_path is null and d.back_path is null),
  '4 2', 'the company documents he added lose their photos and keep their decisions'
);
select ok(
  not exists (
    select from storage.objects o
    where o.bucket_id = 'documents' and o.name like '00000000-0000-4000-8000-000000000302/%'
      and not exists (select from private.storage_deletions s where s.bucket_id = o.bucket_id and s.name = o.name)
  ),
  'every photo in his folder is marked for deletion'
);
select is((select m.status::text from public.org_members m where m.profile_id = pg_temp.uid('302')), 'removed', 'he leaves the team');
select is(pg_temp.verification(pg_temp.org_of('301')), 'approved true', 'and the company stays verified');
select lives_ok($$ select private.anonymise_profile('00000000-0000-4000-8000-000000000304') $$, 'Mansa deletes her account');
select is(
  (select count(*) from public.documents d where d.owner_profile_id = pg_temp.uid('304')) || ' ' || pg_temp.verification(pg_temp.org_of('304')),
  '0 unverified false', 'her documents go, and her card loses the tick'
);

select * from finish();
rollback;
