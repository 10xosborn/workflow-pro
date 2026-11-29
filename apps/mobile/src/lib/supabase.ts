import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@workflow-pro/shared';
import { AppState, Platform } from 'react-native';

import { readPublicEnv } from './public-env';
import { encryptedSessionStorage, memorySessionStorage } from './session-storage';

export type AppSupabaseClient = SupabaseClient<Database>;

let client: AppSupabaseClient | undefined;

// The app's one Supabase client (PLAN.md section 13), made on first use, so fixtures mode, which
// shows demo data, never needs the settings or a session.
export function getSupabase(): AppSupabaseClient {
  if (client) return client;
  const env = readPublicEnv();
  if (!env.ok) {
    throw new Error(
      `error[public_env_invalid]: ${env.problems.join('; ')} ` +
        '(fix: copy apps/mobile/.env.example to apps/mobile/.env.local and fill it in from `npx supabase status`)',
    );
  }
  const created = createClient<Database>(env.env.supabaseUrl, env.env.supabasePublishableKey, {
    auth: {
      storage: Platform.OS === 'web' ? memorySessionStorage() : encryptedSessionStorage,
      autoRefreshToken: true,
      persistSession: true,
      // Android and iOS have no URL to read a session from.
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
  // Supabase's advice for React Native: refresh the token only while the app is in front.
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void created.auth.startAutoRefresh();
    else void created.auth.stopAutoRefresh();
  });
  client = created;
  return created;
}
