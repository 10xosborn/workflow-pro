// The photo spots as the client decides on them, from spot_reviews() (PLAN.md section 5.10; P3
// build sheet, step 7): a proposed spot with its reference photo, a live spot's new reference
// waiting to re-base it, and the live spots to retire.
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

const photo = z.object({ photo_id: z.string(), path: z.string().nullable() });

export const spotReviewSchema = z.object({
  spot_id: z.string(),
  name: z.string(),
  status: z.enum(['proposed', 'live']),
  current: photo.extend({ valid_from: z.string().nullable() }).nullable(),
  waiting: photo.extend({ reference_id: z.string(), device_at: z.string(), taken_by: z.string().nullable() }).nullable(),
});

export type SpotReview = z.infer<typeof spotReviewSchema>;

export async function fetchSpotReviews(supabase: AppSupabaseClient, projectId: string): Promise<SpotReview[]> {
  const { data, error } = await supabase.rpc('spot_reviews', { p_project_id: projectId });
  if (error) throw error;
  return z.array(spotReviewSchema).parse(data);
}

export const spotReviewsKey = (projectId: string) => ['spot-reviews', projectId] as const;

export function useSpotReviews(projectId: string) {
  return useQuery({ queryKey: spotReviewsKey(projectId), queryFn: () => fetchSpotReviews(getSupabase(), projectId), retry: 1 });
}

/** What the client decides about a spot, by the state the screen shows (section 5.10). */
export type SpotDecision =
  | { kind: 'approve-spot' }
  | { kind: 'reject-spot'; reason: string }
  | { kind: 'approve-reference' }
  | { kind: 'reject-reference'; reason: string }
  | { kind: 'retire'; reason: string };

/** The command and its arguments for a decision, with the state the screen showed and the command's own id. */
export function decisionCall(spot: SpotReview, decision: SpotDecision, commandId: string): { fn: string; args: Record<string, unknown> } {
  switch (decision.kind) {
    case 'approve-spot':
      return { fn: 'approve_photo_spot', args: { p_id: spot.spot_id, p_expected_status: 'proposed', p_command_id: commandId } };
    case 'reject-spot':
      return { fn: 'reject_photo_spot', args: { p_id: spot.spot_id, p_expected_status: 'proposed', p_command_id: commandId, p_reason: decision.reason } };
    case 'approve-reference':
      return { fn: 'approve_spot_reference', args: { p_id: spot.waiting?.reference_id, p_expected_status: 'proposed', p_command_id: commandId } };
    case 'reject-reference':
      return { fn: 'reject_spot_reference', args: { p_id: spot.waiting?.reference_id, p_expected_status: 'proposed', p_command_id: commandId, p_reason: decision.reason } };
    case 'retire':
      return { fn: 'retire_photo_spot', args: { p_id: spot.spot_id, p_expected_status: 'live', p_command_id: commandId, p_reason: decision.reason } };
  }
}

/**
 * A photo from the private site-photos bucket, by a link that lasts 10 minutes; null until it's
 * fetched, or when it can't be. expo-image keeps it by the photo's id (ENG-15).
 */
export function useSignedPhoto(path: string | null | undefined) {
  return useQuery({
    queryKey: ['signed-photo', path ?? ''],
    enabled: typeof path === 'string' && path !== '',
    staleTime: 9 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await getSupabase().storage.from('site-photos').createSignedUrl(path as string, 600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}
