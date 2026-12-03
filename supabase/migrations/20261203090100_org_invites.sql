-- Combined slice 1, part 2: team invites (docs/slices/c1-employers-and-projects.md, steps 1, 3 and 4;
-- PLAN.md section 4.1's org_invites, section 6's org_invites_expire, section 8, section 11's "Invited to
-- join a team"; SUPER_PROMPT 5.3's step 4). An organisation's owner or admin invites someone by phone or
-- email with a role. Someone with an account hears of it in the app; someone without one gets a text
-- or an email. The invitee accepts after signing in with that number or address, as P2's crew invites
-- match (so no token travels in a link), and joins the team. A non-user's contact is deleted 30 days
-- after the invite ends (Decision 4).

-- 1. How long an invite waits for its answer.
insert into public.settings (key, value) values ('org_invite_days', '7');

create type public.org_invite_status as enum ('pending', 'accepted', 'declined', 'withdrawn', 'expired');

create table public.org_invites (
  id uuid primary key,
  org_id uuid not null references public.organizations (id),
  invited_by uuid not null references public.profiles (id),
  phone_e164 text,
  email text,
  role public.org_role not null,
  status public.org_invite_status not null default 'pending',
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz,
  accepted_by uuid references public.profiles (id),
  contact_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint org_invites_role_check check (role in ('admin', 'hiring_manager', 'site_supervisor')),
  constraint org_invites_contact_check check (num_nonnulls(phone_e164, email) = 1 or contact_deleted_at is not null),
  constraint org_invites_phone_check check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  constraint org_invites_email_check check (
    email is null or (email = lower(email) and char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
  ),
  constraint org_invites_live_check check ((status = 'pending') = (ended_at is null)),
  constraint org_invites_accepted_check check ((status = 'accepted') = (accepted_by is not null)),
  constraint org_invites_contact_deleted_check check (
    contact_deleted_at is null or (status <> 'pending' and phone_e164 is null and email is null)
  )
);
create index org_invites_org_id_idx on public.org_invites (org_id);
create index org_invites_invited_by_idx on public.org_invites (invited_by);
create index org_invites_accepted_by_idx on public.org_invites (accepted_by);
create unique index org_invites_one_pending_phone_idx on public.org_invites (org_id, phone_e164) where status = 'pending';
create unique index org_invites_one_pending_email_idx on public.org_invites (org_id, email) where status = 'pending';
create index org_invites_pending_phone_idx on public.org_invites (phone_e164) where status = 'pending';
create index org_invites_pending_email_idx on public.org_invites (email) where status = 'pending';
create index org_invites_due_idx on public.org_invites (ended_at) where contact_deleted_at is null and status <> 'pending';
create trigger org_invites_set_updated_at before update on public.org_invites
  for each row execute function private.set_updated_at();

-- The owner, admins and hiring managers read their organisation's invites (section 8); an invitee
-- reads their own through my_org_invites().
alter table public.org_invites enable row level security;
grant select on public.org_invites to authenticated;
create policy org_invites_select on public.org_invites for select to authenticated
  using (
    org_id in (select private.my_org_ids_as(array['owner', 'admin', 'hiring_manager']::public.org_role[]))
    or (select private.auth_is_admin())
  );

-- 2. The team's shape. One owner per organisation; an individual organisation holds no admin or
-- hiring manager, and at most one site supervisor (Open Question 1: yes), so someone hiring for their
-- own house can still name who watches the site.
create unique index org_members_one_owner_idx on public.org_members (org_id) where role = 'owner' and status = 'active';

create function private.org_members_team_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'removed' or (select o.type from public.organizations o where o.id = new.org_id) <> 'individual' then
    return new;
  end if;
  if new.role in ('admin', 'hiring_manager') then
    perform private.wfp_refuse('individual_team_role', 409);
  end if;
  if new.role = 'site_supervisor' and exists (
    select from public.org_members m
    where m.org_id = new.org_id and m.role = 'site_supervisor' and m.status <> 'removed' and m.profile_id <> new.profile_id
  ) then
    perform private.wfp_refuse('individual_team_full', 409);
  end if;
  return new;
end;
$$;
create trigger org_members_team_check before insert or update of role, status on public.org_members
  for each row execute function private.org_members_team_check();

-- 3. A notice to someone who isn't a user yet (section 11: a text with the install link, or an email).
-- It names the invite, not a person: the dispatcher reads the number or address from the invite, so
-- the notice itself holds ids only, and the contact goes when the invite's does.
alter table public.notifications
  alter column recipient_id drop not null,
  add column org_invite_id uuid references public.org_invites (id),
  add constraint notifications_one_recipient check (num_nonnulls(recipient_id, org_invite_id) = 1);
create index notifications_org_invite_id_idx on public.notifications (org_invite_id);

create function private.notify_invite_contact(p_invite public.org_invites, p_dedupe_key text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.notifications (recipient_id, org_invite_id, type, payload, critical, deliver_after, push_status, sms_status, email_status, dedupe_key)
  values (
    null,
    p_invite.id,
    'org_invite.contact',
    jsonb_build_object('invite_id', p_invite.id, 'org_id', p_invite.org_id),
    false,
    -- Someone without an account has no quiet hours of their own: a profile's default ones.
    private.after_quiet_hours(private.app_now(), 'Africa/Accra', '21:00', '06:00'),
    'none',
    (case when p_invite.phone_e164 is not null then 'pending' else 'none' end)::public.delivery_status,
    (case when p_invite.email is not null then 'pending' else 'none' end)::public.delivery_status,
    p_dedupe_key
  )
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- An ended invite's notices still waiting go nowhere.
create function private.cancel_invite_notices(p_invite_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.notifications n
     set sms_status = case when n.sms_status = 'pending' then 'none'::public.delivery_status else n.sms_status end,
         email_status = case when n.email_status = 'pending' then 'none'::public.delivery_status else n.email_status end
   where n.org_invite_id = p_invite_id and (n.sms_status = 'pending' or n.email_status = 'pending');
$$;

-- Tells the invitee: in the app if the number or address is a user's, otherwise by text or email.
create function private.send_org_invite(p_invite public.org_invites)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_recipient uuid;
  v_key text := p_invite.id || ':' || extract(epoch from private.app_now())::bigint;
begin
  select pr.id into v_recipient
  from public.profiles pr
  where pr.status = 'active'
    and ((p_invite.phone_e164 is not null and pr.phone_e164 = p_invite.phone_e164)
      or (p_invite.email is not null and pr.email = p_invite.email))
  limit 1;
  if v_recipient is not null then
    perform private.notify(v_recipient, 'org_invite.received', 'org_invite.received:' || v_key,
      jsonb_build_object('invite_id', p_invite.id, 'org_id', p_invite.org_id), false, false, p_invite.email is not null);
  else
    perform private.notify_invite_contact(p_invite, 'org_invite.contact:' || v_key);
  end if;
end;
$$;

-- Redefined from 20261118090000_notify_dispatch_limits.sql: a notice names a profile or an invite, so
-- the number and address come from whichever it names, and only a profile has push tokens.
create or replace function public.claim_notifications(p_claim_id uuid, p_limit integer default 50)
returns table (
  id uuid,
  type text,
  payload jsonb,
  critical boolean,
  push_status public.delivery_status,
  sms_status public.delivery_status,
  email_status public.delivery_status,
  attempts integer,
  phone_e164 text,
  email text,
  push_tokens text[]
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_spent record;
begin
  if p_claim_id is null or p_limit is null or p_limit < 1 or p_limit > 200 then
    perform private.wfp_refuse('claim_invalid', 400);
  end if;

  -- Notices whose third claim lapsed with a channel still sending: those channels have had their
  -- three attempts, so they fail for good, and a critical SMS among them is raised to the admin.
  for v_spent in
    select n.id, n.critical and n.sms_status = 'sending' as sms_lost
    from public.notifications n
    where n.claimed_until < private.app_now()
      and n.attempts >= 3
      and (n.push_status = 'sending' or n.sms_status = 'sending' or n.email_status = 'sending')
    for update skip locked
  loop
    update public.notifications n
       set push_status = case when n.push_status = 'sending' then 'failed'::public.delivery_status else n.push_status end,
           sms_status = case when n.sms_status = 'sending' then 'failed'::public.delivery_status else n.sms_status end,
           email_status = case when n.email_status = 'sending' then 'failed'::public.delivery_status else n.email_status end,
           last_error = 'claim_lapsed',
           claim_id = null,
           claimed_until = null
     where n.id = v_spent.id;
    if v_spent.sms_lost then
      perform private.file_ops_issue('function notify-dispatch', v_spent.id::text, 'critical_sms_failed', 'claim_lapsed');
    end if;
  end loop;

  return query
  with due as (
    select n.id
    from public.notifications n
    where n.deliver_after <= private.app_now()
      and (n.claimed_until is null or n.claimed_until < private.app_now())
      and (n.push_status in ('pending', 'sending') or n.sms_status in ('pending', 'sending') or n.email_status in ('pending', 'sending'))
    order by n.deliver_after
    limit p_limit
    for update skip locked
  ),
  claimed as (
    update public.notifications n
       set claim_id = p_claim_id,
           claimed_until = private.app_now() + interval '2 minutes',
           attempts = n.attempts + 1,
           push_status = case when n.push_status in ('pending', 'sending') then 'sending'::public.delivery_status else n.push_status end,
           sms_status = case when n.sms_status in ('pending', 'sending') then 'sending'::public.delivery_status else n.sms_status end,
           email_status = case when n.email_status in ('pending', 'sending') then 'sending'::public.delivery_status else n.email_status end
      from due
     where n.id = due.id
    returning n.*
  )
  select c.id, c.type, c.payload, c.critical, c.push_status, c.sms_status, c.email_status, c.attempts,
         coalesce(p.phone_e164, i.phone_e164),
         coalesce(p.email, i.email),
         case when c.recipient_id is null then '{}'::text[]
              else array(select t.token from public.push_tokens t where t.profile_id = c.recipient_id order by t.last_seen_at desc) end
  from claimed c
  left join public.profiles p on p.id = c.recipient_id
  left join public.org_invites i on i.id = c.org_invite_id;
end;
$$;

-- 4. Commands (SUPER_PROMPT 5.3, step 4; section 8: owner and admin write).

-- An invite: by phone or by email, with a role other than owner. Safe to repeat with the same id.
create function public.invite_member(
  p_id uuid,
  p_org_id uuid,
  p_role public.org_role,
  p_phone_e164 text default null,
  p_email text default null
)
returns public.org_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_invite public.org_invites;
  v_phone text := nullif(btrim(p_phone_e164), '');
  v_email text := lower(nullif(btrim(p_email), ''));
  v_now timestamptz := private.app_now();
  v_days integer := coalesce((private.setting('org_invite_days') #>> '{}')::integer, 7);
begin
  if p_id is null then
    perform private.wfp_refuse('command_id_required', 400);
  end if;
  perform private.lock_my_active_profile();
  select * into v_org from private.lock_my_org(p_org_id, array['owner', 'admin']::public.org_role[]);

  select i.* into v_invite from public.org_invites i where i.id = p_id;
  if found then
    if v_invite.org_id = v_org.id then
      return v_invite;
    end if;
    perform private.wfp_refuse('command_id_reused', 409);
  end if;

  if num_nonnulls(v_phone, v_email) <> 1 then
    perform private.wfp_refuse('invite_contact_required', 400);
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    perform private.wfp_refuse('phone_invalid', 400);
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    perform private.wfp_refuse('email_invalid', 400);
  end if;
  if p_role is null or p_role = 'owner' then
    perform private.wfp_refuse('invite_role_invalid', 400);
  end if;
  if v_org.type = 'individual' and p_role <> 'site_supervisor' then
    perform private.wfp_refuse('individual_team_role', 409);
  end if;

  if exists (
    select from public.org_members m
    join public.profiles pr on pr.id = m.profile_id
    where m.org_id = v_org.id and m.status = 'active'
      and ((v_phone is not null and pr.phone_e164 = v_phone) or (v_email is not null and pr.email = v_email))
  ) then
    perform private.wfp_refuse('already_member', 409);
  end if;

  -- One live invite per number or address: one past its time ends first.
  update public.org_invites i
     set status = 'expired', ended_at = v_now
   where i.org_id = v_org.id and i.status = 'pending' and i.expires_at <= v_now
     and ((v_phone is not null and i.phone_e164 = v_phone) or (v_email is not null and i.email = v_email));
  if exists (
    select from public.org_invites i
    where i.org_id = v_org.id and i.status = 'pending'
      and ((v_phone is not null and i.phone_e164 = v_phone) or (v_email is not null and i.email = v_email))
  ) then
    perform private.wfp_refuse('invite_pending', 409);
  end if;
  if v_org.type = 'individual' and (
    exists (select from public.org_members m where m.org_id = v_org.id and m.role = 'site_supervisor' and m.status <> 'removed')
    or exists (select from public.org_invites i where i.org_id = v_org.id and i.status = 'pending' and i.expires_at > v_now)
  ) then
    perform private.wfp_refuse('individual_team_full', 409);
  end if;
  -- 50 a day keeps a mistaken loop from texting strangers, far above any real team's need.
  if not public.take_rate_limit('invite_member', encode(extensions.digest(v_org.id::text, 'sha256'), 'hex'), 50, 86400) then
    perform private.wfp_refuse('invite_limit_reached', 429);
  end if;

  insert into public.org_invites (id, org_id, invited_by, phone_e164, email, role, sent_at, expires_at)
  values (p_id, v_org.id, auth.uid(), v_phone, v_email, p_role, v_now, v_now + make_interval(days => v_days))
  returning * into v_invite;
  perform private.send_org_invite(v_invite);
  return v_invite;
end;
$$;

-- An invite of the caller's organisation, locked for the owner or an admin: the organisation first,
-- then the invite (section 3's lock order).
create function private.lock_org_invite(p_id uuid)
returns public.org_invites
language plpgsql
set search_path = ''
as $$
declare
  v_invite public.org_invites;
begin
  select i.* into v_invite from public.org_invites i where i.id = p_id;
  if not found then
    perform private.wfp_refuse('invite_missing', 404);
  end if;
  perform private.lock_my_org(v_invite.org_id, array['owner', 'admin']::public.org_role[]);
  select i.* into v_invite from public.org_invites i where i.id = p_id for update;
  return v_invite;
end;
$$;

create function public.withdraw_invite(p_id uuid)
returns public.org_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.org_invites;
begin
  perform private.lock_my_active_profile();
  select * into v_invite from private.lock_org_invite(p_id);
  if v_invite.status = 'withdrawn' then
    return v_invite;
  end if;
  if v_invite.status <> 'pending' then
    perform private.wfp_refuse('invite_ended', 409, jsonb_build_object('status', v_invite.status));
  end if;
  update public.org_invites i set status = 'withdrawn', ended_at = private.app_now() where i.id = p_id returning * into v_invite;
  perform private.cancel_invite_notices(p_id);
  return v_invite;
end;
$$;

-- Sends the invite again, at most once an hour, with a fresh week to answer.
create function public.resend_invite(p_id uuid)
returns public.org_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.org_invites;
  v_now timestamptz := private.app_now();
  v_days integer := coalesce((private.setting('org_invite_days') #>> '{}')::integer, 7);
begin
  perform private.lock_my_active_profile();
  select * into v_invite from private.lock_org_invite(p_id);
  if v_invite.status <> 'pending' or v_invite.expires_at <= v_now then
    perform private.wfp_refuse('invite_ended', 409, jsonb_build_object('status', v_invite.status));
  end if;
  if v_invite.sent_at > v_now - interval '1 hour' then
    perform private.wfp_refuse('resend_too_soon', 429, jsonb_build_object('next_at', v_invite.sent_at + interval '1 hour'));
  end if;
  update public.org_invites i
     set sent_at = v_now, expires_at = v_now + make_interval(days => v_days)
   where i.id = p_id
  returning * into v_invite;
  perform private.cancel_invite_notices(p_id);
  perform private.send_org_invite(v_invite);
  return v_invite;
end;
$$;

-- The caller's invites still open, matched by their verified number or address.
create function public.my_org_invites()
returns table (
  id uuid,
  org_id uuid,
  org_type public.org_type,
  org_name text,
  logo_path text,
  verified boolean,
  role public.org_role,
  invited_by_name text,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.org_id, c.type, c.name, c.logo_path, c.verified, i.role, inviter.full_name, i.expires_at
  from public.profiles me
  join public.org_invites i
    on i.status = 'pending' and i.expires_at > private.app_now()
   and ((me.phone_e164 is not null and i.phone_e164 = me.phone_e164) or (me.email is not null and i.email = me.email))
  join public.org_cards c on c.org_id = i.org_id
  join public.profiles inviter on inviter.id = i.invited_by
  where me.id = auth.uid() and me.status = 'active'
    and not exists (select from public.org_members m where m.org_id = i.org_id and m.profile_id = me.id and m.status = 'active')
  order by i.sent_at;
$$;

-- One of the caller's invites, for their answer: the organisation first, then the invite. An invite
-- for another number or address is missing to them.
create function private.lock_my_org_invite(p_id uuid, p_profile public.profiles)
returns public.org_invites
language plpgsql
set search_path = ''
as $$
declare
  v_invite public.org_invites;
begin
  select i.* into v_invite from public.org_invites i where i.id = p_id;
  -- coalesce: a comparison with an empty column is unknown, not false, and an unknown here would let
  -- anyone through (found by 29_org_invites_test).
  if not found or not coalesce(
    (p_profile.phone_e164 is not null and v_invite.phone_e164 = p_profile.phone_e164)
    or (p_profile.email is not null and v_invite.email = p_profile.email)
    or v_invite.accepted_by = p_profile.id,
    false
  ) then
    perform private.wfp_refuse('invite_missing', 404);
  end if;
  perform 1 from public.organizations o where o.id = v_invite.org_id for update;
  select i.* into v_invite from public.org_invites i where i.id = p_id for update;
  if v_invite.status = 'pending' and v_invite.expires_at <= private.app_now() then
    update public.org_invites i set status = 'expired', ended_at = private.app_now() where i.id = p_id returning * into v_invite;
    perform private.cancel_invite_notices(p_id);
  end if;
  return v_invite;
end;
$$;

-- The invitee joins the team with the invite's role. Accepting again returns the same answer.
create function public.accept_org_invite(p_id uuid)
returns public.org_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_invite public.org_invites;
begin
  select * into v_profile from private.lock_my_active_profile();
  select * into v_invite from private.lock_my_org_invite(p_id, v_profile);
  if v_invite.status = 'accepted' and v_invite.accepted_by = v_profile.id then
    return v_invite;
  end if;
  if v_invite.status <> 'pending' then
    perform private.wfp_refuse('invite_ended', 409, jsonb_build_object('status', v_invite.status));
  end if;
  insert into public.org_members as m (org_id, profile_id, role, status)
  values (v_invite.org_id, v_profile.id, v_invite.role, 'active')
  on conflict (org_id, profile_id) do update
    set role = excluded.role, status = 'active'
    where m.status <> 'active';
  update public.org_invites i
     set status = 'accepted', accepted_by = v_profile.id, ended_at = private.app_now()
   where i.id = p_id
  returning * into v_invite;
  perform private.cancel_invite_notices(p_id);
  -- A team member works on the employer side of the app.
  update public.profiles p
     set is_employer = true,
         active_role = case when p.is_worker then p.active_role else 'employer' end
   where p.id = v_profile.id and not p.is_employer;
  perform private.notify(v_invite.invited_by, 'org_invite.accepted', 'org_invite.accepted:' || p_id,
    jsonb_build_object('invite_id', p_id, 'org_id', v_invite.org_id));
  return v_invite;
end;
$$;

create function public.decline_org_invite(p_id uuid)
returns public.org_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_invite public.org_invites;
begin
  select * into v_profile from private.lock_my_active_profile();
  select * into v_invite from private.lock_my_org_invite(p_id, v_profile);
  if v_invite.status = 'declined' then
    return v_invite;
  end if;
  if v_invite.status <> 'pending' then
    perform private.wfp_refuse('invite_ended', 409, jsonb_build_object('status', v_invite.status));
  end if;
  update public.org_invites i set status = 'declined', ended_at = private.app_now() where i.id = p_id returning * into v_invite;
  perform private.cancel_invite_notices(p_id);
  return v_invite;
end;
$$;

-- A member's role: the owner changes any member's but their own; an admin changes a hiring manager's
-- or a site supervisor's. Nobody becomes, or stops being, the owner here.
create function public.set_member_role(p_org_id uuid, p_profile_id uuid, p_role public.org_role)
returns public.org_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.org_members;
  v_member public.org_members;
begin
  perform private.lock_my_active_profile();
  perform private.lock_my_org(p_org_id, array['owner', 'admin']::public.org_role[]);
  select m.* into v_me from public.org_members m where m.org_id = p_org_id and m.profile_id = auth.uid();
  select m.* into v_member from public.org_members m where m.org_id = p_org_id and m.profile_id = p_profile_id and m.status = 'active' for update;
  if not found then
    perform private.wfp_refuse('member_missing', 404);
  end if;
  if p_role is null or p_role = 'owner' or v_member.role = 'owner' then
    perform private.wfp_refuse('owner_role_fixed', 409);
  end if;
  if v_me.role = 'admin' and (v_member.role = 'admin' or p_role = 'admin') then
    perform private.wfp_refuse('owner_required', 403);
  end if;
  update public.org_members m set role = p_role
   where m.org_id = p_org_id and m.profile_id = p_profile_id
  returning * into v_member;
  return v_member;
end;
$$;

-- Removes a member: the owner removes anyone but themselves; an admin removes a hiring manager or a
-- site supervisor; any member but the owner may leave.
create function public.remove_member(p_org_id uuid, p_profile_id uuid)
returns public.org_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.org_members;
  v_member public.org_members;
begin
  perform private.lock_my_active_profile();
  perform 1 from public.organizations o where o.id = p_org_id for update;
  select m.* into v_me from public.org_members m where m.org_id = p_org_id and m.profile_id = auth.uid() and m.status = 'active';
  if not found then
    perform private.wfp_refuse('organization_missing', 404);
  end if;
  select m.* into v_member from public.org_members m where m.org_id = p_org_id and m.profile_id = p_profile_id for update;
  if not found or v_member.status <> 'active' then
    perform private.wfp_refuse('member_missing', 404);
  end if;
  if v_member.role = 'owner' then
    perform private.wfp_refuse('owner_role_fixed', 409);
  end if;
  if p_profile_id <> auth.uid() and not (
    v_me.role = 'owner' or (v_me.role = 'admin' and v_member.role in ('hiring_manager', 'site_supervisor'))
  ) then
    perform private.wfp_refuse('owner_required', 403);
  end if;
  update public.org_members m set status = 'removed'
   where m.org_id = p_org_id and m.profile_id = p_profile_id
  returning * into v_member;
  return v_member;
end;
$$;

-- 5. org_invites_expire, daily at 02:30 (section 6): an invite past its time ends, and 30 days after an
-- invite ends its number or address is deleted (Decision 4).
create function private.org_invites_expire()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_started timestamptz := private.job_run_start();
  v_now timestamptz := private.app_now();
  v_expired integer;
  v_cleared integer;
begin
  with expired as (
    update public.org_invites i
       set status = 'expired', ended_at = v_now
     where i.status = 'pending' and i.expires_at <= v_now
    returning i.id
  )
  select count(*) into v_expired from expired, lateral (select private.cancel_invite_notices(expired.id)) as cancelled;
  update public.org_invites i
     set phone_e164 = null, email = null, contact_deleted_at = v_now
   where i.status <> 'pending' and i.contact_deleted_at is null and i.ended_at <= v_now - interval '30 days';
  get diagnostics v_cleared = row_count;
  perform private.job_run_finish('org_invites_expire', v_started, jsonb_build_object('expired', v_expired, 'cleared', v_cleared));
end;
$$;
select cron.schedule('org_invites_expire', '30 2 * * *', 'select private.org_invites_expire()');

grant execute on function public.invite_member(uuid, uuid, public.org_role, text, text) to authenticated;
grant execute on function public.withdraw_invite(uuid) to authenticated;
grant execute on function public.resend_invite(uuid) to authenticated;
grant execute on function public.my_org_invites() to authenticated;
grant execute on function public.accept_org_invite(uuid) to authenticated;
grant execute on function public.decline_org_invite(uuid) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, public.org_role) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
