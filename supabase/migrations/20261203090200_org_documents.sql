-- Combined slice 1, part 3: an employer's documents and verification (docs/slices/c1-employers-and-
-- projects.md, step 1; PLAN.md section 4.1's documents, section 8, SUPER_PROMPT 5.3's step 3; the
-- owner's answers of 3 Dec 2026 on retention and the upload switch). A company's owner or admin adds
-- its registration and TIN certificates, the director's or signatory's ID and, if it has them,
-- insurance and licences; an individual employer shows their own ID and selfie, as a worker does.
-- Once the required ones are approved, the organisation is verified, kept by a trigger as a worker's
-- card is.

-- 1. Who uploaded a document. A person's own documents are theirs; a company's are uploaded by one of
-- its editors, who alone (with the platform admin) sees a director's ID.
alter table public.documents add column uploaded_by uuid references public.profiles (id);
update public.documents set uploaded_by = owner_profile_id where uploaded_by is null;
alter table public.documents alter column uploaded_by set not null;
-- Clients leave it out (it isn't granted); documents_check fills it in either way.
alter table public.documents alter column uploaded_by set default auth.uid();
create index documents_uploaded_by_idx on public.documents (uploaded_by);
-- One of each type waits for review per organisation too.
create unique index documents_one_pending_org_idx on public.documents (org_id, type)
  where status = 'pending' and org_id is not null;

-- Who adds documents: workers their own, employers their own ID and selfie, and a company's editors
-- the company's. The upload rule and the insert rule call it, as definer.
create function private.can_upload_documents()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select from public.profiles p where p.id = auth.uid() and p.status = 'active' and (p.is_worker or p.is_employer));
$$;
grant execute on function private.can_upload_documents() to authenticated;

-- 2. The rules a document follows (redefined from 20261201090000_documents.sql). Uploads still wait for
-- the switch; a company's documents are its own types, added by its owner or an admin; an employer who
-- isn't a worker adds only their ID and selfie; and the uploader is recorded.
create or replace function private.documents_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (private.app_now() at time zone 'Africa/Accra')::date;
  v_path text;
  v_personal boolean := new.owner_profile_id is not null;
