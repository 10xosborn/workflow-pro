-- Limits on notify-dispatch's retries (the P1 review, 18 Nov 2026; PLAN.md section 6). A claim that
-- lapses returns its notice to the queue only until the notice's third attempt: after that, its
-- channels still sending fail for good, so a notice whose run keeps dying after a send (a text, say)
-- never goes out again and again. And a report with no outcome gives a notice back untried, with
-- its attempt returned: the dispatcher reports so for notices it had no time to start. Neither
-- function's signature changes (section 15, rule 7).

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
         p.phone_e164, p.email,
         array(select t.token from public.push_tokens t where t.profile_id = c.recipient_id order by t.last_seen_at desc)
  from claimed c
  join public.profiles p on p.id = c.recipient_id;
end;
$$;

create or replace function public.report_notification(
  p_id uuid,
  p_claim_id uuid,
  p_push public.delivery_status default null,
  p_sms public.delivery_status default null,
  p_email public.delivery_status default null,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note public.notifications;
  v_final boolean;
  v_next public.delivery_status;
begin
  select * into v_note from public.notifications n where n.id = p_id and n.claim_id = p_claim_id for update;
  if not found then
    return;
  end if;

  -- No outcome at all: the dispatcher never started this notice. Its channels go back to the queue,
  -- and the attempt its claim counted is returned.
  if p_push is null and p_sms is null and p_email is null then
    update public.notifications n
       set push_status = case when n.push_status = 'sending' then 'pending'::public.delivery_status else n.push_status end,
           sms_status = case when n.sms_status = 'sending' then 'pending'::public.delivery_status else n.sms_status end,
           email_status = case when n.email_status = 'sending' then 'pending'::public.delivery_status else n.email_status end,
           attempts = greatest(n.attempts - 1, 0),
           claim_id = null,
           claimed_until = null
     where n.id = p_id;
    return;
  end if;

  v_final := v_note.attempts >= 3;
  v_next := case when v_final then 'failed'::public.delivery_status else 'pending'::public.delivery_status end;
  update public.notifications n
     set push_status = case when v_note.push_status <> 'sending' or p_push is null then n.push_status
                            when p_push = 'failed' then v_next else p_push end,
         sms_status = case when v_note.sms_status <> 'sending' or p_sms is null then n.sms_status
                           when p_sms = 'failed' then v_next else p_sms end,
         email_status = case when v_note.email_status <> 'sending' or p_email is null then n.email_status
                             when p_email = 'failed' then v_next else p_email end,
         last_error = left(p_error, 200),
         claim_id = null,
         claimed_until = null
   where n.id = p_id;
  if v_final and v_note.critical and v_note.sms_status = 'sending' and p_sms = 'failed' then
    perform private.file_ops_issue('function notify-dispatch', p_id::text, 'critical_sms_failed', left(p_error, 200));
  end if;
end;
$$;
