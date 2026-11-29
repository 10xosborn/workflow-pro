import { FunctionsHttpError } from '@supabase/supabase-js';

import { getSupabase } from '@/lib/supabase';

// The app's side of account deletion: it calls the account-delete Edge Function with the person's
// own session, and says what came back.
export type DeleteOutcome = { kind: 'deleted' } | { kind: 'reauthenticate' } | { kind: 'refused'; code: string } | { kind: 'failed'; error: unknown };

export async function requestAccountDeletion(): Promise<DeleteOutcome> {
  const { error } = await getSupabase().functions.invoke('account-delete', { method: 'POST' });
  if (!error) return { kind: 'deleted' };
  if (error instanceof FunctionsHttpError) {
    const body = (await (error.context as Response).json().catch(() => null)) as { code?: unknown } | null;
    const code = typeof body?.code === 'string' ? body.code : null;
    if (code === 'reauthentication_required') return { kind: 'reauthenticate' };
    if (code !== null && (error.context as Response).status === 409) return { kind: 'refused', code };
  }
  return { kind: 'failed', error };
}
