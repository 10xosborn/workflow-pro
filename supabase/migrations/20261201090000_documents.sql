-- Slice 1.3: documents (docs/slices/1.3-documents.md; PLAN.md section 4.1's `documents`, section 8,
-- SR-33 and SR-50). A worker's ID (a Ghana Card or a passport), a selfie taken live in the app and
-- their trade certificates, each checked by the admin; approved ones become badges on the worker's
-- card. Uploads stay closed until the owner opens them (`id_uploads_open`), and images are kept only
-- as long as the owner's retention answers allow (both of 1 Dec 2026, in docs/DECISIONS.md).

-- 1. Settings (section 4.2; their schemas are in packages/shared/src/settings.ts). Uploads stay
-- closed until the privacy notice is approved and the company is registered with the Data Protection
-- Commission or has the lawyer's written view (section 13's B5); the app reads the first through
-- public_settings() to hide what it can't use yet.
insert into public.settings (key, value) values
  ('id_uploads_open', 'false'),
  ('id_image_retention_days', '90');
update public.settings set public = true where key = 'id_uploads_open';

-- Whether ID uploads are open. The document trigger and the upload rule call it, as definer,
-- because a person reads settings only through public_settings().
create function private.id_uploads_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.value = 'true'::jsonb from public.settings s where s.key = 'id_uploads_open'), false);
$$;
grant execute on function private.id_uploads_open() to authenticated;

-- 2. Types (section 4.1): all twelve document types now, so 1.4's business documents need no change
-- here, and the admin's reasons for not accepting one, each with its line in the app and the panel.
create type public.document_type as enum (
  'ghana_card', 'passport', 'selfie', 'nvti_cert', 'site_safety_card', 'other_cert',
  'business_registration', 'tin_certificate', 'director_id', 'insurance', 'licence', 'other'
);
create type public.document_status as enum ('pending', 'approved', 'rejected', 'expired');
create type public.document_reject_code as enum (
  'blurred', 'cut_off', 'glare', 'selfie_mismatch', 'expired_document', 'wrong_document', 'name_mismatch', 'other'
);

-- 3. Documents (section 4.1). A row keeps its history: a rejected document stays rejected, and the
-- worker uploads a new one. Images live in the private `documents` bucket, in the uploader's folder.
-- When they're deleted (retention, expiry), the paths go and `files_deleted_at` says when; the row
-- stays, with its type, status, dates and reviewer, so a badge outlives its image.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid references public.profiles (id),
  org_id uuid references public.organizations (id),
  type public.document_type not null,
  label text,
  front_path text unique,
  back_path text unique,
  status public.document_status not null default 'pending',
  reject_code public.document_reject_code,
  reject_note text,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  expires_on date,
  delete_after timestamptz,
  files_deleted_at timestamptz,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_one_owner check (num_nonnulls(owner_profile_id, org_id) = 1),
  constraint documents_label_length check (label is null or char_length(label) between 2 and 60),
  constraint documents_reject_note_length check (reject_note is null or char_length(reject_note) <= 500),
  constraint documents_decided check ((status = 'pending') = (reviewed_at is null)),
  constraint documents_rejected_has_code check ((status = 'rejected') = (reject_code is not null)),
  constraint documents_other_has_note check (reject_code is distinct from 'other' or reject_note is not null),
  constraint documents_has_files check (files_deleted_at is not null or front_path is not null),
  constraint documents_files_gone check (files_deleted_at is null or (front_path is null and back_path is null))
);
create index documents_queue_idx on public.documents (status, created_at);
create index documents_owner_profile_id_idx on public.documents (owner_profile_id);
create index documents_org_id_idx on public.documents (org_id);
create index documents_reviewed_by_idx on public.documents (reviewed_by);
create index documents_due_idx on public.documents (delete_after) where files_deleted_at is null and delete_after is not null;
-- One document of each type waits for review at a time (documents_check refuses a second, by name).
create unique index documents_one_pending_idx on public.documents (owner_profile_id, type)
  where status = 'pending' and owner_profile_id is not null;
