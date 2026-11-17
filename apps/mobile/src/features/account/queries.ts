import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/lib/supabase';

import { documentVersions, fetchAccount, type Account, type AppRole, type DocumentKind } from './account';

export const accountKey = (userId: string | null) => ['account', userId] as const;

/** The signed-in person's profile and agreements; idle while nobody is signed in. */
export function useAccount(userId: string | null) {
  return useQuery({
    queryKey: accountKey(userId),
    queryFn: () => fetchAccount(getSupabase(), userId as string),
    enabled: userId !== null,
    // One retry, then the screen says what happened and offers Try again, rather than leaving the
    // splash up for a long run of retries without signal.
    retry: 1,
  });
}

/** The role choice after sign-in, and the role switch (`switch_role`). */
export function useSwitchRole(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (role: AppRole) => {
      const { data, error } = await getSupabase().rpc('switch_role', { p_role: role });
      if (error) throw error;
      return data;
    },
    onSuccess: (profile) => {
      queryClient.setQueryData<Account>(accountKey(userId), (account) => (account ? { ...account, profile } : account));
    },
  });
}

/** The 18+ confirmation (`confirm_age`) and agreement to each current document not yet agreed to. */
export function useAgree(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (account: Account) => {
      const supabase = getSupabase();
      const age = await supabase.rpc('confirm_age');
      if (age.error) throw age.error;
      const missing = (Object.keys(documentVersions) as DocumentKind[]).filter((kind) => !account.agreed[kind]);
      for (const kind of missing) {
        const { error } = await supabase.from('consents').insert({ profile_id: userId, kind, version: documentVersions[kind] });
        // 23505: already recorded, by an earlier try whose answer was lost.
        if (error && error.code !== '23505') throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKey(userId) }),
  });
}

/** Signs out on this phone only, and forgets what the app held for the account. */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().auth.signOut({ scope: 'local' });
      if (error) throw error;
    },
    onSuccess: () => queryClient.clear(),
  });
}
