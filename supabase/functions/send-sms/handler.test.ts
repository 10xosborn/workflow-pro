import { assertEquals } from 'jsr:@std/assert@1.0.14';
import { Webhook } from 'npm:standardwebhooks@1.0.0';

import type { LogFields } from '../_shared/log.ts';
import { codeKey, codeMessage, handleSendSms, numberKey, type HookPayload, type SendSmsDeps } from './handler.ts';
import { arkesel, type SendResult, type SmsProvider } from '../_shared/sms.ts';
import { makeVerifier } from './verify.ts';

const payload: HookPayload = { user: { id: 'user-1', phone: '+233241234567' }, sms: { otp: '482913' } };

// A provider that records what it was asked to send and answers as told.
function fakeProvider(name: string, result: SendResult) {
  const sent: { to: string; text: string }[] = [];
  const provider: SmsProvider = {
    name,
    send: (to, text) => {
      sent.push({ to, text });
      return Promise.resolve(result);
    },
  };
  return { provider, sent };
}

function deps(overrides: Partial<SendSmsDeps> = {}) {
  const logged: { event: string; fields?: LogFields }[] = [];
  const first = fakeProvider('arkesel', { ok: true, messageId: 'msg-1' });
  // The sends the function goes on with after answering (EdgeRuntime.waitUntil), to await in tests.
  const background: Promise<unknown>[] = [];
  const all: SendSmsDeps = {
    verify: (body) => JSON.parse(body) as HookPayload,
    isSuspended: () => Promise.resolve(false),
    firstForCode: () => Promise.resolve(true),
    takeAllowance: () => Promise.resolve(true),
    providers: [first.provider],
    answerWithinMs: 1000,
    waitUntil: (work) => {
      background.push(work);
    },
    log: (event, fields) => logged.push({ event, fields }),
    ...overrides,
  };
  return { all, logged, first, settled: () => Promise.all(background) };
}

// A provider that answers only when the test says, as a slow Arkesel would: no timer races the
// hook's own wait.
function heldProvider() {
  const sent: { to: string; text: string }[] = [];
  let answer: (result: SendResult) => void = () => {};
  let fail: (error: Error) => void = () => {};
  const provider: SmsProvider = {
    name: 'arkesel',
    send: (to, text) => {
      sent.push({ to, text });
      return new Promise<SendResult>((resolve, reject) => {
        answer = resolve;
        fail = reject;
      });
    },
  };
  return { provider, sent, answer: (result: SendResult) => answer(result), fail: (error: Error) => fail(error) };
}

const call = (body: unknown, d: SendSmsDeps) =>
  handleSendSms(new Request('http://localhost/send-sms', { method: 'POST', body: JSON.stringify(body) }), d);

// Auth passes a hook's refusal on to the app only from a 200 answer carrying the error object
// (supabase/auth internal/hooks/hookshttp); any other status reaches the app as a generic 500.
async function assertRefused(response: Response, httpCode: number, message: string) {
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { error: { http_code: httpCode, message } });
}

Deno.test('sends the code to a Ghana mobile number, and logs no number or code', async () => {
  const { all, logged, first } = deps();
  const response = await call(payload, all);

  assertEquals(response.status, 200);
  assertEquals(await response.json(), {});
  assertEquals(first.sent, [{ to: '+233241234567', text: codeMessage('482913') }]);
  assertEquals(logged, [{ event: 'send_sms.sent', fields: { provider: 'arkesel', message_id: 'msg-1' } }]);
  assertEquals(JSON.stringify(logged).includes('233241234567') || JSON.stringify(logged).includes('482913'), false);
});

Deno.test('the text carries the code and no more', () => {
  assertEquals(codeMessage('482913'), "Your Kraphtsmen code is 482913. Don't share it with anyone.");
});

Deno.test("keys a number's code count with an HMAC, which a list of every number can't undo", async () => {
  const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const key = await numberKey('function-secret', '+233241234567');
  const plain = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('+233241234567')));

  assertEquals(/^[0-9a-f]{64}$/.test(key), true);
  assertEquals(await numberKey('function-secret', '+233241234567'), key);
  assertEquals(key === plain, false);
  assertEquals(key === (await numberKey('another-secret', '+233241234567')), false);
  assertEquals(key === (await numberKey('function-secret', '+233241234568')), false);
});

Deno.test('refuses a call whose signature is wrong, and sends nothing', async () => {
  const { all, first } = deps({
    verify: () => {
      throw new Error('signature_invalid');
    },
  });
  const response = await call(payload, all);

  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: { http_code: 401, message: 'signature_invalid' } });
  assertEquals(first.sent, []);
});

