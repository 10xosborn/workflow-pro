import { assertEquals } from 'jsr:@std/assert@1.0.14';

import { resendEmail, type EmailMessage, type EmailResult } from '../_shared/email.ts';
import { messages } from '../_shared/messages.ts';
import { expoPush, type PushMessage, type PushResult } from '../_shared/push.ts';
import type { SendResult, SmsProvider } from '../_shared/sms.ts';
import { handleNotifyDispatch, sendBudgetMs, type ClaimedNotice, type NotifyDispatchDeps, type Outcome } from './handler.ts';

const opsAlert: ClaimedNotice = {
  id: 'n-1',
  type: 'admin.ops_issue',
  payload: {},
  critical: false,
  push_status: 'none',
  sms_status: 'none',
  email_status: 'sending',
  attempts: 1,
  phone_e164: null,
  email: 'admin@example.com',
  push_tokens: [],
};

// A notice type with lines on every channel, for the tests only.
messages['test.everything'] = {
  push: () => ({ title: 'Work submitted', body: 'Open to review.' }),
  sms: () => 'Kraphtsmen: open the app to review.',
  email: () => ({ subject: 'Test', text: 'Test' }),
};
const everything: ClaimedNotice = {
  ...opsAlert,
  id: 'n-2',
  type: 'test.everything',
  critical: true,
  push_status: 'sending',
  sms_status: 'sending',
  email_status: 'sending',
  phone_e164: '+233241234567',
  email: 'worker@example.com',
  push_tokens: ['ExponentPushToken[a]', 'ExponentPushToken[b]'],
};

function deps(notices: ClaimedNotice[], overrides: Partial<NotifyDispatchDeps> = {}) {
  const reports: { id: string; claimId: string; outcome: Outcome }[] = [];
  const runs: { ok: boolean; counts: Record<string, number>; errorCode?: string }[] = [];
  const dropped: string[] = [];
  const emails: { message: EmailMessage; key: string }[] = [];
  const pushes: { tokens: string[]; message: PushMessage }[] = [];
  const texts: { to: string; text: string }[] = [];
  // The work the function goes on with after it answers (EdgeRuntime.waitUntil), to await in tests.
  const background: Promise<unknown>[] = [];
  const sms: SmsProvider = {
    name: 'arkesel',
    send: (to, text) => {
      texts.push({ to, text });
      return Promise.resolve<SendResult>({ ok: true, messageId: 'm-1' });
    },
  };
  const all: NotifyDispatchDeps = {
    redeemToken: (token) => Promise.resolve(token === 'good-token'),
    claim: () => Promise.resolve(notices),
    report: (id, claimId, outcome) => {
      reports.push({ id, claimId, outcome });
      return Promise.resolve();
    },
    dropPushToken: (token) => {
      dropped.push(token);
      return Promise.resolve();
    },
    recordRun: (_startedAt, ok, counts, errorCode) => {
      runs.push({ ok, counts, errorCode });
      return Promise.resolve();
    },
    push: (tokens, message) => {
      pushes.push({ tokens, message });
      return Promise.resolve<PushResult>({ ok: true, sent: tokens.length, unregistered: [] });
    },
    sms: [sms],
    email: (message, key) => {
      emails.push({ message, key });
      return Promise.resolve<EmailResult>({ ok: true, id: 'e-1' });
    },
    links: { adminPanel: 'https://admin.example.com' },
    newClaimId: () => 'claim-1',
    now: () => new Date('2026-11-18T06:01:00Z'),
    log: () => {},
    waitUntil: (work) => {
      background.push(work);
    },
    ...overrides,
  };
  return { all, reports, runs, dropped, emails, pushes, texts, settled: () => Promise.all(background) };
}

// The answer, once the work it started after answering has finished too.
async function call(d: ReturnType<typeof deps>, token = 'good-token') {
  const response = await handleNotifyDispatch(
    new Request('http://localhost/notify-dispatch', { method: 'POST', headers: { 'x-dispatch-token': token } }),
    d.all,
  );
  await d.settled();
  return response;
}