create trigger documents_set_updated_at before update on public.documents
  for each row execute function private.set_updated_at();

-- `version` rises with each change, so the admin's decision can send the version it showed and be
-- refused when the document changed underneath it (`state_changed`).
create function private.documents_bump_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
create trigger documents_bump_version before update on public.documents
  for each row execute function private.documents_bump_version();

-- The document's state machine (section 3): the admin's decision, and a certificate's expiry. The
-- commands read it, and packages/shared/src/transitions.ts mirrors it for the screens.
create table public.document_transitions (
  from_state public.document_status not null,
  to_state public.document_status not null,
  command text not null check (command ~ '^[a-z][a-z_]*$'),
  actor text not null check (actor in ('admin', 'system')),
  primary key (from_state, to_state, command)
);
insert into public.document_transitions (from_state, to_state, command, actor) values
  ('pending', 'approved', 'review_document', 'admin'),
  ('pending', 'rejected', 'review_document', 'admin'),
  ('approved', 'expired', 'documents_expire', 'system');
alter table public.document_transitions enable row level security;

-- 4. The rules a direct insert can't state in a check; the insert policy pins the state, reviewer and
-- decision columns (SR-33). A BEFORE trigger runs ahead of the insert policy, so each check says
-- nothing about another person's rows: the policy refuses those next. It runs as definer to see the
-- bucket's files and the other documents.
create function private.documents_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (private.app_now() at time zone 'Africa/Accra')::date;
  v_path text;
begin
  if not private.id_uploads_open() then
    perform private.wfp_refuse('id_uploads_closed', 403);
  end if;
  -- Business documents arrive with employer setup (slice 1.4).
  if new.org_id is not null
     or new.type not in ('ghana_card', 'passport', 'selfie', 'nvti_cert', 'site_safety_card', 'other_cert') then
    perform private.wfp_refuse('document_type_not_allowed', 400, jsonb_build_object('type', new.type));
  end if;
  if new.owner_profile_id is distinct from auth.uid() then
    return new;
  end if;
  -- Two sides for a Ghana Card; one photo for a passport's photo page, a selfie or a certificate.
  if new.front_path is null
     or (new.type = 'ghana_card') <> (new.back_path is not null)
     or new.front_path = new.back_path then
    perform private.wfp_refuse('document_sides', 400, jsonb_build_object('type', new.type));
  end if;
  new.label := nullif(btrim(new.label), '');
  if (new.type = 'other_cert') <> (new.label is not null)
     or char_length(new.label) not between 2 and 60
     or new.label ~ '[[:cntrl:]]' then
    perform private.wfp_refuse('document_label', 400);
  end if;
  -- A certificate's expiry is the last day it's valid, and can't have passed.
  if new.expires_on is not null
     and (new.type not in ('nvti_cert', 'site_safety_card', 'other_cert') or new.expires_on < v_today) then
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
  if exists (
    select from public.documents d
    where d.owner_profile_id = new.owner_profile_id and d.type = new.type and d.status = 'pending'
  ) then
    perform private.wfp_refuse('document_pending', 409, jsonb_build_object('type', new.type));
  end if;
  return new;
end;
$$;
create trigger documents_check before insert on public.documents
  for each row execute function private.documents_check();

-- A decision or an expiry changes the worker's badges.
create function private.documents_refresh_worker()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.owner_profile_id is not null then
      perform private.refresh_worker(old.owner_profile_id);
    end if;
    return old;
  end if;
  if new.owner_profile_id is not null then
    perform private.refresh_worker(new.owner_profile_id);
  end if;
  return new;
end;
$$;
create trigger documents_refresh_worker after update of status or delete on public.documents
  for each row execute function private.documents_refresh_worker();

-- A document to verify tells every admin by email (section 11: within 15 minutes): one email per
-- 15-minute window per admin, with how many arrived in it and never a name or a document, as new
-- review items do (20261121090900_site_record_notices.sql).
create function private.document_submitted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := private.app_now();
  v_window text := to_char(date_trunc('hour', v_now) + floor(extract(minute from v_now) / 15) * interval '15 minutes', 'YYYY-MM-DD"T"HH24:MI');
  v_admin record;
