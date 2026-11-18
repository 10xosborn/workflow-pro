import type { Log } from '../_shared/log.ts';
import type { SmsProvider } from '../_shared/sms.ts';

// The Send SMS hook (PLAN.md section 7, P1 sign-in step 4): Auth calls this with the number and
// the code, signed with the hook secret (Standard Webhooks). It sends Ghana numbers only, for now:
// other countries wait for the foreign-numbers flag (Decision 1). It sends nothing to a suspended
// account or past the per-number cap, and tries each provider in turn.
// `sms.phone` is the number the code is for: on a change of number it's the new one, while
// `user.phone` is still the old (supabase/auth internal/api/phone.go).
export type HookPayload = { user: { id: string; phone: string }; sms: { otp: string; phone?: string } };

export type SendSmsDeps = {
  /** Checks the signature and returns the payload; throws when the signature is wrong. */
  verify: (payload: string, headers: Record<string, string>) => HookPayload;
  isSuspended: (userId: string) => Promise<boolean>;
  /** Counts one code for the number; false once the number is past its cap. */
  takeAllowance: (phone: string) => Promise<boolean>;
  providers: SmsProvider[];
  log: Log;
};

// Ghana mobile numbers: +233, then 2 or 5, then eight digits (packages/shared phone.ts).
const ghanaMobile = /^\+233[25]\d{8}$/;

export function codeMessage(otp: string): string {
  return `Your WorkFlow Pro code is ${otp}. Don't share it with anyone.`;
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
export async function numberKey(secret: string, phone: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`sms_code:${phone}`));
  return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, '0')).join('');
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
  let suspended: boolean;
  let allowed: boolean;
  try {
    suspended = await deps.isSuspended(hook.user.id);
    // A suspended account's attempt isn't counted against its number.
    allowed = suspended || (await deps.takeAllowance(phone));
  } catch {
    // Without the database the checks can't be made, so no code goes out.
    deps.log('send_sms.failed', { code: 'database_unavailable' });
    return refuse(500, 'database_unavailable');
  }
  if (suspended) {
    deps.log('send_sms.refused', { code: 'account_suspended' });
    return refuse(403, 'account_suspended');
  }
  if (!allowed) {
    deps.log('send_sms.refused', { code: 'too_many_codes' });
    return refuse(429, 'too_many_codes');
  }
  if (deps.providers.length === 0) {
    deps.log('send_sms.failed', { code: 'sms_not_configured' });
    return refuse(500, 'sms_not_configured');
  }

  const text = codeMessage(hook.sms.otp);
  for (const provider of deps.providers) {
    const result = await provider.send(phone, text);
    if (result.ok) {
      deps.log('send_sms.sent', { provider: provider.name, message_id: result.messageId });
      return Response.json({});
    }
    deps.log('send_sms.provider_failed', { provider: provider.name, reason: result.reason });
  }
  return refuse(500, 'sms_not_sent');
}
