import type { EmailSender } from '../_shared/email.ts';
import type { Log } from '../_shared/log.ts';
import { messages, type Links, type Notice } from '../_shared/messages.ts';
import type { PushSender } from '../_shared/push.ts';
import type { SmsProvider } from '../_shared/sms.ts';

// The notification dispatcher (PLAN.md sections 6, 7 and 11). The every-minute job calls it with a
// single-use token; it claims the notices now due, answers, then sends each channel still to go and
// reports each channel's outcome, so a failure is retried by the next run and a lapsed claim returns
// to the queue. Each notice and each channel is handled on its own, so one that fails, throws or
// can't be reported holds up no other (section 6, Each row on its own).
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
  links: Links;
  newClaimId: () => string;
  now: () => Date;
  log: Log;
  /** Keeps the function running for work it goes on with after answering (EdgeRuntime.waitUntil). */
  waitUntil: (work: Promise<unknown>) => void;
};

// A notice starts only this long after the claim, so the slowest one (every channel waiting its
// full five seconds) still finishes inside the two-minute claim; the rest go back to the queue.
export const sendBudgetMs = 75_000;

type Channel = 'push' | 'sms' | 'email';

// One channel's send. Anything it throws (a line that can't be written for this payload, say) fails
// that channel alone, so a text already sent isn't reported as failed and sent again.
async function onChannel(channel: Channel, errors: string[], send: () => Promise<DeliveryStatus>): Promise<DeliveryStatus> {
  try {
    return await send();
  } catch {
    errors.push(`${channel}:internal`);
    return 'failed';
  }
}

async function deliver(notice: ClaimedNotice, deps: NotifyDispatchDeps): Promise<Outcome> {
  const lines = messages[notice.type];
  const content: Notice = { type: notice.type, payload: notice.payload };
  const outcome: Outcome = {};
  const errors: string[] = [];

  if (notice.push_status === 'sending') {
    outcome.push = await onChannel('push', errors, async () => {
      if (!lines?.push) {
        errors.push('push:no_lines');
        return 'failed';
      }
      // No phone has registered for push: the inbox holds the notice.
      if (notice.push_tokens.length === 0) return 'none';
      if (!deps.push) {
        errors.push('push:not_configured');
        return 'failed';
      }
      const result = await deps.push(notice.push_tokens, { ...lines.push(content), data: { notification_id: notice.id, type: notice.type } });
      for (const token of result.unregistered) await deps.dropPushToken(token);
      if (!result.ok) errors.push(`push:${result.reason}`);
      return result.ok ? 'sent' : 'failed';
    });
  }

  if (notice.sms_status === 'sending') {
    outcome.sms = await onChannel('sms', errors, async () => {
      if (!lines?.sms) {
        errors.push('sms:no_lines');
        return 'failed';
      }
      if (!notice.phone_e164) return 'none';
      if (deps.sms.length === 0) {
        errors.push('sms:not_configured');
        return 'failed';
      }
      const text = lines.sms(content, deps.links);
      for (const provider of deps.sms) {
        const result = await provider.send(notice.phone_e164, text);
        if (result.ok) return 'sent';
        errors.push(`sms:${provider.name}:${result.reason}`);
      }
      return 'failed';
    });
  }

  if (notice.email_status === 'sending') {
    outcome.email = await onChannel('email', errors, async () => {
      if (!lines?.email) {
        errors.push('email:no_lines');
        return 'failed';
      }
      if (!notice.email) return 'none';
      if (!deps.email) {
        errors.push('email:not_configured');
        return 'failed';
      }
      const result = await deps.email({ to: notice.email, ...lines.email(content, deps.links) }, `${notice.id}:email`);
      if (!result.ok) errors.push(`email:${result.reason}`);
      return result.ok ? 'sent' : 'failed';
    });
  }

  if (errors.length > 0) outcome.error = errors.join(' ');
  return outcome;
}

// Sends the claimed notices one by one, after the answer has gone. A notice that can't be reported
// is counted and left: its claim lapses and the next run takes it again, up to its third attempt.
// Once the time budget is spent, the rest are reported with no outcome, which gives each back to
// the queue untried, with its attempt returned.
async function sendClaimed(notices: ClaimedNotice[], claimId: string, startedAt: Date, deps: NotifyDispatchDeps): Promise<void> {
  const counts = { claimed: notices.length, sent: 0, failed: 0, released: 0, unreported: 0 };
  for (const notice of notices) {
    const late = deps.now().getTime() - startedAt.getTime() > sendBudgetMs;
    const outcome = late ? {} : await deliver(notice, deps);
    try {
      await deps.report(notice.id, claimId, outcome);
    } catch {
      counts.unreported += 1;
      deps.log('notify_dispatch.unreported', { code: 'report_failed' });
    }
    const statuses = [outcome.push, outcome.sms, outcome.email];
    if (late) counts.released += 1;
    else if (statuses.includes('failed')) counts.failed += 1;
    else if (statuses.includes('sent')) counts.sent += 1;
  }
  const ok = counts.unreported === 0;
  try {
    await deps.recordRun(startedAt, ok, counts, ok ? undefined : 'report_failed');
  } catch {
    deps.log('notify_dispatch.unrecorded', { code: 'database_unavailable' });
  }
  deps.log('notify_dispatch.done', { code: `claimed_${counts.claimed}` });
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
  let notices: ClaimedNotice[];
  try {
    notices = await deps.claim(claimId);
  } catch {
    deps.log('notify_dispatch.failed', { code: 'database_unavailable' });
    await deps.recordRun(startedAt, false, { claimed: 0, sent: 0, failed: 0, released: 0, unreported: 0 }, 'database_unavailable').catch(() => {});
    return Response.json({ code: 'database_unavailable' }, { status: 503 });
  }
  // Section 6, Explicit timeouts: the scheduler's call gives up after 10 seconds, so the function
  // answers once the notices are claimed and sends them after answering; slow providers never make
  // the call look failed.
  deps.waitUntil(sendClaimed(notices, claimId, startedAt, deps));
  return Response.json({ claimed: notices.length }, { status: 202 });
}