begin
  for v_admin in
    select a.profile_id from public.admin_users a join public.profiles p on p.id = a.profile_id
    where p.status = 'active' and p.email is not null
  loop
    insert into public.notifications (recipient_id, type, payload, deliver_after, push_status, sms_status, email_status, dedupe_key)
    values (v_admin.profile_id, 'admin.document_waiting', jsonb_build_object('count', 1), v_now, 'none', 'none', 'pending',
            'admin.document_waiting:' || v_admin.profile_id || ':' || v_window)
    on conflict (dedupe_key) do update
      set payload = jsonb_build_object('count', coalesce((public.notifications.payload ->> 'count')::integer, 0) + 1)
      where public.notifications.email_status = 'pending';
  end loop;
  return null;
end;
$$;
create trigger documents_notify_admins after insert on public.documents
  for each row execute function private.document_submitted();

-- 5. Access (section 8; SR-50): a personal document is read by its uploader and the admin only.
-- The uploader inserts their own, as `pending` with no reviewer or decision (the column grants and
-- the policy both pin it, SR-33); nobody updates or deletes a row directly.
alter table public.documents enable row level security;
grant select on public.documents to authenticated;
grant insert (id, owner_profile_id, type, label, front_path, back_path, expires_on) on public.documents to authenticated;
create policy documents_select on public.documents for select to authenticated
  using (owner_profile_id = (select auth.uid()) or (select private.auth_is_admin()));
create policy documents_insert on public.documents for insert to authenticated
  with check (
    owner_profile_id = (select auth.uid())
    and org_id is null
    and (select private.is_active_worker())
    and status = 'pending'
    and reject_code is null
    and reject_note is null
    and reviewed_by is null
    and reviewed_at is null
    and delete_after is null
    and files_deleted_at is null
    and version = 1
  );

