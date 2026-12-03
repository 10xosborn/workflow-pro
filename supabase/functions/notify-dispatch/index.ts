import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

import { resendEmail } from '../_shared/email.ts';
import { log } from '../_shared/log.ts';
import { expoPush } from '../_shared/push.ts';
import { arkesel, type SmsProvider } from '../_shared/sms.ts';
import { handleNotifyDispatch, type ClaimedNotice } from './handler.ts';

// Secrets (PLAN.md section 7, Where secrets live), in Supabase's Edge Function secrets only:
// EXPO_ACCESS_TOKEN (optional), ARKESEL_API_KEY, SMS_SENDER_ID, ARKESEL_SANDBOX, RESEND_API_KEY and
// EMAIL_FROM. ADMIN_PANEL_URL, once the panel has a home (OPEN-12), goes into admin emails, and
// INSTALL_URL (optional) into invites to someone without an account. Each channel without its
// settings reports failed, so nothing is silently dropped.
const env = (name: string) => Deno.env.get(name) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
// Supabase's Edge Runtime keeps the function running for the sends it goes on with after answering.
const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;
const sms: SmsProvider[] = env('ARKESEL_API_KEY')
  ? [arkesel({ apiKey: env('ARKESEL_API_KEY'), senderId: env('SMS_SENDER_ID'), sandbox: env('ARKESEL_SANDBOX') === 'true', timeoutMs: 5000 })]
  : [];

Deno.serve((request) =>
  handleNotifyDispatch(request, {
    redeemToken: async (token) => {
      const { data, error } = await admin.rpc('redeem_dispatch_token', { p_token: token, p_function: 'notify-dispatch' });
      return !error && data === true;
    },
    claim: async (claimId) => {
      const { data, error } = await admin.rpc('claim_notifications', { p_claim_id: claimId, p_limit: 50 });
      if (error) throw error;
      return (data ?? []) as ClaimedNotice[];
    },
    report: async (id, claimId, outcome) => {
      const { error } = await admin.rpc('report_notification', {
        p_id: id,
        p_claim_id: claimId,
        p_push: outcome.push,
        p_sms: outcome.sms,
        p_email: outcome.email,
        p_error: outcome.error,
      });
      if (error) throw error;
    },
    dropPushToken: async (token) => {
      await admin.rpc('drop_push_token', { p_token: token });
    },
    recordRun: async (startedAt, ok, counts, errorCode) => {
      await admin.rpc('record_job_run', {
        p_job: 'notify_dispatch',
        p_started_at: startedAt.toISOString(),
        p_ok: ok,
        p_counts: counts,
        p_error_code: errorCode,
      });
    },
    push: expoPush({ accessToken: env('EXPO_ACCESS_TOKEN') || undefined }),
    sms,
    email: env('RESEND_API_KEY') && env('EMAIL_FROM') ? resendEmail({ apiKey: env('RESEND_API_KEY'), from: env('EMAIL_FROM') }) : undefined,
    links: { adminPanel: env('ADMIN_PANEL_URL') || undefined, install: env('INSTALL_URL') || undefined },
    newClaimId: () => crypto.randomUUID(),
    now: () => new Date(),
    log,
    waitUntil: (work) => {
      if (runtime) runtime.waitUntil(work);
    },
  }),
);
