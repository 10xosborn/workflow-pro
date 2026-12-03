import type { Log } from '../_shared/log.ts';
import type { SendResult, SmsProvider } from '../_shared/sms.ts';

// The Send SMS hook (PLAN.md section 7, P1 sign-in step 4): Auth calls this with the number and
// the code, signed with the hook secret (Standard Webhooks). It sends Ghana numbers only, for now:
// other countries wait for the foreign-numbers flag (Decision 1). It sends nothing to a suspended
// account or past the per-number cap, and tries each provider in turn.
// Auth gives the hook 5 seconds in all, one deadline for every attempt (supabase/auth
// internal/hooks/hookshttp/hookshttp.go). An answer later than that ends the request, unretried,
// and the app says the code couldn't be sent; only a network error before then is retried, 2
// seconds later, with the same code and a new webhook-id. A cold start (2.7 seconds on 3 Dec
// 2026), the checks and a slow provider passed 5 seconds while the text still went out, so a
// tester saw that error with codes arriving, and asked again (3 Dec 2026). So Auth is answered
// within `answerWithinMs` of the send starting, a slow text finishes after the answer, and each
// code goes once whatever Auth retries.
// `sms.phone` is the number the code is for: on a change of number it's the new one, while
// `user.phone` is still the old (supabase/auth internal/api/phone.go).
export type HookPayload = { user: { id: string; phone: string }; sms: { otp: string; phone?: string } };

export type SendSmsDeps = {
  /** Checks the signature and returns the payload; throws when the signature is wrong. */
  verify: (payload: string, headers: Record<string, string>) => HookPayload;
  isSuspended: (userId: string) => Promise<boolean>;
  /** Marks the code as handled; false when it already was, by an attempt Auth then retried. */
  firstForCode: (userId: string, otp: string) => Promise<boolean>;
  /** Counts one code for the number; false once the number is past its cap. */
  takeAllowance: (phone: string) => Promise<boolean>;
  providers: SmsProvider[];
  /** How long Auth's answer waits for a provider to accept the text before answering anyway. */
  answerWithinMs: number;
  /** Keeps the function running for a text still being sent after Auth has its answer. */
  waitUntil: (work: Promise<unknown>) => void;
  log: Log;
};

// Ghana mobile numbers: +233, then 2 or 5, then eight digits (packages/shared phone.ts).
const ghanaMobile = /^\+233[25]\d{8}$/;

export function codeMessage(otp: string): string {
  return `Your Kraphtsmen code is ${otp}. Don't share it with anyone.`;
}

// Auth passes a hook's refusal on to the app, with its status and code, only when the hook answers
// 200 with { error: { http_code, message } }; any other answer reaches the app as a generic 500
// (supabase/auth internal/hooks/hookshttp). Never 502 to 504 either: the app's Supabase client
// reads those from Auth as no signal.
function refuse(httpCode: number, code: string): Response {
  return Response.json({ error: { http_code: httpCode, message: code } }, { status: 200 });
}

// For callers that aren't Auth: a real status, since nobody's sign-in waits on the answer.
function reject(status: number, code: string): Response {
  return Response.json({ error: { http_code: status, message: code } }, { status });
}

// The rate limit's key for a number (PLAN.md section 4.7: a hash, never the number): an HMAC with
// the function's own secret, because a plain hash of a Ghana mobile number is undone by trying
// all 200 million of them.
export function numberKey(secret: string, phone: string): Promise<string> {
  return hmacHex(secret, `sms_code:${phone}`);
}

// The key that marks a code as handled: the account and the code, so Auth's retries of one request
// share it and a new request (a new code) doesn't. An HMAC, so the table holds neither.
export function codeKey(secret: string, userId: string, otp: string): Promise<string> {
  return hmacHex(secret, `sms_code_once:${userId}:${otp}`);
}

