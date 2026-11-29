import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

import { log } from '../_shared/log.ts';
import { handleAccountDelete } from './handler.ts';

// Called by the app with the person's own access token (verify_jwt is on in supabase/config.toml).
// The service-role key is the function's own, provided by Supabase; it never leaves this function.
const env = (name: string) => Deno.env.get(name) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

Deno.serve((request) =>
  handleAccountDelete(request, {
    userFor: async (token) => {
      const { data, error } = await admin.auth.getUser(token);
      return error || !data.user ? null : { id: data.user.id };
    },
    deleteAccountData: async (userId) => {
      const { error } = await admin.rpc('delete_account', { p_profile_id: userId });
      if (!error) return {};
      // A refusal from section 5.10's guards carries its own code; anything else is a failure.
      return error.code && /^[a-z_]+$/.test(error.code) ? { refusal: error.code } : { failed: true };
    },
    deleteAuthUser: async (userId) => {
      const { error } = await admin.auth.admin.deleteUser(userId);
      return !error || error.status === 404;
    },
    now: () => new Date(),
    log,
  }),
);
