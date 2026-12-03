-- Where a company's required documents stand (combined slice 1, part 3; PLAN.md section 8): its owner
-- and admins read each required slot as verification counts it, an approved one before a waiting
-- one before the newest; a director's ID added by someone else shows its status but not its id; a
-- hiring manager, anyone outside, an individual's own organisation and someone removed read nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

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
as $$ select pg_temp.run_as('authenticated', '00000000-0000-4000-8000-000000000339', p_sql, '{"aal": "aal2", "wfp_admin": true}') $$;

create function pg_temp.uid(p_who text) returns uuid
language sql
as $$ select ('00000000-0000-4000-8000-000000000' || p_who)::uuid $$;

create function pg_temp.org_of(p_who text) returns uuid
language sql
as $$ select m.org_id from public.org_members m where m.profile_id = pg_temp.uid(p_who) and m.role = 'owner' $$;

-- As in 30_org_documents_test.sql: a photo in a person's documents folder.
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

create function pg_temp.decide(p_doc public.documents, p_decision text, p_code text default null) returns text
language sql
as $$
  select pg_temp.as_admin(format(
    'select public.review_document(%L, %s, gen_random_uuid(), %L, %L, null)',
    p_doc.id, p_doc.version, p_decision, p_code
  ))
$$;

-- The slots as the caller reads them, in order, as 'type:status', with ':seen' when the document's id
-- comes too, and '-' for a slot with nothing in it.
create function pg_temp.slots(p_who text, p_org uuid) returns text
language plpgsql
as $$
declare
  v_line text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', pg_temp.uid(p_who))::text, true);
  set local role authenticated;
  select coalesce(string_agg(
           r.type || ':' || coalesce(r.status::text, '-') || case when r.document_id is null then '' else ':seen' end,
           ', ' order by r.n), '')
    into v_line
  from public.org_required_documents(p_org) with ordinality as r(type, status, document_id, n);
  reset role;
  return v_line;
end;
$$;

-- The people:
--   331 Afua, who owns a company        332 Kwame, its admin
--   333 Abena, its hiring manager       334 Kofi, an individual employer outside it
--   339 the platform admin
insert into auth.users (id, phone, phone_confirmed_at)
select pg_temp.uid(n::text), '2332009330' || lpad((n - 330)::text, 2, '0'), now() from generate_series(331, 334) n;
insert into auth.users (id, email, email_confirmed_at) values (pg_temp.uid('339'), 'admin33@example.com', now());
update public.profiles p
   set is_employer = true, active_role = 'employer',
       full_name = case p.id when pg_temp.uid('331') then 'Afua Darko' when pg_temp.uid('332') then 'Kwame Nkansah'
                             when pg_temp.uid('333') then 'Abena Sarpong' else 'Kofi Annor' end
 where p.id in (select pg_temp.uid(n::text) from generate_series(331, 334) n);
insert into public.admin_users (profile_id) values (pg_temp.uid('339'));
do $$ begin perform set_config('app.now', '2026-12-03 10:00+00', true); end $$;

select is(pg_temp.as_user('331', $$ select public.set_up_organization('company', 'Darko Works Ltd') $$), 'ok 1', 'Afua sets up her company');
select is(pg_temp.as_user('334', $$ select public.set_up_organization('individual') $$), 'ok 1', 'Kofi sets up as an individual');
insert into public.org_members (org_id, profile_id, role) values
  (pg_temp.org_of('331'), pg_temp.uid('332'), 'admin'),
  (pg_temp.org_of('331'), pg_temp.uid('333'), 'hiring_manager');

select is(
  pg_temp.slots('331', pg_temp.org_of('331')),
  'business_registration:-, tin_certificate:-, director_id:-',
  'before any is in, the owner reads three empty slots'
);

select is(
  pg_temp.as_user('332', format($$ insert into public.documents (org_id, type, front_path, back_path) values (%L, 'director_id', %L, %L) $$,
    pg_temp.org_of('331'), pg_temp.file('332', 1), pg_temp.file('332', 2))),
  'ok 1', 'the admin adds the director''s Ghana Card'
);
select is(
  pg_temp.as_user('331', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'business_registration', %L) $$,
    pg_temp.org_of('331'), pg_temp.file('331', 1))),
  'ok 1', 'and the owner the registration certificate'
);
select is(
  pg_temp.slots('331', pg_temp.org_of('331')),
  'business_registration:pending:seen, tin_certificate:-, director_id:pending',
  'the owner sees the director''s ID waiting, without its id'
);
select is(
  pg_temp.slots('332', pg_temp.org_of('331')),
  'business_registration:pending:seen, tin_certificate:-, director_id:pending:seen',
  'the admin who added it sees its id'
);
select is(
  (select pg_temp.as_user('332', format(
    $$ select from public.org_required_documents(%L) r where r.type = 'director_id' and r.document_id = %L $$,
    pg_temp.org_of('331'), (pg_temp.doc(pg_temp.org_of('331'), 'director_id')).id))),
  'ok 1', 'and it is the document itself'
);
select is(pg_temp.slots('333', pg_temp.org_of('331')), '', 'the hiring manager reads nothing');
select is(pg_temp.slots('334', pg_temp.org_of('331')), '', 'nor does someone outside the company');
select is(pg_temp.slots('334', pg_temp.org_of('334')), '', 'and an individual''s own organisation has no company slots');

-- An approved one stands before a replacement waiting for its check, as verification counts it.
select is(pg_temp.decide(pg_temp.doc(pg_temp.org_of('331'), 'business_registration'), 'approved'), 'ok 1', 'the registration is approved');
select is(
  pg_temp.as_user('331', format($$ insert into public.documents (org_id, type, front_path) values (%L, 'business_registration', %L) $$,
    pg_temp.org_of('331'), pg_temp.file('331', 2))),
  'ok 1', 'and a replacement waits'
);
-- A director's ID not accepted shows as such to the owner, still without its id.
select is(pg_temp.decide(pg_temp.doc(pg_temp.org_of('331'), 'director_id'), 'rejected', 'blurred'), 'ok 1', 'the director''s ID is not accepted');
select is(
  pg_temp.slots('331', pg_temp.org_of('331')),
  'business_registration:approved:seen, tin_certificate:-, director_id:rejected',
  'the owner reads the approved registration and the director''s ID not accepted'
);

update public.org_members set status = 'removed' where profile_id = pg_temp.uid('332');
select is(pg_temp.slots('332', pg_temp.org_of('331')), '', 'an admin removed from the team reads nothing');

select * from finish();
rollback;