Deno.test('refuses a call without a good single-use token, and claims nothing', async () => {
  let claimed = false;
  const d = deps([opsAlert], {
    claim: () => {
      claimed = true;
      return Promise.resolve([]);
    },
  });
  const response = await call(d, 'replayed-token');

  assertEquals(response.status, 401);
  assertEquals(claimed, false);
});

Deno.test("emails the admins' ops alert, with the panel link and no personal details", async () => {
  const d = deps([opsAlert]);
  const response = await call(d);

  assertEquals(response.status, 202);
  assertEquals(d.emails.length, 1);
  assertEquals(d.emails[0].message.to, 'admin@example.com');
  assertEquals(d.emails[0].message.subject, 'Kraphtsmen: an ops issue needs a look');
  assertEquals(d.emails[0].message.text.includes('https://admin.example.com'), true);
  assertEquals(d.emails[0].key, 'n-1:email');
  assertEquals(d.reports, [{ id: 'n-1', claimId: 'claim-1', outcome: { email: 'sent' } }]);
  assertEquals(d.runs, [{ ok: true, counts: { claimed: 1, sent: 1, failed: 0, released: 0, unreported: 0 }, errorCode: undefined }]);
});

// PLAN.md section 6, Explicit timeouts: the scheduler's call times out after 10 seconds, so the
// function answers once it has claimed, and sends after answering.
Deno.test('answers as soon as the notices are claimed, and sends them after answering', async () => {
  const d = deps([opsAlert]);
  const response = await handleNotifyDispatch(
    new Request('http://localhost/notify-dispatch', { method: 'POST', headers: { 'x-dispatch-token': 'good-token' } }),
    d.all,
  );

  assertEquals(response.status, 202);
  assertEquals(await response.json(), { claimed: 1 });
  await d.settled();
  assertEquals(d.reports.length, 1);
  assertEquals(d.runs.length, 1);
});

// PLAN.md section 6, Each row on its own: one bad notice never holds up the rest.
Deno.test('a notice whose report fails holds up no other, and the run is recorded as not ok', async () => {
  const d = deps([everything, { ...everything, id: 'n-3' }]);
  const reported: string[] = [];
  d.all.report = (id) => {
    if (id === 'n-2') return Promise.reject(new Error('report failed'));
    reported.push(id);
    return Promise.resolve();
  };
  await call(d);

  assertEquals(d.texts.length, 2);
  assertEquals(reported, ['n-3']);
  assertEquals(d.runs, [{ ok: false, counts: { claimed: 2, sent: 2, failed: 0, released: 0, unreported: 1 }, errorCode: 'report_failed' }]);
});

Deno.test('a channel that throws fails on its own, and the other channels keep what happened', async () => {
  const throwing: SmsProvider = { name: 'arkesel', send: () => Promise.reject(new Error('boom')) };
  const d = deps([everything], { sms: [throwing] });
  await call(d);

  assertEquals(d.reports[0].outcome, { push: 'sent', sms: 'failed', email: 'sent', error: 'sms:internal' });
});

// Each notice must finish inside its two-minute claim, or a later run claims it too and sends it twice.
Deno.test('past its time budget it starts no new notice, and gives the rest back untried', async () => {
  const started = new Date('2026-11-18T06:01:00Z').getTime();
  let calls = 0;
  // The claim, then the first notice, then a check after the budget has run out.
  const d = deps([everything, { ...everything, id: 'n-3' }], {
    now: () => new Date(started + (calls++ < 2 ? 0 : sendBudgetMs + 1)),
  });
  await call(d);

  assertEquals(d.texts.length, 1);
  assertEquals(d.reports.map((report) => [report.id, report.outcome]), [
    ['n-2', { push: 'sent', sms: 'sent', email: 'sent' }],
    ['n-3', {}],
  ]);
  assertEquals(d.runs[0].counts.released, 1);
});

