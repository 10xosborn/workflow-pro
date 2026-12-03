import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { clearReadCache } from '@/lib/read-cache';
import { getSupabase } from '@/lib/supabase';

import { documentVersions, fetchAccount, type Account, type AppRole, type DocumentKind } from './account';
import { fetchConsents, giveConsent, withdrawConsent, type CaptureConsent } from './consents';
import type { NoticePref } from './notice-settings';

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
    onSuccess: async () => {
      queryClient.clear();
      await clearReadCache();
    },
  });
}

export const consentsKey = (userId: string) => ['consents', userId] as const;

/** Location and photo consent: on now, and whether ever given. */
export function useConsents(userId: string) {
  return useQuery({ queryKey: consentsKey(userId), queryFn: () => fetchConsents(getSupabase(), userId), retry: 1 });
}

// Each change reads the consents and the contract screens again, after a failure too: an answer
// lost on the way back may hide a change the database made.
function useRereadConsents(userId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: consentsKey(userId) }),
      queryClient.invalidateQueries({ queryKey: ['contract-overview'] }),
    ]);
}

/** Gives each consent in turn, as the first check-in's consent step or a settings switch does. */
export function useGiveConsents(userId: string) {
  const reread = useRereadConsents(userId);
  return useMutation({
    mutationFn: async (consents: readonly CaptureConsent[]) => {
      const supabase = getSupabase();
      for (const consent of consents) await giveConsent(supabase, userId, consent);
    },
    onSettled: reread,
  });
}

/** Withdraws one consent (`withdraw_consent`), which tells the clients the worker works for. */
export function useWithdrawConsent(userId: string) {
  const reread = useRereadConsents(userId);
  return useMutation({
    mutationFn: (consent: CaptureConsent) => withdrawConsent(getSupabase(), consent),
    onSettled: reread,
  });
}

export const noticePrefsKey = (userId: string | null) => ['notice-prefs', userId] as const;

/** The person's own notice choices (notification_prefs; RLS: own rows). No row means on. */
export function useNoticePrefs(userId: string | null) {
  return useQuery({
    queryKey: noticePrefsKey(userId),
    queryFn: async (): Promise<NoticePref[]> => {
      const { data, error } = await getSupabase().from('notification_prefs').select('type, channel, enabled');
      if (error) throw error;
      return data;
    },
    enabled: userId !== null,
    retry: 1,
  });
}

/**
 * Stores choices, one per type and channel. The screen changes at once and goes back if the save
 * fails, so a tick box answers the tap rather than waiting on the network.
 */
export function useSetNoticePrefs(userId: string) {
  const queryClient = useQueryClient();
  const key = noticePrefsKey(userId);
  const merge = (current: NoticePref[], changes: NoticePref[]) => [
    ...current.filter((pref) => !changes.some((change) => change.type === pref.type && change.channel === pref.channel)),
    ...changes,
  ];
  return useMutation({
    mutationFn: async (changes: NoticePref[]) => {
      const { error } = await getSupabase()
        .from('notification_prefs')
        .upsert(
          changes.map((change) => ({ profile_id: userId, ...change })),
          { onConflict: 'profile_id,type,channel' },
        );
      if (error) throw error;
    },
    onMutate: async (changes) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<NoticePref[]>(key);
      queryClient.setQueryData<NoticePref[]>(key, merge(before ?? [], changes));
      return { before };
    },
    onError: (_error, _changes, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
