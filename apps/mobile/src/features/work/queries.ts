import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { readCacheMaxAgeMs } from '@/lib/read-cache-policy';
import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

import { contractOverviewSchema, type ContractOverview } from './contract-overview';
import { termsFrom, type CrewInvite, type Engagement } from './my-work';

export const crewInvitesKey = (userId: string) => ['crew-invites', userId] as const;
export const myWorkKey = (userId: string) => ['my-work', userId] as const;
export const contractOverviewKey = (contractId: string) => ['contract-overview', contractId] as const;

/** The site record of one of this person's contracts, as its screen shows it (contract_overview()). */
export async function fetchContractOverview(supabase: AppSupabaseClient, contractId: string): Promise<ContractOverview> {
  const { data, error } = await supabase.rpc('contract_overview', { p_contract_id: contractId });
  if (error) throw error;
  return contractOverviewSchema.parse(data);
}

export function useContractOverview(contractId: string | undefined) {
  return useQuery({
    queryKey: contractOverviewKey(contractId ?? ''),
    queryFn: () => fetchContractOverview(getSupabase(), contractId as string),
    enabled: contractId !== undefined,
    retry: 1,
    gcTime: readCacheMaxAgeMs,
  });
}

/** The crew invites waiting for this person, matched by their verified phone number, oldest first. */
export async function fetchMyCrewInvites(supabase: AppSupabaseClient): Promise<CrewInvite[]> {
  const { data, error } = await supabase.rpc('my_crew_invites');
  if (error) throw error;
  return data.map((row) => ({ id: row.id, ...termsFrom(row) }));
}

/** This person's active engagements, oldest first. */
export async function fetchMyWork(supabase: AppSupabaseClient): Promise<Engagement[]> {
  const { data, error } = await supabase.rpc('my_work');
  if (error) throw error;
  return data.map((row) => ({ contractId: row.contract_id, projectId: row.project_id, pilot: row.mode === 'pilot', ...termsFrom(row) }));
}

export function useMyCrewInvites(userId: string) {
  return useQuery({ queryKey: crewInvitesKey(userId), queryFn: () => fetchMyCrewInvites(getSupabase()), retry: 1 });
}

export function useMyWork(userId: string) {
  return useQuery({ queryKey: myWorkKey(userId), queryFn: () => fetchMyWork(getSupabase()), retry: 1, gcTime: readCacheMaxAgeMs });
}

// The refusals that mean the terms on screen have ended: answered elsewhere, withdrawn or run out
// (crew_invite_not_live), no longer this person's (crew_invite_missing), or on a project that has
// closed (project_closed). my_crew_invites() no longer returns such terms.
const endedTermsCodes: ReadonlySet<unknown> = new Set(['crew_invite_not_live', 'crew_invite_missing', 'project_closed']);

export const termsEnded = (error: unknown) => endedTermsCodes.has((error as { code?: unknown } | null)?.code);

type AnswerCallbacks = {
  /** The terms had ended; runs before the invites reload, so the next screen can say why they went. */
  onEnded?: (error: unknown) => void;
};

/**
 * Confirms the terms, which starts the contract. My work reloads before the invites do, so the
 * screen goes from the terms straight to the contract, never through an empty list. Terms that had
 * ended reload the invites, so they leave the screen.
 */
export function useConfirmInvite(userId: string, { onEnded }: AnswerCallbacks = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await getSupabase().rpc('confirm_crew_invite', { p_id: id });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: myWorkKey(userId) });
      await queryClient.invalidateQueries({ queryKey: crewInvitesKey(userId) });
    },
    onError: async (error) => {
      if (!termsEnded(error)) return;
      onEnded?.(error);
      await queryClient.invalidateQueries({ queryKey: crewInvitesKey(userId) });
    },
  });
}

/**
 * Sends the worker's note about the terms; `onSent` runs before the invites reload, so the next
 * screen can say it went. Terms that had ended reload the invites, as confirming does.
 */
export function useDeclineInvite(userId: string, { onSent, onEnded }: AnswerCallbacks & { onSent?: () => void } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await getSupabase().rpc('decline_crew_invite', { p_id: id, p_reason: reason });
      if (error) throw error;
    },
    onSuccess: async () => {
      onSent?.();
      await queryClient.invalidateQueries({ queryKey: crewInvitesKey(userId) });
    },
    onError: async (error) => {
      if (!termsEnded(error)) return;
      onEnded?.(error);
      await queryClient.invalidateQueries({ queryKey: crewInvitesKey(userId) });
    },
  });
}