Deno.test('sends each channel a notice needs: push to every token, SMS, and email', async () => {
  const d = deps([everything]);
  await call(d);

  assertEquals(d.pushes[0].tokens, ['ExponentPushToken[a]', 'ExponentPushToken[b]']);
  assertEquals(d.pushes[0].message.data, { notification_id: 'n-2', type: 'test.everything' });
  assertEquals(d.texts, [{ to: '+233241234567', text: 'Kraphtsmen: open the app to review.' }]);
  assertEquals(d.reports[0].outcome, { push: 'sent', sms: 'sent', email: 'sent' });
});

Deno.test('drops a push token Expo no longer knows', async () => {
  const d = deps([everything], { push: (tokens) => Promise.resolve({ ok: true, sent: 1, unregistered: [tokens[1]] }) });
  await call(d);

  assertEquals(d.dropped, ['ExponentPushToken[b]']);
});

Deno.test('tries the next SMS provider when the first fails, and says why each failed', async () => {
  const failing: SmsProvider = { name: 'arkesel', send: () => Promise.resolve({ ok: false, reason: 'timeout' }) };
  const backup: SmsProvider = { name: 'hubtel', send: () => Promise.resolve({ ok: true }) };
  const allFailing = deps([everything], { sms: [failing] });
  const withBackup = deps([everything], { sms: [failing, backup] });
  await call(allFailing);
  await call(withBackup);

  assertEquals(withBackup.reports[0].outcome.sms, 'sent');
  assertEquals(allFailing.reports[0].outcome.sms, 'failed');
  assertEquals(allFailing.reports[0].outcome.error, 'sms:arkesel:timeout');
});

Deno.test('reports a channel with nowhere to go as none, and one with no settings as failed', async () => {
  const nowhere = deps([{ ...everything, push_tokens: [], phone_e164: null, email: null }]);
  const unset = deps([everything], { push: undefined, sms: [], email: undefined });
  await call(nowhere);
  await call(unset);

  assertEquals(nowhere.reports[0].outcome, { push: 'none', sms: 'none', email: 'none' });
  assertEquals(unset.reports[0].outcome, {
    push: 'failed',
    sms: 'failed',
    email: 'failed',
    error: 'push:not_configured sms:not_configured email:not_configured',
  });
});

Deno.test('fails a channel whose words are missing, so the gap is noticed', async () => {
  const d = deps([{ ...opsAlert, type: 'unknown.type' }]);
  await call(d);

  assertEquals(d.reports[0].outcome, { email: 'failed', error: 'email:no_lines' });
});

Deno.test('records a failed run when the database is unreachable', async () => {
  const d = deps([], { claim: () => Promise.reject(new Error('connection refused')) });
  const response = await call(d);

  assertEquals(response.status, 503);
  assertEquals(d.runs[0].ok, false);
  assertEquals(d.runs[0].errorCode, 'database_unavailable');
});

Deno.test('takes only POST', async () => {
  const response = await handleNotifyDispatch(new Request('http://localhost/notify-dispatch'), deps([]).all);
  assertEquals(response.status, 405);
});