begin
  if not private.id_uploads_open() then
    perform private.wfp_refuse('id_uploads_closed', 403);
  end if;
  -- Whoever is signed in uploaded it (clients can't name anyone: the column isn't granted); the
  -- service's own inserts name the uploader or default to the document's owner.
  new.uploaded_by := coalesce(auth.uid(), new.uploaded_by, new.owner_profile_id);
  if (v_personal and new.type not in ('ghana_card', 'passport', 'selfie', 'nvti_cert', 'site_safety_card', 'other_cert'))
     or (not v_personal and new.type not in ('business_registration', 'tin_certificate', 'director_id', 'insurance', 'licence')) then
    perform private.wfp_refuse('document_type_not_allowed', 400, jsonb_build_object('type', new.type));
  end if;
  -- The service's and the admin's inserts pass as they come; RLS keeps everyone else to their own.
  if auth.uid() is null or (v_personal and new.owner_profile_id is distinct from auth.uid()) then
    return new;
  end if;
  if not v_personal then
    if not exists (select from public.organizations o where o.id = new.org_id and o.type = 'company')
       or new.org_id not in (select private.my_org_ids_as(array['owner', 'admin']::public.org_role[])) then
      perform private.wfp_refuse('organization_missing', 404);
    end if;
  elsif not exists (select from public.profiles p where p.id = auth.uid() and p.is_worker)
        and new.type not in ('ghana_card', 'passport', 'selfie') then
    perform private.wfp_refuse('document_type_not_allowed', 400, jsonb_build_object('type', new.type));
  end if;
  -- Two sides for a Ghana Card; a director's ID has two (a Ghana Card) or one (a passport's photo page);
  -- one photo otherwise.
  if new.front_path is null
     or (new.type = 'ghana_card' and new.back_path is null)
     or (new.type not in ('ghana_card', 'director_id') and new.back_path is not null)
     or new.front_path = new.back_path then
    perform private.wfp_refuse('document_sides', 400, jsonb_build_object('type', new.type));
  end if;
  new.label := nullif(btrim(new.label), '');
  if (new.type = 'other_cert') <> (new.label is not null)
     or char_length(new.label) not between 2 and 60
     or new.label ~ '[[:cntrl:]]' then
    perform private.wfp_refuse('document_label', 400);
  end if;
  -- A certificate's, insurance's or licence's expiry is its last valid day, and can't have passed.
  if new.expires_on is not null
     and (new.type not in ('nvti_cert', 'site_safety_card', 'other_cert', 'insurance', 'licence') or new.expires_on < v_today) then
    perform private.wfp_refuse('document_expiry_invalid', 400);
  end if;
  -- Each photo is in the uploader's own folder, uploaded, not marked for deletion and not already
  -- another document's.
  foreach v_path in array array_remove(array[new.front_path, new.back_path], null) loop
    if v_path !~ ('^' || auth.uid()::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
       or not exists (select from storage.objects o where o.bucket_id = 'documents' and o.name = v_path)
       or exists (select from private.storage_deletions s where s.bucket_id = 'documents' and s.name = v_path)
       or exists (select from public.documents d where v_path in (d.front_path, d.back_path)) then
      perform private.wfp_refuse('document_not_uploaded', 400);
    end if;
  end loop;
  -- One of a type waits at a time. Two added at the same moment (two of a company's admins, say)
  -- take turns here: the second waits for the first to finish, then sees it below and is refused in
  -- words, rather than tripping the unique index with a bare duplicate-key error (the owner's
  -- request of 3 Dec 2026, after /review).
  perform pg_advisory_xact_lock(hashtextextended('documents_pending:' || coalesce(new.org_id, new.owner_profile_id)::text || ':' || new.type::text, 0));
  if exists (
    select from public.documents d
    where d.type = new.type and d.status = 'pending'
      and ((v_personal and d.owner_profile_id = new.owner_profile_id) or (not v_personal and d.org_id = new.org_id))
  ) then
    perform private.wfp_refuse('document_pending', 409, jsonb_build_object('type', new.type));
  end if;
  return new;
end;
$$;

-- 3. Who reads and adds them (section 8): a person their own; a company's owner and admins its
-- business documents, and a director's ID only whoever added it, while they're on the team (someone
-- who leaves keeps nothing of the company: the owner's answer of 3 Dec 2026, after /review); the
-- platform admin all.
drop policy documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (
    owner_profile_id = (select auth.uid())
    or (org_id in (select private.my_org_ids_as(array['owner', 'admin']::public.org_role[]))
        and (type <> 'director_id' or uploaded_by = (select auth.uid())))
    or (select private.auth_is_admin())
  );
drop policy documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated
  with check (
    (
      (owner_profile_id = (select auth.uid()) and org_id is null and (select private.can_upload_documents()))
      or (owner_profile_id is null and org_id in (select private.my_org_ids_as(array['owner', 'admin']::public.org_role[])))
    )
    and status = 'pending'
    and reject_code is null
    and reject_note is null
    and reviewed_by is null
    and reviewed_at is null
    and delete_after is null
    and files_deleted_at is null
    and version = 1
  );
grant insert (org_id) on public.documents to authenticated;

-- Redefined from 20261203090000_organizations.sql: an employer uploads documents too.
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
    or (
      bucket_id = 'documents'
      and (storage.foldername(name))[1] = (select auth.uid())::text
      and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
      and (select private.can_upload_documents())
      and (select private.id_uploads_open())
      and (select private.document_files_held()) < 20
    )
    or (
      bucket_id = 'logos'
      and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
      and (storage.foldername(name))[1] in (select private.my_logo_folders())
      and private.logo_files_held((storage.foldername(name))[1]) < 10
    )
  );

-- The people a company's document is told to: its owner and admins, and whoever uploaded it while
-- they're still on the team (someone who left hears nothing more of the company).
create function private.org_document_audience(p_doc public.documents)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select m.profile_id from public.org_members m
  where m.org_id = p_doc.org_id and m.status = 'active'
    and (m.role in ('owner', 'admin') or m.profile_id = p_doc.uploaded_by);
$$;

-- 4. Taking a document back while it waits (redefined): its owner, or a company's owner or an admin
-- while on the team, a director's ID only if they added it.
create or replace function public.remove_document(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select d.* into v_doc from public.documents d
  where d.id = p_id
    and (d.owner_profile_id = auth.uid()
      or (d.org_id is not null and private.is_org_approver(d.org_id)
          and (d.type <> 'director_id' or d.uploaded_by = auth.uid())))
  for update;
  if not found then
    perform private.wfp_refuse('document_missing', 404);
  end if;
  if v_doc.status <> 'pending' then
    perform private.wfp_refuse('document_not_pending', 409, jsonb_build_object('status', v_doc.status));
  end if;
  insert into private.storage_deletions (bucket_id, name, reason, marked_at)
  select 'documents', f.path, 'document_removed', private.app_now()
  from unnest(array_remove(array[v_doc.front_path, v_doc.back_path], null)) as f(path)
  on conflict (bucket_id, name) do nothing;
  delete from public.documents d where d.id = p_id;
end;
$$;

-- 5. The admin's decision (redefined). The owner's answers of 3 Dec 2026: a company's registration and
-- TIN images go 90 days after the decision, as IDs do, and insurance and licences stay while valid, as
-- certificates do. A company's document tells its owner, admins and uploader.
create or replace function public.review_document(
  p_id uuid,
  p_expected_version integer,
  p_command_id uuid,
  p_decision public.document_status,
  p_reject_code public.document_reject_code,
  p_note text
)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object(
    'document', p_id, 'expected', p_expected_version, 'decision', p_decision, 'reject_code', p_reject_code, 'note', p_note
  );
  v_replay jsonb;
  v_doc public.documents;
  v_now timestamptz := private.app_now();
  v_note text;
  v_days integer;
  v_type text;
begin
  v_replay := private.command_replay(p_command_id, 'review_document', v_payload);
  if v_replay is not null then
    return jsonb_populate_record(null::public.documents, v_replay);
  end if;
  if not private.auth_is_admin() then
    perform private.wfp_refuse('admin_required', 403);
  end if;
  select d.* into v_doc from public.documents d where d.id = p_id for update;
  if not found then
    perform private.wfp_refuse('document_missing', 404);
  end if;
  if v_doc.version is distinct from p_expected_version then
    perform private.wfp_refuse('state_changed', 409, jsonb_build_object('version', v_doc.version, 'status', v_doc.status));
  end if;
  if p_decision is null or not exists (
    select from public.document_transitions t
    where t.from_state = v_doc.status and t.to_state = p_decision and t.command = 'review_document'
  ) then
    perform private.wfp_refuse('transition_not_allowed', 409, jsonb_build_object('status', v_doc.status));
  end if;
  -- A document that expired while it waited isn't approved: the admin rejects it as expired, so its
  -- owner isn't told "approved", then "expired" that night (the /review of 2 Dec 2026).
  if p_decision = 'approved' and v_doc.expires_on is not null and v_doc.expires_on < (v_now at time zone 'Africa/Accra')::date then
    perform private.wfp_refuse('document_expired', 409, jsonb_build_object('expires_on', v_doc.expires_on));
  end if;
  if p_decision = 'rejected' then
    if p_reject_code is null then
      perform private.wfp_refuse('reject_reason_required', 400);
    end if;
    if p_reject_code = 'other' or p_note is not null then
      v_note := private.reason_of(p_note);
    end if;
  end if;
  v_days := coalesce((private.setting('id_image_retention_days') #>> '{}')::integer, 90);

  update public.documents d
     set status = p_decision,
         reject_code = case when p_decision = 'rejected' then p_reject_code end,
         reject_note = case when p_decision = 'rejected' then v_note end,
         reviewed_by = auth.uid(),
         reviewed_at = v_now,
         delete_after = case
           when p_decision = 'approved' and d.type in ('nvti_cert', 'site_safety_card', 'other_cert', 'insurance', 'licence') then null
           when p_decision = 'rejected'
             or d.type in ('ghana_card', 'passport', 'selfie', 'director_id', 'business_registration', 'tin_certificate')
             then v_now + make_interval(days => v_days)
         end
   where d.id = p_id
  returning d.* into v_doc;

  perform private.audit('review_document', 'documents', p_id::text,
    array['status', 'reviewed_by', 'reviewed_at', 'delete_after', 'reject_code', 'reject_note'],
    case when p_decision = 'rejected' then p_reject_code::text end);
  v_type := case when p_decision = 'approved' then 'document.approved' else 'document.rejected' end;
  if v_doc.owner_profile_id is not null then
    perform private.notify(v_doc.owner_profile_id, v_type, v_type || ':' || p_id,
      jsonb_strip_nulls(jsonb_build_object('document_id', p_id, 'type', v_doc.type, 'reject_code', v_doc.reject_code)));
  else
    perform private.notify(a.profile_id, v_type, v_type || ':' || p_id || ':' || a.profile_id,
      jsonb_strip_nulls(jsonb_build_object('document_id', p_id, 'type', v_doc.type, 'org_id', v_doc.org_id, 'reject_code', v_doc.reject_code)))
    from private.org_document_audience(v_doc) as a(profile_id);
  end if;
  perform private.command_record(p_command_id, 'review_document', v_payload, to_jsonb(v_doc));
  return v_doc;
end;
$$;

-- 6. documents_expire (redefined): a company's expired insurance or licence tells its owner, admins
-- and uploader, as a worker's certificate tells the worker.
create or replace function private.documents_expire()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_today date := (private.app_now() at time zone 'Africa/Accra')::date;
  v_doc public.documents;
  v_expired integer := 0;
begin
  for v_doc in
    update public.documents d
       set status = 'expired', delete_after = v_now
     where d.status = 'approved' and d.expires_on is not null and d.expires_on < v_today
    returning d.*
  loop
    v_expired := v_expired + 1;
    if v_doc.owner_profile_id is not null then
      perform private.notify(v_doc.owner_profile_id, 'document.expired', 'document.expired:' || v_doc.id,
        jsonb_build_object('document_id', v_doc.id, 'type', v_doc.type));
    else
      perform private.notify(a.profile_id, 'document.expired', 'document.expired:' || v_doc.id || ':' || a.profile_id,
        jsonb_build_object('document_id', v_doc.id, 'type', v_doc.type, 'org_id', v_doc.org_id))
      from private.org_document_audience(v_doc) as a(profile_id);
    end if;
  end loop;
  perform private.job_run_finish('documents_expire', v_started, jsonb_build_object('expired', v_expired));
end;
$$;

-- 7. Verification follows the documents. A company needs an approved registration, TIN and director's
-- ID; an individual their owner's approved ID (a Ghana Card or a passport) and selfie: the same rule
-- as a worker's "ID verified", so a replacement waiting for its check, or not accepted, leaves an
-- approved one standing. Short of that it's rejected while a required one was not accepted and
-- hasn't been replaced, pending while any waits, and unverified before any is in. Each required
-- slot reads as its approved document if it has one, else its waiting one, else its newest (one
-- waits at a time); an expired one counts as none.
create function private.refresh_org_verification(p_org_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_owner uuid;
  v_statuses public.document_status[];
  v_status public.org_verification_status;
begin
  select o.* into v_org from public.organizations o where o.id = p_org_id;
  if not found then
    return;
  end if;
  if v_org.type = 'company' then
    select array_agg(slot.status) into v_statuses
    from unnest(array['business_registration', 'tin_certificate', 'director_id']::public.document_type[]) as required(type)
    left join lateral (
      select d.status from public.documents d
      where d.org_id = p_org_id and d.type = required.type and d.status <> 'expired'
      order by d.status = 'approved' desc, d.status = 'pending' desc, d.created_at desc
      limit 1
    ) slot on true;
  else
    select m.profile_id into v_owner from public.org_members m
    where m.org_id = p_org_id and m.role = 'owner' and m.status = 'active';
    v_statuses := array[
      (select d.status from public.documents d
        where d.owner_profile_id = v_owner and d.type in ('ghana_card', 'passport') and d.status <> 'expired'
        order by d.status = 'approved' desc, d.status = 'pending' desc, d.created_at desc
        limit 1),
      (select d.status from public.documents d
        where d.owner_profile_id = v_owner and d.type = 'selfie' and d.status <> 'expired'
        order by d.status = 'approved' desc, d.status = 'pending' desc, d.created_at desc
        limit 1)
    ];
  end if;
  v_status := case
    when 'approved' = all (v_statuses) then 'approved'
    when 'rejected' = any (v_statuses) then 'rejected'
    when 'pending' = any (v_statuses) then 'pending'
    else 'unverified'
  end;
  if v_status is not distinct from v_org.verification_status then
    return;
  end if;
  update public.organizations o
     set verification_status = v_status,
         verified_at = case when v_status = 'approved' then coalesce(o.verified_at, private.app_now()) end
   where o.id = p_org_id;
  if v_status = 'approved' then
    -- Each recipient's notice has its own key: the key is unique across all notices.
    perform private.notify(m.profile_id, 'org.verified',
      'org.verified:' || p_org_id || ':' || m.profile_id || ':' || extract(epoch from private.app_now())::bigint,
      jsonb_build_object('org_id', p_org_id))
    from public.org_members m
    where m.org_id = p_org_id and m.status = 'active' and m.role in ('owner', 'admin');
  end if;
end;
$$;

create function private.documents_refresh_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  if tg_op = 'DELETE' then
    v_doc := old;
  else
    v_doc := new;
  end if;
  if v_doc.org_id is not null then
    perform private.refresh_org_verification(v_doc.org_id);
  elsif v_doc.type in ('ghana_card', 'passport', 'selfie') then
    perform private.refresh_org_verification(m.org_id)
    from public.org_members m
    join public.organizations o on o.id = m.org_id
    where o.type = 'individual' and m.profile_id = v_doc.owner_profile_id and m.role = 'owner' and m.status = 'active';
  end if;
  return null;
end;
$$;
create trigger documents_refresh_org after insert or update of status or delete on public.documents
  for each row execute function private.documents_refresh_org();

-- A change of type (allowed only before a check is pending or approved) changes what verifies it.
create function private.org_verification_from_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.refresh_org_verification(new.id);
  return null;
end;
$$;
create trigger organizations_refresh_verification after update of type on public.organizations
  for each row when (new.type is distinct from old.type) execute function private.org_verification_from_type();

select private.refresh_org_verification(o.id) from public.organizations o;

-- 8. Account deletion (redefined from 20261201090000_documents.sql). A company's documents the person
-- uploaded lose their images with the rest of their folder (the decision stays); invites to their
-- number or address end with their contact; and they leave every team.
create or replace function private.anonymise_profile(p_profile_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_phone text;
  v_email text;
begin
  select p.phone_e164, p.email into v_phone, v_email from public.profiles p where p.id = p_profile_id;
  update public.crew_invites i
     set phone_e164 = null,
         name_given = null,
         decline_reason = null,
         status = case when i.status = 'sent' then 'withdrawn'::public.crew_invite_status else i.status end,
         ended_at = coalesce(i.ended_at, private.app_now())
   where i.worker_id = p_profile_id or (i.worker_id is null and v_phone is not null and i.phone_e164 = v_phone);
  update public.org_invites i
     set phone_e164 = null,
         email = null,
         status = case when i.status = 'pending' then 'withdrawn'::public.org_invite_status else i.status end,
         ended_at = coalesce(i.ended_at, private.app_now()),
         contact_deleted_at = private.app_now()
   where i.contact_deleted_at is null
     and ((v_phone is not null and i.phone_e164 = v_phone) or (v_email is not null and i.email = v_email));
  -- Every file in the person's documents folder, named by a document or not, and then the documents.
  insert into private.storage_deletions (bucket_id, name, reason, marked_at)
  select o.bucket_id, o.name, 'account_deleted', private.app_now()
  from storage.objects o
  where o.bucket_id = 'documents' and o.name like (p_profile_id::text || '/%')
  on conflict (bucket_id, name) do nothing;
  update public.documents d
     set front_path = null, back_path = null, files_deleted_at = private.app_now()
   where d.uploaded_by = p_profile_id and d.org_id is not null and d.files_deleted_at is null;
  delete from public.documents where owner_profile_id = p_profile_id;
  update public.org_members m set status = 'removed' where m.profile_id = p_profile_id and m.status <> 'removed';
  -- Unlisting a custom skill not yet approved deletes it (worker_skills_drop_unused_custom).
  delete from public.worker_skills where worker_id = p_profile_id;
  delete from public.worker_trades where worker_id = p_profile_id;
  delete from public.work_history where worker_id = p_profile_id;
  delete from public.worker_profiles where profile_id = p_profile_id;
  delete from public.worker_cards where worker_id = p_profile_id;
  update public.skills set created_by = null where created_by = p_profile_id;
  -- Clearing the portrait path marks its file for storage-sweep (profiles_mark_old_portrait).
  update public.profiles
     set full_name = null,
         phone_e164 = null,
         email = null,
         active_role = null,
         time_zone = default,
         quiet_start = default,
         quiet_end = default,
         languages = '{}',
         area_place_id = null,
         portrait_path = null,
         status = 'deleted',
         deleted_at = private.app_now()
   where id = p_profile_id
     and status <> 'deleted';
  update public.consents
     set withdrawn_at = private.app_now()
   where profile_id = p_profile_id
     and withdrawn_at is null;
  delete from public.admin_users where profile_id = p_profile_id;
  delete from public.push_tokens where profile_id = p_profile_id;
  delete from public.notifications where recipient_id = p_profile_id and read_at is null;
end;
$$;
