import { assertEquals } from 'jsr:@std/assert@1.0.14';
import { Webhook } from 'npm:standardwebhooks@1.0.0';

import type { LogFields } from '../_shared/log.ts';
import { codeMessage, handleSendSms, type HookPayload, type SendSmsDeps } from './handler.ts';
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
  const all: SendSmsDeps = {
    verify: (body) => JSON.parse(body) as HookPayload,
    isSuspended: () => Promise.resolve(false),
    takeAllowance: () => Promise.resolve(true),
    providers: [first.provider],
    log: (event, fields) => logged.push({ event, fields }),
    ...overrides,
  };
  return { all, logged, first };
}

const call = (body: unknown, d: SendSmsDeps) =>
  handleSendSms(new Request('http://localhost/send-sms', { method: 'POST', body: JSON.stringify(body) }), d);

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
  assertEquals(codeMessage('482913'), "Your WorkFlow Pro code is 482913. Don't share it with anyone.");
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
    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: { http_code: 400, message: 'phone_country_not_allowed' } });
    assertEquals(first.sent, []);
  }
});

Deno.test('takes a number Auth sends without its plus sign', async () => {
  const { all, first } = deps();
  const response = await call({ ...payload, user: { ...payload.user, phone: '233241234567' } }, all);

  assertEquals(response.status, 200);
  assertEquals(first.sent[0].to, '+233241234567');
});

Deno.test('refuses a payload without a six-digit code', async () => {
  const { all } = deps();
  const response = await call({ ...payload, sms: { otp: '12' } }, all);

  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: { http_code: 400, message: 'payload_invalid' } });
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

  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: { http_code: 403, message: 'account_suspended' } });
  assertEquals(first.sent, []);
  assertEquals(counted, false);
});

Deno.test('sends nothing past the per-number cap', async () => {
  const { all, first } = deps({ takeAllowance: () => Promise.resolve(false) });
  const response = await call(payload, all);

  assertEquals(response.status, 429);
  assertEquals(await response.json(), { error: { http_code: 429, message: 'too_many_codes' } });
  assertEquals(first.sent, []);
});

Deno.test('sends nothing when the database can’t be reached for the checks', async () => {
  const { all, first } = deps({ isSuspended: () => Promise.reject(new Error('connection refused')) });
  const response = await call(payload, all);

  assertEquals(response.status, 503);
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

  assertEquals(none.status, 500);
  assertEquals(await none.json(), { error: { http_code: 500, message: 'sms_not_configured' } });
  assertEquals(allFailed.status, 502);
  assertEquals(await allFailed.json(), { error: { http_code: 502, message: 'sms_not_sent' } });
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

Deno.test("Arkesel gets the key in its header, the number without its plus, and the sandbox flag in dev", async () => {
  const requests: { url: string; init: RequestInit }[] = [];
  const provider = arkesel({
    apiKey: 'test-key',
    senderId: 'WorkFlowPro',
    sandbox: true,
    fetch: (url, init) => {
      requests.push({ url: String(url), init: init as RequestInit });
      return Promise.resolve(Response.json({ status: 'success', data: [{ recipient: '233241234567', id: 'ark-1' }] }));
    },
  });
  const result = await provider.send('+233241234567', 'Your WorkFlow Pro code is 482913.');

  assertEquals(result, { ok: true, messageId: 'ark-1' });
  assertEquals(requests[0].url, 'https://sms.arkesel.com/api/v2/sms/send');
  assertEquals((requests[0].init.headers as Record<string, string>)['api-key'], 'test-key');
  assertEquals(JSON.parse(requests[0].init.body as string), {
    sender: 'WorkFlowPro',
    message: 'Your WorkFlow Pro code is 482913.',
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