Deno.test('Expo gets one message per token, and names the tokens it no longer knows', async () => {
  const requests: RequestInit[] = [];
  const push = expoPush({
    accessToken: 'expo-token',
    fetch: (_url, init) => {
      requests.push(init as RequestInit);
      return Promise.resolve(Response.json({ data: [{ status: 'ok', id: 't-1' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] }));
    },
  });
  const result = await push(['ExponentPushToken[a]', 'ExponentPushToken[b]'], { title: 'Work submitted', body: 'Open to review.' });

  assertEquals(result, { ok: true, sent: 1, unregistered: ['ExponentPushToken[b]'] });
  assertEquals((requests[0].headers as Record<string, string>).authorization, 'Bearer expo-token');
  assertEquals((JSON.parse(requests[0].body as string) as { to: string }[]).map((message) => message.to), ['ExponentPushToken[a]', 'ExponentPushToken[b]']);
});

Deno.test('Resend gets the idempotency key, so a retry sends nothing new', async () => {
  const requests: RequestInit[] = [];
  const email = resendEmail({
    apiKey: 'resend-key',
    from: 'Kraphtsmen <alerts@example.com>',
    fetch: (_url, init) => {
      requests.push(init as RequestInit);
      return Promise.resolve(Response.json({ id: 'e-9' }));
    },
  });
  const result = await email({ to: 'admin@example.com', subject: 'S', text: 'T' }, 'n-1:email');

  assertEquals(result, { ok: true, id: 'e-9' });
  assertEquals((requests[0].headers as Record<string, string>)['idempotency-key'], 'n-1:email');
  assertEquals(JSON.parse(requests[0].body as string), { from: 'Kraphtsmen <alerts@example.com>', to: ['admin@example.com'], subject: 'S', text: 'T' });
});

// Combined slice 1: an invite to someone without an account goes to the invite's number or address
// (claim_notifications reads them from the invite), with the install link once INSTALL_URL is set.
const inviteContact: ClaimedNotice = {
  ...opsAlert,
  id: 'n-3',
  type: 'org_invite.contact',
  payload: { invite_id: 'i-1', org_id: 'o-1' },
  sms_status: 'sending',
  email_status: 'none',
  phone_e164: '+233241234567',
  email: null,
};

Deno.test('texts an invite to someone without an account, with the install link once it is set', async () => {
  const withLink = deps([inviteContact], { links: { install: 'https://kraphtsmen.example/install' } });
  const withoutLink = deps([inviteContact], { links: {} });
  await call(withLink);
  await call(withoutLink);

  assertEquals(withLink.texts[0].to, '+233241234567');
  assertEquals(withLink.texts[0].text.endsWith('sign in with this number to answer: https://kraphtsmen.example/install'), true);
  assertEquals(withoutLink.texts[0].text.includes('Install the Kraphtsmen app and sign in with this number'), true);
  assertEquals(withLink.reports[0].outcome, { sms: 'sent' });
});

Deno.test('emails an invite to an address, naming no one', async () => {
  const d = deps([{ ...inviteContact, sms_status: 'none', email_status: 'sending', phone_e164: null, email: 'new.member@example.com' }], {
    links: { install: 'https://kraphtsmen.example/install' },
  });
  await call(d);

  assertEquals(d.emails[0].message.to, 'new.member@example.com');
  assertEquals(d.emails[0].message.text.includes('sign in with this email address to answer: https://kraphtsmen.example/install'), true);
  assertEquals(d.reports[0].outcome, { email: 'sent' });
});

Deno.test("a company's document notices say whose document it is", () => {
  const company = { type: 'document.approved', payload: { document_id: 'd-1', type: 'tin_certificate', org_id: 'o-1' } };
  const own = { type: 'document.approved', payload: { document_id: 'd-2', type: 'ghana_card' } };
  const expired = { type: 'document.expired', payload: { document_id: 'd-3', type: 'licence', org_id: 'o-1' } };

  assertEquals(messages['document.approved'].push?.(company).body, "One of your company's documents was approved. Open Kraphtsmen to see it.");
  assertEquals(messages['document.approved'].push?.(own).body, 'A document you added was approved. Open Kraphtsmen to see it.');
  assertEquals(messages['document.rejected'].push?.({ ...company, type: 'document.rejected' }).body.startsWith("One of your company's documents"), true);
  assertEquals(messages['document.expired'].push?.(expired).body, "Your company's licence has expired. Open Kraphtsmen to add the new one.");
  assertEquals(messages['document.expired'].push?.({ ...expired, payload: { ...expired.payload, type: 'insurance' } }).body.startsWith("Your company's insurance"), true);
});

Deno.test("the new owner's notice says why they own the company now, without naming anyone", () => {
  const left = { type: 'org.made_owner', payload: { org_id: 'o-1', reason: 'owner_left' } };
  const assigned = { type: 'org.made_owner', payload: { org_id: 'o-1', reason: 'assigned' } };

  assertEquals(messages['org.made_owner'].push?.(left), {
    title: "You're now the owner",
    body: "A company's owner deleted their account, so you run it now. Open Kraphtsmen to see which.",
  });
  assertEquals(messages['org.made_owner'].push?.(assigned)?.body.startsWith("Kraphtsmen's team made you the owner"), true);
});
