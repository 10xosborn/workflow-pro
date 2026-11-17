import type { Database, Tables } from '@workflow-pro/shared';

import type { AppSupabaseClient } from '@/lib/supabase';

export type AppRole = Database['public']['Enums']['app_role'];
export type Profile = Tables<'profiles'>;

// The versions of the terms of use and the privacy notice the app shows now. A new version of
// either asks everyone to agree again; the database keeps which version each person accepted.
export const documentVersions = { terms: 1, privacy: 1 } as const;
export type DocumentKind = keyof typeof documentVersions;

export type Account = {
  profile: Profile;
  /** Whether the person has agreed to the current version of each document, and not withdrawn. */
  agreed: Record<DocumentKind, boolean>;
};

export async function fetchAccount(supabase: AppSupabaseClient, userId: string): Promise<Account> {
  const [profile, consents] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).single(),
    supabase.from('consents').select('kind, version').eq('profile_id', userId).is('withdrawn_at', null).in('kind', ['terms', 'privacy']),
  ]);
  if (profile.error) throw profile.error;
  if (consents.error) throw consents.error;
  const agreedTo = (kind: DocumentKind) => consents.data.some((row) => row.kind === kind && row.version === documentVersions[kind]);
  return { profile: profile.data, agreed: { terms: agreedTo('terms'), privacy: agreedTo('privacy') } };
}

// What a signed-in person still has to do before the app opens (P1 sign-in): pick a role, then
// confirm they're 18 or older and agree to the current documents. A suspended or deleted account
// goes no further.
export type SetupStep = 'blocked' | 'role' | 'agreements' | 'done';

export function setupStep(account: Account): SetupStep {
  if (account.profile.status !== 'active') return 'blocked';
  if (account.profile.active_role === null) return 'role';
  if (account.profile.age_confirmed_at === null || !account.agreed.terms || !account.agreed.privacy) return 'agreements';
  return 'done';
}