async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Tries each provider in turn until one accepts the text, logging each outcome, and a text none
// accepts as failed. It never throws: a provider that throws is one that failed, so an error can't
// end the worker after Auth's answer, with other people's texts still going out.
async function sendText(providers: SmsProvider[], phone: string, text: string, log: Log): Promise<boolean> {
  for (const provider of providers) {
    let result: SendResult;
    try {
      result = await provider.send(phone, text);
    } catch {
      result = { ok: false, reason: 'internal' };
    }
    if (result.ok) {
      log('send_sms.sent', { provider: provider.name, message_id: result.messageId });
      return true;
    }
    log('send_sms.provider_failed', { provider: provider.name, reason: result.reason });
  }
  log('send_sms.failed', { code: 'sms_not_sent' });
  return false;
}

// The work's result, or 'waiting' once `ms` pass first. The timer is cleared either way.
function within<T>(work: Promise<T>, ms: number): Promise<T | 'waiting'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waiting = new Promise<'waiting'>((resolve) => {
    timer = setTimeout(() => resolve('waiting'), ms);
  });
  return Promise.race([work, waiting]).finally(() => clearTimeout(timer));
}

export async function handleSendSms(request: Request, deps: SendSmsDeps): Promise<Response> {
  if (request.method !== 'POST') return reject(405, 'method_not_allowed');

  let hook: HookPayload;
  try {
    hook = deps.verify(await request.text(), Object.fromEntries(request.headers));
  } catch {
    deps.log('send_sms.refused', { code: 'signature_invalid' });
    return reject(401, 'signature_invalid');
  }

  const raw = typeof hook?.sms?.phone === 'string' && hook.sms.phone !== '' ? hook.sms.phone : hook?.user?.phone;
  if (typeof raw !== 'string' || typeof hook.user?.id !== 'string' || typeof hook.sms?.otp !== 'string' || !/^\d{6}$/.test(hook.sms.otp)) {
    deps.log('send_sms.refused', { code: 'payload_invalid' });
    return refuse(400, 'payload_invalid');
  }
  const phone = raw.startsWith('+') ? raw : `+${raw}`;
  if (!ghanaMobile.test(phone)) {
    deps.log('send_sms.refused', { code: 'phone_country_not_allowed' });
    return refuse(400, 'phone_country_not_allowed');
  }
  let first: boolean;
  let suspended: boolean;
  let allowed: boolean;
  try {
    [first, suspended] = await Promise.all([deps.firstForCode(hook.user.id, hook.sms.otp), deps.isSuspended(hook.user.id)]);
    // A suspended account's attempt isn't counted against its number, and nor is a retry.
    allowed = suspended || !first || (await deps.takeAllowance(phone));
  } catch {
    // Without the database the checks can't be made, so no code goes out.
    deps.log('send_sms.failed', { code: 'database_unavailable' });
    return refuse(500, 'database_unavailable');
  }
  if (suspended) {
    deps.log('send_sms.refused', { code: 'account_suspended' });
    return refuse(403, 'account_suspended');
  }
  // Auth retrying after a network error: the first attempt sent the code, is sending it, or refused
  // it (a number past its cap, a provider that refused at once) without Auth hearing. Each answers
  // that the code is on its way, so a refusal Auth never heard isn't repeated, and the person asks
  // for a new code after a minute (the owner's choice, 3 Dec 2026).
  if (!first) {
    deps.log('send_sms.repeat_skipped');
    return Response.json({});
  }
  if (!allowed) {
    deps.log('send_sms.refused', { code: 'too_many_codes' });
    return refuse(429, 'too_many_codes');
  }
  if (deps.providers.length === 0) {
    deps.log('send_sms.failed', { code: 'sms_not_configured' });
    return refuse(500, 'sms_not_configured');
  }

  // A provider that refuses quickly is reported, so the app says the code wasn't sent; one still
  // working when the time is up is left to finish, and Auth hears the code is on its way.
  const sending = sendText(deps.providers, phone, codeMessage(hook.sms.otp), deps.log);
  const sent = await within(sending, deps.answerWithinMs);
  if (sent === 'waiting') {
    deps.waitUntil(sending);
    deps.log('send_sms.answered_while_sending');
    return Response.json({});
  }
  return sent ? Response.json({}) : refuse(500, 'sms_not_sent');
}
