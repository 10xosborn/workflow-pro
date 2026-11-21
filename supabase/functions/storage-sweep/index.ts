import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

import { log } from '../_shared/log.ts';
import { handleStorageSweep, type Mark } from './handler.ts';

// Uses only the service role, from Supabase's own Edge Function environment (PLAN.md section 7);
// the second store's write key joins its secrets with D-BACKUP.
const env = (name: string) => Deno.env.get(name) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
// Supabase's Edge Runtime keeps the function running for the deletions it goes on with after answering.
const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;

Deno.serve((request) =>
  handleStorageSweep(request, {
    redeemToken: async (token) => {
      const { data, error } = await admin.rpc('redeem_dispatch_token', { p_token: token, p_function: 'storage-sweep' });
      return !error && data === true;
    },
    claim: async (claimId) => {
      const { data, error } = await admin.rpc('claim_storage_deletions', { p_claim_id: claimId, p_limit: 1000 });
      if (error) throw error;
      return (data ?? []) as Mark[];
    },
    remove: async (bucket, names) => {
      const { error } = await admin.storage.from(bucket).remove(names);
      return error ? { ok: false, reason: 'storage_error' } : { ok: true };
    },
    report: async (claimId) => {
      const { data, error } = await admin.rpc('report_storage_deletions', { p_claim_id: claimId });
      if (error) throw error;
      return Number(data ?? 0);
    },
    recordRun: async (startedAt, ok, counts, errorCode) => {
      await admin.rpc('record_job_run', {
        p_job: 'storage_sweep',
        p_started_at: startedAt.toISOString(),
        p_ok: ok,
        p_counts: counts,
        p_error_code: errorCode,
      });
    },
    newClaimId: () => crypto.randomUUID(),
    now: () => new Date(),
    log,
    waitUntil: (work) => {
      if (runtime) runtime.waitUntil(work);
    },
  }),
);
