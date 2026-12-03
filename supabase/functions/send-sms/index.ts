import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

import { log } from '../_shared/log.ts';
import { codeKey, handleSendSms, numberKey } from './handler.ts';
import { arkesel, type SmsProvider } from '../_shared/sms.ts';
import { makeVerifier } from './verify.ts';

// The function's secrets live in Supabase's Edge Function secrets only (PLAN.md section 7, Where
// secrets live): SEND_SMS_HOOK_SECRETS (one or more `v1,whsec_...`, joined by `|` while one is
// rotated), ARKESEL_API_KEY, SMS_SENDER_ID, ARKESEL_SANDBOX ("true" in dev) and SMS_CODES_PER_HOUR.
// The service-role key, which Supabase gives every function, also keys the per-number rate limit,
// so it needs no secret of its own; a new key only restarts the hourly counts.
const env = (name: string) => Deno.env.get(name) ?? '';

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const codesPerHour = Number.parseInt(env('SMS_CODES_PER_HOUR'), 10) || 5;
// A text still being sent when Auth is answered has this long to be accepted (handler.ts).
const providers: SmsProvider[] = env('ARKESEL_API_KEY')
  ? [arkesel({ apiKey: env('ARKESEL_API_KEY'), senderId: env('SMS_SENDER_ID'), sandbox: env('ARKESEL_SANDBOX') === 'true', timeoutMs: 8000 })]
  : [];
const verify = makeVerifier(env('SEND_SMS_HOOK_SECRETS'));
// Supabase's Edge Runtime keeps the function running for a text it goes on sending after answering.
const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;

Deno.serve((request) =>
  handleSendSms(request, {
    verify,
    isSuspended: async (userId) => {
      const { data, error } = await admin.from('profiles').select('status').eq('id', userId).maybeSingle();
      if (error) throw error;
      return data?.status === 'suspended';
    },
    // Auth's attempts for one request all fall within its 5 seconds; an hour's window leaves a retry
    // little chance of falling into the next one.
    firstForCode: async (userId, otp) => {
      const { data, error } = await admin.rpc('take_rate_limit', {
        p_bucket: 'sms_code_once',
        p_key_hash: await codeKey(env('SUPABASE_SERVICE_ROLE_KEY'), userId, otp),
        p_limit: 1,
        p_window_seconds: 3600,
      });
      if (error) throw error;
      return data === true;
    },
    takeAllowance: async (phone) => {
      const { data, error } = await admin.rpc('take_rate_limit', {
        p_bucket: 'sms_code',
        p_key_hash: await numberKey(env('SUPABASE_SERVICE_ROLE_KEY'), phone),
        p_limit: codesPerHour,
        p_window_seconds: 3600,
      });
      if (error) throw error;
      return data === true;
    },
    providers,
    // Auth's 5 seconds, every attempt included, cover a cold start (about 2.7 seconds on 3 Dec 2026),
    // the checks and this wait, with time to spare (the owner's choice after the /review, 3 Dec 2026).
    answerWithinMs: 750,
    waitUntil: (work) => {
      if (runtime) runtime.waitUntil(work);
    },
    log,
  }),
);
