import type { EmailSender } from '../_shared/email.ts';
import type { Log } from '../_shared/log.ts';
import { messages, type Notice } from '../_shared/messages.ts';
import type { PushSender } from '../_shared/push.ts';
import type { SmsProvider } from '../_shared/sms.ts';

// The notification dispatcher (PLAN.md sections 6, 7 and 11). The every-minute job calls it with a
// single-use token; it claims the notices now due, sends each channel still to go, and reports each
// channel's outcome, so a failure is retried by the next run and a lapsed claim returns to the queue.
export type DeliveryStatus = 'none' | 'pending' | 'sending' | 'sent' | 'failed';

export type ClaimedNotice = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  critical: boolean;
  push_status: DeliveryStatus;
  sms_status: DeliveryStatus;
  email_status: DeliveryStatus;
  attempts: number;
  phone_e164: string | null;
  email: string | null;
  push_tokens: string[];
};

export type Outcome = { push?: DeliveryStatus; sms?: DeliveryStatus; email?: DeliveryStatus; error?: string };

export type NotifyDispatchDeps = {
  redeemToken: (token: string) => Promise<boolean>;
  claim: (claimId: string) => Promise<ClaimedNotice[]>;
  report: (id: string, claimId: string, outcome: Outcome) => Promise<void>;
  dropPushToken: (token: string) => Promise<void>;
  recordRun: (startedAt: Date, ok: boolean, counts: Record<string, number>, errorCode?: string) => Promise<void>;
  push?: PushSender;
  sms: SmsProvider[];
  email?: EmailSender;
  links: { adminPanel?: string };
  newClaimId: () => string;
  now: () => Date;
  log: Log;
};

async function deliver(notice: ClaimedNotice, deps: NotifyDispatchDeps): Promise<Outcome> {
  const lines = messages[notice.type];
  const content: Notice = { type: notice.type, payload: notice.payload };
  const outcome: Outcome = {};
  const errors: string[] = [];

  if (notice.push_status === 'sending') {
    if (!lines?.push) {
      outcome.push = 'failed';
      errors.push('push:no_lines');
    } else if (notice.push_tokens.length === 0) {
      // No phone has registered for push: the inbox holds the notice.
      outcome.push = 'none';
    } else if (!deps.push) {
      outcome.push = 'failed';
      errors.push('push:not_configured');
    } else {
      const result = await deps.push(notice.push_tokens, { ...lines.push(content), data: { notification_id: notice.id, type: notice.type } });
      for (const token of result.unregistered) await deps.dropPushToken(token);
      outcome.push = result.ok ? 'sent' : 'failed';
      if (!result.ok) errors.push(`push:${result.reason}`);
    }
  }

  if (notice.sms_status === 'sending') {
    if (!lines?.sms) {
      outcome.sms = 'failed';
      errors.push('sms:no_lines');
    } else if (!notice.phone_e164) {
      outcome.sms = 'none';
    } else if (deps.sms.length === 0) {
      outcome.sms = 'failed';
      errors.push('sms:not_configured');
    } else {
      const text = lines.sms(content);
      let sent = false;
      for (const provider of deps.sms) {
        const result = await provider.send(notice.phone_e164, text);
        if (result.ok) {
          sent = true;
          break;
        }
        errors.push(`sms:${provider.name}:${result.reason}`);
      }
      outcome.sms = sent ? 'sent' : 'failed';
    }
  }

  if (notice.email_status === 'sending') {
    if (!lines?.email) {
      outcome.email = 'failed';
      errors.push('email:no_lines');
    } else if (!notice.email) {
      outcome.email = 'none';
    } else if (!deps.email) {
      outcome.email = 'failed';
      errors.push('email:not_configured');
    } else {
      const result = await deps.email({ to: notice.email, ...lines.email(content, deps.links) }, `${notice.id}:email`);
      outcome.email = result.ok ? 'sent' : 'failed';
      if (!result.ok) errors.push(`email:${result.reason}`);
    }
  }

  if (errors.length > 0) outcome.error = errors.join(' ');
  return outcome;
}

export async function handleNotifyDispatch(request: Request, deps: NotifyDispatchDeps): Promise<Response> {
  if (request.method !== 'POST') return Response.json({ code: 'method_not_allowed' }, { status: 405 });
  const token = request.headers.get('x-dispatch-token') ?? '';
  if (!(await deps.redeemToken(token))) {
    deps.log('notify_dispatch.refused', { code: 'token_invalid' });
    return Response.json({ code: 'token_invalid' }, { status: 401 });
  }

  const startedAt = deps.now();
  const claimId = deps.newClaimId();
  const counts = { claimed: 0, sent: 0, failed: 0 };
  try {
    const notices = await deps.claim(claimId);
    counts.claimed = notices.length;
    for (const notice of notices) {
      const outcome = await deliver(notice, deps);
      await deps.report(notice.id, claimId, outcome);
      const statuses = [outcome.push, outcome.sms, outcome.email];
      if (statuses.includes('failed')) counts.failed += 1;
      else if (statuses.includes('sent')) counts.sent += 1;
    }
  } catch {
    deps.log('notify_dispatch.failed', { code: 'database_unavailable' });
    await deps.recordRun(startedAt, false, counts, 'database_unavailable').catch(() => {});
    return Response.json({ code: 'database_unavailable' }, { status: 503 });
  }
  await deps.recordRun(startedAt, true, counts);
  deps.log('notify_dispatch.done', { code: `claimed_${counts.claimed}` });
  return Response.json(counts);
}
