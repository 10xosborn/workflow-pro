import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

import { log } from '../_shared/log.ts';
import { handleSendSms } from './handler.ts';
import { arkesel, type SmsProvider } from '../_shared/sms.ts';
import { makeVerifier } from './verify.ts';

// The function's secrets live in Supabase's Edge Function secrets only (PLAN.md section 7, Where
// secrets live): SEND_SMS_HOOK_SECRETS (one or more `v1,whsec_...`, joined by `|` while one is
// rotated), ARKESEL_API_KEY, SMS_SENDER_ID, ARKESEL_SANDBOX ("true" in dev) and SMS_CODES_PER_HOUR.
const env = (name: string) => Deno.env.get(name) ?? '';

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const codesPerHour = Number.parseInt(env('SMS_CODES_PER_HOUR'), 10) || 5;
const providers: SmsProvider[] = env('ARKESEL_API_KEY')
  ? [arkesel({ apiKey: env('ARKESEL_API_KEY'), senderId: env('SMS_SENDER_ID'), sandbox: env('ARKESEL_SANDBOX') === 'true' })]
  : [];
const verify = makeVerifier(env('SEND_SMS_HOOK_SECRETS'));

Deno.serve((request) =>
  handleSendSms(request, {
    verify,
    isSuspended: async (userId) => {
      const { data, error } = await admin.from('profiles').select('status').eq('id', userId).maybeSingle();
      if (error) throw error;
      return data?.status === 'suspended';
    },
    takeAllowance: async (phone) => {
      const { data, error } = await admin.rpc('take_rate_limit', {
        p_bucket: 'sms_code',
        p_key_hash: await sha256Hex(phone),
        p_limit: codesPerHour,
        p_window_seconds: 3600,
      });
      if (error) throw error;
      return data === true;
    },
    providers,
    log,
  }),
);
