import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { failureKey } from '@/features/account/failures';
import { canApproveSite } from '@/features/employer/employer';
import { projectOverviewKey, useProjectOverview } from '@/features/projects/queries';
import { decisionCall, spotReviewsKey, useSignedPhoto, useSpotReviews, type SpotDecision } from '@/features/projects/spot-review';
import { SpotReviewScreen, type SpotReviewView } from '@/features/projects/SpotReviewScreen';
import { useMyProjectRole } from '@/features/projects/use-project-role';
import { supabaseOutboxClient } from '@/features/outbox/transport';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

/** A reference photo from the private bucket, kept by expo-image under the photo's id. */
function ReferencePhoto({ path, photoId }: { path: string | null; photoId: string }) {
  const link = useSignedPhoto(path);
  if (!link.data) return null;
  return <Image source={{ uri: link.data, cacheKey: photoId }} style={StyleSheet.absoluteFill} contentFit="cover" />;
}

// A photo spot as the client decides on it (section 5.10), from the project screen.
export default function SpotReviewRoute() {
  const { id, spotId } = useLocalSearchParams<{ id: string; spotId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const queryClient = useQueryClient();
  const role = useMyProjectRole(id);
  const reviews = useSpotReviews(id);
  const overview = useProjectOverview(id);
  // One command id per decision, so a resend after a lost answer replays.
  const command = useRef<{ key: string; id: string } | null>(null);
  const spot = reviews.data?.find((candidate) => candidate.spot_id === spotId);

  const decide = useMutation({
    mutationFn: async (decision: SpotDecision) => {
      if (spot === undefined) throw new Error('no spot to decide on');
      const key = JSON.stringify([decision, spot.status, spot.waiting?.reference_id ?? null]);
      if (command.current?.key !== key) command.current = { key, id: Crypto.randomUUID() };
      const { fn, args } = decisionCall(spot, decision, command.current.id);
      // The untyped client, since the spot commands take their enum states as text here.
      const { error } = await supabaseOutboxClient(getSupabase()).rpc(fn, args);
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: spotReviewsKey(id) }), queryClient.invalidateQueries({ queryKey: projectOverviewKey(id) })]);
      goBack(router);
    },
    // A lost race reads the spots again, so the screen shows this one as it is now (DS-18).
    onError: () => void reviews.refetch(),
  });

  const projectName = overview.data?.project.name ?? '';
  // Only the owner and admins check a photo spot (section 8): anyone else who opens it goes back to the project.
  if (role.isSuccess && !canApproveSite(role.data)) return <Redirect href={{ pathname: '/projects/[id]', params: { id } }} />;
  let view: SpotReviewView;
  if (reviews.data) {
    view = spot
      ? { status: 'ready', projectName, spot, working: decide.isPending ? (decide.variables?.kind ?? null) : null, error: decide.isError ? t(failureKey(decide.error)) : undefined }
      : { status: 'gone', projectName };
  } else view = reviews.isError ? { status: 'error', projectName } : { status: 'loading', projectName };

  return (
    <SpotReviewScreen
      view={view}
      offline={!online}
      renderPhoto={(path, photoId) => <ReferencePhoto path={path} photoId={photoId} />}
      onBack={() => goBack(router)}
      onDecide={(decision) => decide.mutate(decision)}
      onRetry={() => void reviews.refetch()}
    />
  );
}
