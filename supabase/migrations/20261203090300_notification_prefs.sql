-- Combined slice 1, part 4: notification preferences (docs/slices/c1-employers-and-projects.md,
-- step 1; PLAN.md section 4.1's notification_prefs, section 8's matrix: each person their own rows;
-- section 11). A person turns a notice off, or on again, for push or for email; private.notify leaves
-- out a channel they turned off, and the inbox keeps every notice. Critical notices (sign-in codes,
-- security notices) and admin alerts go whatever is chosen. Quiet hours, the inbox screen and the
-- digests come with combined slice 3 (1.10).

-- 1. The choices. A row says one notice type is on or off on one channel; no row means on.
create type public.notification_channel as enum ('push', 'email');

create table public.notification_prefs (
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  type text not null,
  channel public.notification_channel not null,
  enabled boolean not null,
  primary key (profile_id, type, channel),
  -- A notice type as notify names it: lowercase words joined by dots, such as org_invite.received.
  constraint notification_prefs_type_check check (char_length(type) <= 60 and type ~ '^[a-z][a-z_]*(\.[a-z][a-z_]*)+$')
);
alter table public.notification_prefs enable row level security;
grant select, insert, update, delete on public.notification_prefs to authenticated;
create policy notification_prefs_select on public.notification_prefs for select to authenticated
  using (profile_id = (select auth.uid()));
create policy notification_prefs_insert on public.notification_prefs for insert to authenticated
  with check (profile_id = (select auth.uid()));
create policy notification_prefs_update on public.notification_prefs for update to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));
create policy notification_prefs_delete on public.notification_prefs for delete to authenticated
  using (profile_id = (select auth.uid()));

-- At most 200 choices each: both channels for every notice type, with room as types are added, so a
-- script can't fill the table. Changing a choice already made (an upsert) always works.
create function private.notification_prefs_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
       select from public.notification_prefs np
       where np.profile_id = new.profile_id and np.type = new.type and np.channel = new.channel
     )
     and (select count(*) from public.notification_prefs np where np.profile_id = new.profile_id) >= 200 then
    perform private.wfp_refuse('notification_prefs_limit', 409);
  end if;
  return new;
end;
$$;
create trigger notification_prefs_check before insert on public.notification_prefs
  for each row execute function private.notification_prefs_check();

-- 2. A notice leaves out the channels its recipient turned off (redefined from
-- 20261118010000_notifications.sql). A critical notice and an admin alert go whatever was chosen.
create or replace function private.notify(
  p_recipient uuid,
  p_type text,
  p_dedupe_key text,
  p_payload jsonb default '{}'::jsonb,
  p_critical boolean default false,
  p_sms boolean default false,
  p_email boolean default false
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_admin boolean;
  v_off public.notification_channel[] := '{}';
  v_id uuid;
begin
  select * into v_profile from public.profiles where id = p_recipient;
  if not found or v_profile.status = 'deleted' then
    return null;
  end if;
  v_admin := exists (select from public.admin_users a where a.profile_id = p_recipient);
  if not p_critical and p_type !~ '^admin\.' then
    select coalesce(array_agg(np.channel), '{}') into v_off
    from public.notification_prefs np
    where np.profile_id = p_recipient and np.type = p_type and not np.enabled;
  end if;
  insert into public.notifications (recipient_id, type, payload, critical, deliver_after, push_status, sms_status, email_status, dedupe_key)
  values (
    p_recipient,
    p_type,
    coalesce(p_payload, '{}'::jsonb),
    p_critical,
    -- Admin alerts go at once (section 11); admins get no push to wake them.
    case when p_critical or v_admin then private.app_now()
         else private.after_quiet_hours(private.app_now(), v_profile.time_zone, v_profile.quiet_start, v_profile.quiet_end) end,
    (case when v_admin or 'push' = any (v_off) then 'none' else 'pending' end)::public.delivery_status,
    (case when p_sms and p_critical and v_profile.phone_e164 is not null then 'pending' else 'none' end)::public.delivery_status,
    (case when p_email and v_profile.email is not null and not ('email' = any (v_off)) then 'pending' else 'none' end)::public.delivery_status,
    p_dedupe_key
  )
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- 3. Account deletion (redefined from 20261203090200_org_documents.sql): the person's choices go too.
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
  delete from public.notification_prefs where profile_id = p_profile_id;
  delete from public.notifications where recipient_id = p_profile_id and read_at is null;
end;
$$;