-- 6. The admin's decision (section 14's verification queue), versioned and safe to repeat, as
-- decide_review_item is. A rejection takes a reason, and "other" a note. The decision sets when the
-- images go (the owner's answers of 1 Dec 2026): an ID's, and a rejected certificate's, after
-- `id_image_retention_days`; an approved certificate's stays while it's valid (documents_expire, or
-- account deletion when it has no expiry date). The person is told; the audit log keeps the
-- decision and its reason code, never the note.
create function public.review_document(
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
  -- A certificate that expired while it waited isn't approved: the admin rejects it as expired, so
  -- its worker isn't told "approved", then "expired" that night (the /review of 2 Dec 2026).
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
           when p_decision = 'approved' and d.type in ('nvti_cert', 'site_safety_card', 'other_cert') then null
           when p_decision = 'rejected' or d.type in ('ghana_card', 'passport', 'selfie', 'director_id') then v_now + make_interval(days => v_days)
         end
   where d.id = p_id
  returning d.* into v_doc;

  perform private.audit('review_document', 'documents', p_id::text,
    array['status', 'reviewed_by', 'reviewed_at', 'delete_after', 'reject_code', 'reject_note'],
    case when p_decision = 'rejected' then p_reject_code::text end);
  if v_doc.owner_profile_id is not null then
    if p_decision = 'approved' then
      perform private.notify(v_doc.owner_profile_id, 'document.approved', 'document.approved:' || p_id,
        jsonb_build_object('document_id', p_id, 'type', v_doc.type));
    else
      perform private.notify(v_doc.owner_profile_id, 'document.rejected', 'document.rejected:' || p_id,
        jsonb_build_object('document_id', p_id, 'type', v_doc.type, 'reject_code', v_doc.reject_code));
    end if;
  end if;
  perform private.command_record(p_command_id, 'review_document', v_payload, to_jsonb(v_doc));
  return v_doc;
end;
$$;

-- The uploader takes back a document still waiting for review, to upload it again; its photos are
-- marked for storage-sweep. A decided document stays as history.
create function public.remove_document(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select d.* into v_doc from public.documents d where d.id = p_id and d.owner_profile_id = auth.uid() for update;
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

grant execute on function public.review_document(uuid, integer, uuid, public.document_status, public.document_reject_code, text) to authenticated;
grant execute on function public.remove_document(uuid) to authenticated;

-- 7. Badges on the worker's card (section 4.1): `id_verified` once a Ghana Card or passport and a
-- selfie are approved, and the type of each approved certificate (`nvti_cert`, `site_safety_card`,
-- `other_cert`). An "other" certificate's badge shows its name, from `other_certificates`: a new
-- column rather than a new shape for `badges`, which publish_worker_profile() returns (rule 7).
alter table public.worker_cards add column other_certificates text[] not null default '{}';

-- Redefined from 20261129100000_worker_profile.sql, adding the badges.
create or replace function private.refresh_worker(p_worker_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_worker public.worker_profiles;
  v_missing text[];
  v_pct smallint;
  v_fields constant integer := 13;
begin
  select * into v_worker from public.worker_profiles w where w.profile_id = p_worker_id;
  if not found then
    delete from public.worker_cards c where c.worker_id = p_worker_id;
    return;
  end if;
  select * into v_profile from public.profiles p where p.id = p_worker_id;

  -- The meter's thirteen fields, each counted once, in the order the app names what's missing. The
  -- optional monthly expectation, notes and email don't count against anyone.
  v_missing := array_remove(array[
    case when v_profile.full_name is null then 'name' end,
    case when v_profile.area_place_id is null then 'area' end,
    case when v_profile.portrait_path is null then 'portrait' end,
    case when not exists (select from public.worker_trades t where t.worker_id = p_worker_id and t.is_primary) then 'primary_trade' end,
    case when not exists (select from public.worker_skills s where s.worker_id = p_worker_id) then 'skills' end,
    case when v_worker.years_experience is null then 'years' end,
    case when cardinality(v_profile.languages) = 0 then 'languages' end,
    case when v_worker.working_days = 0 then 'working_days' end,
    case when cardinality(v_worker.job_types) = 0 then 'job_types' end,
    case when v_worker.expected_daily_pesewas is null then 'daily_rate' end,
    case when v_worker.travel_radius_km is null then 'travel_radius' end,
    case when v_worker.available_from is null then 'available_from' end,
    case when not exists (select from public.work_history h where h.worker_id = p_worker_id) then 'work_history' end
  ], null);
  v_pct := ((v_fields - cardinality(v_missing)) * 100) / v_fields;
  update public.worker_profiles w
     set completeness_pct = v_pct, missing = v_missing
   where w.profile_id = p_worker_id
     and (w.completeness_pct is distinct from v_pct or w.missing is distinct from v_missing);

  insert into public.worker_cards as c (
    worker_id, full_name, portrait_path, area_label, trades, skills, years_experience, languages,
    badges, other_certificates, completed_contracts, published, updated_at
  )
  select
    p_worker_id,
    v_profile.full_name,
    v_profile.portrait_path,
    -- The place's name, never its point.
    (select pl.name || ', ' || pl.region from public.places pl where pl.id = v_profile.area_place_id),
    coalesce((
      select jsonb_agg(jsonb_build_object('trade_id', t.id, 'slug', t.slug, 'name_key', t.name_key, 'glyph_key', t.glyph_key, 'primary', wt.is_primary)
             order by wt.is_primary desc, t.sort)
      from public.worker_trades wt join public.trades t on t.id = wt.trade_id
      where wt.worker_id = p_worker_id
    ), '[]'::jsonb),
    -- Only approved skills: a custom one waiting for review shows on its worker's own profile alone.
    coalesce((
      select jsonb_agg(jsonb_build_object('skill_id', s.id, 'trade_id', s.trade_id, 'name_key', s.name_key, 'custom_name', s.custom_name)
             order by s.sort nulls last, s.custom_name)
      from public.worker_skills ws join public.skills s on s.id = ws.skill_id
      where ws.worker_id = p_worker_id and s.moderation_status = 'approved'
    ), '[]'::jsonb),
    v_worker.years_experience,
    v_profile.languages,
    -- `id_verified` first, then each approved certificate's type once, in the enum's order.
    array(
      select b.badge
      from (
        select 'id_verified' as badge, 0 as sort
        where exists (
            select from public.documents d
            where d.owner_profile_id = p_worker_id and d.status = 'approved' and d.type in ('ghana_card', 'passport')
          )
          and exists (
            select from public.documents d
            where d.owner_profile_id = p_worker_id and d.status = 'approved' and d.type = 'selfie'
          )
        union all
        select distinct d.type::text, 1 + array_position(enum_range(null::public.document_type), d.type)
        from public.documents d
        where d.owner_profile_id = p_worker_id and d.status = 'approved'
          and d.type in ('nvti_cert', 'site_safety_card', 'other_cert')
      ) b
      order by b.sort
    ),
    -- The names of the approved "other" certificates, each once, in alphabetical order.
    array(
      select distinct d.label
      from public.documents d
      where d.owner_profile_id = p_worker_id and d.status = 'approved' and d.type = 'other_cert'
      order by d.label
    ),
    (select count(*) from public.contracts ct where ct.worker_id = p_worker_id and ct.status = 'completed'),
    -- Published, active, and still holding what matching needs.
    v_worker.published_at is not null and v_profile.status = 'active'
      and cardinality(private.worker_publish_missing(p_worker_id)) = 0,
    private.app_now()
  on conflict (worker_id) do update
     set full_name = excluded.full_name,
         portrait_path = excluded.portrait_path,
         area_label = excluded.area_label,
         trades = excluded.trades,
         skills = excluded.skills,
         years_experience = excluded.years_experience,
         languages = excluded.languages,
         badges = excluded.badges,
         other_certificates = excluded.other_certificates,
         completed_contracts = excluded.completed_contracts,
         published = excluded.published,
         updated_at = excluded.updated_at;
end;
$$;

-- 8. The private `documents` bucket (section 4.1's storage rules; section 13): JPEG only, up to
-- 1 MB, re-encoded by the app so no location tag or other metadata arrives. A worker writes only to
-- their own folder, under a new name each time, while uploads are open, and holds at most 20 files
-- at once; a file is read by its uploader and the admin only (SR-50), the panel through signed
-- links. Files are deleted only by storage-sweep. storage.objects keeps one permissive policy per
-- command, so the site-photos and portraits rules join these unchanged.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 1048576, array['image/jpeg']);

-- How many files the caller holds in their own documents folder, marked for deletion or not; the
-- upload rule counts every one, so it runs as definer, as portrait_files_held does.
create function private.document_files_held()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects o
  where o.bucket_id = 'documents' and o.name like (auth.uid()::text || '/%');
$$;
grant execute on function private.document_files_held() to authenticated;

-- Redefined from 20261129100000_worker_profile.sql, adding the documents rule.
drop policy objects_read on storage.objects;
create policy objects_read on storage.objects for select to authenticated
  using (
    (bucket_id = 'site-photos' and exists (select from public.photos f where f.storage_path = name))
    or (
      bucket_id = 'portraits'
      and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select private.auth_is_admin())
        or ((select private.is_verified_org_member()) and exists (
          select from public.worker_cards c where c.published and c.portrait_path = name
        ))
      )
    )
    or (
      bucket_id = 'documents'
      and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.auth_is_admin()))
    )
  );