Deno.test('refuses a number outside Ghana, and a Ghana fixed line', async () => {
  for (const phone of ['+447700900123', '+233302123456']) {
    const { all, first } = deps();
    const response = await call({ ...payload, user: { ...payload.user, phone } }, all);
    await assertRefused(response, 400, 'phone_country_not_allowed');
    assertEquals(first.sent, []);
  }
});

Deno.test('takes a number Auth sends without its plus sign', async () => {
  const { all, first } = deps();
  const response = await call({ ...payload, user: { ...payload.user, phone: '233241234567' } }, all);

  assertEquals(response.status, 200);
  assertEquals(first.sent[0].to, '+233241234567');
});

// Auth names the number the code is for in sms.phone: on a change of number it's the new one,
// while user.phone is still the old.
Deno.test('sends the code to the number Auth names for it, such as a new number being confirmed', async () => {
  const { all, first } = deps();
  const response = await call({ ...payload, sms: { ...payload.sms, phone: '233501234567' } }, all);

  assertEquals(response.status, 200);
  assertEquals(first.sent[0].to, '+233501234567');
});

Deno.test('refuses a payload without a six-digit code', async () => {
  const { all } = deps();
  const response = await call({ ...payload, sms: { otp: '12' } }, all);

  await assertRefused(response, 400, 'payload_invalid');
});

Deno.test('sends no code to a suspended account, and counts nothing against its number', async () => {
  let counted = false;
  const { all, first } = deps({
    isSuspended: () => Promise.resolve(true),
    takeAllowance: () => {
      counted = true;
      return Promise.resolve(true);
    },
  });
  const response = await call(payload, all);

  await assertRefused(response, 403, 'account_suspended');
  assertEquals(first.sent, []);
  assertEquals(counted, false);
});

Deno.test('sends nothing past the per-number cap', async () => {
  const { all, first } = deps({ takeAllowance: () => Promise.resolve(false) });
  const response = await call(payload, all);

  await assertRefused(response, 429, 'too_many_codes');
  assertEquals(first.sent, []);
});

// Not 503: the app's Supabase client reads a 502, 503 or 504 from Auth as no signal.
Deno.test('sends nothing when the database can’t be reached for the checks', async () => {
  const { all, first } = deps({ isSuspended: () => Promise.reject(new Error('connection refused')) });
  const response = await call(payload, all);

  await assertRefused(response, 500, 'database_unavailable');
  assertEquals(first.sent, []);
});

Deno.test('falls back to the next provider when the first fails', async () => {
  const failing = fakeProvider('arkesel', { ok: false, reason: 'timeout' });
  const backup = fakeProvider('hubtel', { ok: true, messageId: 'h-1' });
  const { all, logged } = deps({ providers: [failing.provider, backup.provider] });
  const response = await call(payload, all);

  assertEquals(response.status, 200);
  assertEquals(failing.sent.length, 1);
  assertEquals(backup.sent.length, 1);
  assertEquals(logged.map((entry) => entry.event), ['send_sms.provider_failed', 'send_sms.sent']);
});

Deno.test('answers that the code was not sent when every provider fails, or none is set up', async () => {
  const failing = fakeProvider('arkesel', { ok: false, reason: 'http_402' });
  const none = await call(payload, deps({ providers: [] }).all);
  const allFailed = await call(payload, deps({ providers: [failing.provider] }).all);

  await assertRefused(none, 500, 'sms_not_configured');
  await assertRefused(allFailed, 500, 'sms_not_sent');
});

// Auth tries a hook up to 3 times, 5 seconds each, with the same code (supabase/auth
// internal/hooks/hookshttp). A late attempt used to send a text each time: two or three codes, then
// an error in the app (3 Dec 2026).
Deno.test('sends each code once when Auth tries again, and counts it once against the number', async () => {
  const handled = new Set<string>();
  let counted = 0;
  const { all, first, logged } = deps({
    firstForCode: (userId, otp) => {
      const key = `${userId}:${otp}`;
      const fresh = !handled.has(key);
      handled.add(key);
      return Promise.resolve(fresh);
    },
    takeAllowance: () => {
      counted += 1;
      return Promise.resolve(true);
    },
  });
  const tried = await call(payload, all);
  const retried = await call(payload, all);
  const newCode = await call({ ...payload, sms: { otp: '730215' } }, all);

  assertEquals([tried.status, retried.status, newCode.status], [200, 200, 200]);
  assertEquals(await retried.json(), {});
  assertEquals(first.sent.map((text) => text.text), [codeMessage('482913'), codeMessage('730215')]);
  assertEquals(counted, 2);
  assertEquals(logged.map((entry) => entry.event), ['send_sms.sent', 'send_sms.repeat_skipped', 'send_sms.sent']);
});