-- Redefined from 20261129100200_worker_profile_review_fixes.sql, adding the documents rule.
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
      and (select private.is_active_worker())
      and (select private.id_uploads_open())
      and (select private.document_files_held()) < 20
    )
  );

-- 9. Jobs (section 6), each recording its run in job_runs.

-- documents_expire, daily at 02:00: an approved certificate whose last valid day has passed in Ghana
-- moves to expired. Its badge goes, its image goes with it (the owner's answer of 1 Dec 2026), and
-- the worker is told.
create function private.documents_expire()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_today date := (private.app_now() at time zone 'Africa/Accra')::date;
  v_doc record;
  v_expired integer := 0;
begin
  for v_doc in
    update public.documents d
       set status = 'expired', delete_after = v_now
     where d.status = 'approved' and d.expires_on is not null and d.expires_on < v_today
    returning d.id, d.owner_profile_id, d.type
  loop
    v_expired := v_expired + 1;
    if v_doc.owner_profile_id is not null then
      perform private.notify(v_doc.owner_profile_id, 'document.expired', 'document.expired:' || v_doc.id,
        jsonb_build_object('document_id', v_doc.id, 'type', v_doc.type));
    end if;
  end loop;
  perform private.job_run_finish('documents_expire', v_started, jsonb_build_object('expired', v_expired));
end;
$$;

-- documents_retention, daily at 02:05, after documents_expire: the images of documents past
-- delete_after are marked for storage-sweep, which deletes them, and their paths are cleared. The
-- row stays as the record of the check.
create function private.documents_retention()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_cleared integer;
begin
  with due as (
    select d.id, d.front_path, d.back_path
    from public.documents d
    where d.files_deleted_at is null and d.delete_after is not null and d.delete_after <= v_now
    for update
  ), marked as (
    insert into private.storage_deletions (bucket_id, name, reason, marked_at)
    select 'documents', f.path, 'document_retention', v_now
    from due cross join lateral unnest(array_remove(array[due.front_path, due.back_path], null)) as f(path)
    on conflict (bucket_id, name) do nothing
  )
  update public.documents d
     set front_path = null, back_path = null, files_deleted_at = v_now
    from due
   where d.id = due.id;
  get diagnostics v_cleared = row_count;
  perform private.job_run_finish('documents_retention', v_started, jsonb_build_object('cleared', v_cleared));
end;
$$;

-- documents_unused_cleanup, daily at 02:55, as portraits_unused_cleanup: a file no document names a
-- day after its upload (the app uploads, then saves the document) is marked for storage-sweep, so an
-- upload that never reached a document doesn't stay.
create function private.documents_unused_cleanup()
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
  select o.bucket_id, o.name, 'document_unused', v_now
  from storage.objects o
  where o.bucket_id = 'documents'
    and o.created_at <= v_now - interval '1 day'
    and not exists (select from public.documents d where o.name in (d.front_path, d.back_path))
    and not exists (select from private.storage_deletions s where s.bucket_id = o.bucket_id and s.name = o.name)
  on conflict (bucket_id, name) do nothing;
  get diagnostics v_marked = row_count;
  perform private.job_run_finish('documents_unused_cleanup', v_started, jsonb_build_object('marked', v_marked));
end;
$$;

select cron.schedule('documents_expire', '0 2 * * *', 'select private.documents_expire()');
select cron.schedule('documents_retention', '5 2 * * *', 'select private.documents_retention()');
select cron.schedule('documents_unused_cleanup', '55 2 * * *', 'select private.documents_unused_cleanup()');

-- 10. Account deletion (section 5.10, Account): redefined from its latest body, in
-- 20261129100000_worker_profile.sql, adding the person's documents and every file in their
-- documents folder, marked for storage-sweep at once (the owner's answer of 1 Dec 2026).
create or replace function private.anonymise_profile(p_profile_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_phone text;
begin
  select p.phone_e164 into v_phone from public.profiles p where p.id = p_profile_id;
  update public.crew_invites i
     set phone_e164 = null,
         name_given = null,
         decline_reason = null,
         status = case when i.status = 'sent' then 'withdrawn'::public.crew_invite_status else i.status end,
         ended_at = coalesce(i.ended_at, private.app_now())
   where i.worker_id = p_profile_id or (i.worker_id is null and v_phone is not null and i.phone_e164 = v_phone);
  -- Every file in the person's documents folder, named by a document or not, and then the documents.
  insert into private.storage_deletions (bucket_id, name, reason, marked_at)
  select o.bucket_id, o.name, 'account_deleted', private.app_now()
  from storage.objects o
  where o.bucket_id = 'documents' and o.name like (p_profile_id::text || '/%')
  on conflict (bucket_id, name) do nothing;
  delete from public.documents where owner_profile_id = p_profile_id;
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