Deno.test('refuses a suspended account even when Auth tries again', async () => {
  const { all, first } = deps({ firstForCode: () => Promise.resolve(false), isSuspended: () => Promise.resolve(true) });
  await assertRefused(await call(payload, all), 403, 'account_suspended');
  assertEquals(first.sent, []);
});

Deno.test('answers Auth in time while a slow provider still sends the text', async () => {
  const slow = heldProvider();
  const { all, logged, settled } = deps({ providers: [slow.provider], answerWithinMs: 5 });
  const response = await call(payload, all);

  assertEquals(response.status, 200);
  assertEquals(await response.json(), {});
  assertEquals(logged.map((entry) => entry.event), ['send_sms.answered_while_sending']);
  slow.answer({ ok: true, messageId: 'msg-9' });
  await settled();
  assertEquals(slow.sent, [{ to: '+233241234567', text: codeMessage('482913') }]);
  assertEquals(logged.map((entry) => entry.event), ['send_sms.answered_while_sending', 'send_sms.sent']);
});

Deno.test('logs a text that fails after Auth was answered', async () => {
  const slow = heldProvider();
  const { all, logged, settled } = deps({ providers: [slow.provider], answerWithinMs: 5 });
  assertEquals((await call(payload, all)).status, 200);
  slow.answer({ ok: false, reason: 'timeout' });
  await settled();

  assertEquals(logged, [
    { event: 'send_sms.answered_while_sending', fields: undefined },
    { event: 'send_sms.provider_failed', fields: { provider: 'arkesel', reason: 'timeout' } },
    { event: 'send_sms.failed', fields: { code: 'sms_not_sent' } },
  ]);
});

// The /review of 3 Dec 2026: a provider that throws (Hubtel, say) is one that failed, in Auth's
// wait or after it; an error left unhandled after the answer can end the worker, and with it other
// people's texts still going out.
Deno.test('a provider that throws counts as one that failed, and the next is tried', async () => {
  const throwing: SmsProvider = { name: 'hubtel', send: () => Promise.reject(new Error('boom')) };
  const backup = fakeProvider('arkesel', { ok: true, messageId: 'msg-2' });
  const { all, logged } = deps({ providers: [throwing, backup.provider] });
  const response = await call(payload, all);

  assertEquals(response.status, 200);
  assertEquals(await response.json(), {});
  assertEquals(backup.sent.length, 1);
  assertEquals(logged, [
    { event: 'send_sms.provider_failed', fields: { provider: 'hubtel', reason: 'internal' } },
    { event: 'send_sms.sent', fields: { provider: 'arkesel', message_id: 'msg-2' } },
  ]);
});

Deno.test('a provider that throws after Auth was answered is logged, not left unhandled', async () => {
  const slow = heldProvider();
  const { all, logged, settled } = deps({ providers: [slow.provider], answerWithinMs: 5 });
  assertEquals((await call(payload, all)).status, 200);
  slow.fail(new Error('boom'));
  await settled();

  assertEquals(logged.map((entry) => entry.event), ['send_sms.answered_while_sending', 'send_sms.provider_failed', 'send_sms.failed']);
});

// The /review of 3 Dec 2026: a text no provider accepts is logged as failed whichever way Auth was
// answered, so a count of failed codes sees both.
Deno.test('logs a text no provider accepts as failed when Auth is told it was not sent', async () => {
  const failing = fakeProvider('arkesel', { ok: false, reason: 'http_402' });
  const { all, logged } = deps({ providers: [failing.provider] });
  await assertRefused(await call(payload, all), 500, 'sms_not_sent');

  assertEquals(logged.map((entry) => entry.event), ['send_sms.provider_failed', 'send_sms.failed']);
});

Deno.test('sends nothing when the database can’t be reached to mark the code', async () => {
  const { all, first } = deps({ firstForCode: () => Promise.reject(new Error('connection refused')) });
  await assertRefused(await call(payload, all), 500, 'database_unavailable');
  assertEquals(first.sent, []);
});

Deno.test("keys a handled code by the account and the code, with an HMAC that holds neither", async () => {
  const key = await codeKey('secret', 'user-1', '482913');
  assertEquals(/^[0-9a-f]{64}$/.test(key), true);
  assertEquals(key === (await codeKey('secret', 'user-1', '482913')), true);
  assertEquals(key === (await codeKey('secret', 'user-1', '730215')), false);
  assertEquals(key === (await codeKey('secret', 'user-2', '482913')), false);
  assertEquals(key === (await numberKey('secret', '+233241234567')), false);
});

Deno.test('takes only POST', async () => {
  const response = await handleSendSms(new Request('http://localhost/send-sms'), deps().all);
  assertEquals(response.status, 405);
});

Deno.test('checks the Standard Webhooks signature, against either secret while one is rotated', () => {
  const oldSecret = btoa('an-old-test-secret-of-32-bytes!!');
  const newSecret = btoa('a-new-test-secret-of-32-bytes!!!');
  const body = JSON.stringify(payload);
  const id = 'msg_test';
  const at = new Date();
  const headers = (secret: string) => ({
    'webhook-id': id,
    'webhook-timestamp': String(Math.floor(at.getTime() / 1000)),
    'webhook-signature': new Webhook(secret).sign(id, at, body),
  });
  const verify = makeVerifier(`v1,whsec_${newSecret}|v1,whsec_${oldSecret}`);

  assertEquals(verify(body, headers(newSecret)), payload);
  assertEquals(verify(body, headers(oldSecret)), payload);
  let refused = false;
  try {
    verify(body, headers(btoa('someone-else-secret-of-32-bytes!')));
  } catch {
    refused = true;
  }
  assertEquals(refused, true);
});

// PLAN.md section 15: a replayed hook call is refused. Standard Webhooks allows five minutes.
Deno.test('refuses a replayed call, signed more than five minutes ago', () => {
  const secret = btoa('a-new-test-secret-of-32-bytes!!!');
  const body = JSON.stringify(payload);
  const signedAt = new Date(Date.now() - 10 * 60 * 1000);
  const verify = makeVerifier(`v1,whsec_${secret}`);
  let refused = false;
  try {
    verify(body, {
      'webhook-id': 'msg_replayed',
      'webhook-timestamp': String(Math.floor(signedAt.getTime() / 1000)),
      'webhook-signature': new Webhook(secret).sign('msg_replayed', signedAt, body),
    });
  } catch {
    refused = true;
  }
  assertEquals(refused, true);
});

Deno.test("Arkesel gets the key in its header, the number without its plus, and the sandbox flag in dev", async () => {
  const requests: { url: string; init: RequestInit }[] = [];
  const provider = arkesel({
    apiKey: 'test-key',
    senderId: 'KRAFT',
    sandbox: true,
    fetch: (url, init) => {
      requests.push({ url: String(url), init: init as RequestInit });
      return Promise.resolve(Response.json({ status: 'success', data: [{ recipient: '233241234567', id: 'ark-1' }] }));
    },
  });
  const result = await provider.send('+233241234567', 'Your Kraphtsmen code is 482913.');

  assertEquals(result, { ok: true, messageId: 'ark-1' });
  assertEquals(requests[0].url, 'https://sms.arkesel.com/api/v2/sms/send');
  assertEquals((requests[0].init.headers as Record<string, string>)['api-key'], 'test-key');
  assertEquals(JSON.parse(requests[0].init.body as string), {
    sender: 'KRAFT',
    message: 'Your Kraphtsmen code is 482913.',
    recipients: ['233241234567'],
    sandbox: true,
  });
});

Deno.test('Arkesel failures say why: a refusal by status, a timeout, no network', async () => {
  const answering = (response: Response) => arkesel({ apiKey: 'k', senderId: 'S', sandbox: false, fetch: () => Promise.resolve(response) });
  assertEquals(await answering(Response.json({ code: '402', message: 'Insufficient balance' }, { status: 402 })).send('+233241234567', 't'), {
    ok: false,
    reason: 'http_402',
  });

  const timingOut = arkesel({ apiKey: 'k', senderId: 'S', sandbox: false, fetch: () => Promise.reject(new DOMException('timed out', 'TimeoutError')) });
  assertEquals(await timingOut.send('+233241234567', 't'), { ok: false, reason: 'timeout' });

  const offline = arkesel({ apiKey: 'k', senderId: 'S', sandbox: false, fetch: () => Promise.reject(new TypeError('connection refused')) });
  assertEquals(await offline.send('+233241234567', 't'), { ok: false, reason: 'network' });
});
