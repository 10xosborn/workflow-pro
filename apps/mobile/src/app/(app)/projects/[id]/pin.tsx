import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { canApproveSite } from '@/features/employer/employer';
import { PinReviewScreen, type PinReviewView } from '@/features/projects/PinReviewScreen';
import { pinReviewKey, projectOverviewKey, usePinReview, useProjectOverview } from '@/features/projects/queries';
import { useMyProjectRole } from '@/features/projects/use-project-role';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

type Decision = { kind: 'confirm' } | { kind: 'reject'; reason: string };

// Checking the site pin (section 5.10; DS-17), from the project screen.
export default function PinReviewRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const queryClient = useQueryClient();
  const role = useMyProjectRole(id);
  const review = usePinReview(id);
  const overview = useProjectOverview(id);
  // One command id per decision, so a resend after a lost answer replays.
  const command = useRef<{ key: string; id: string } | null>(null);

  const decide = useMutation({
    mutationFn: async (decision: Decision) => {
      const pin = review.data;
      if (pin === undefined) throw new Error('no pin to decide on');
      const key = `${decision.kind}:${pin.version}:${decision.kind === 'reject' ? decision.reason : ''}`;
      if (command.current?.key !== key) command.current = { key, id: Crypto.randomUUID() };
      const supabase = getSupabase();
      const { error } =
        decision.kind === 'confirm'
          ? await supabase.rpc('confirm_site_pin', { p_id: id, p_expected_version: pin.version, p_command_id: command.current.id })
          : await supabase.rpc('reject_site_pin', { p_id: id, p_expected_version: pin.version, p_command_id: command.current.id, p_reason: decision.reason });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: pinReviewKey(id) }), queryClient.invalidateQueries({ queryKey: projectOverviewKey(id) })]);
      goBack(router);
    },
    // A lost race reads the pin again, so the screen shows it as it is now (DS-18).
    onError: () => void review.refetch(),
  });

  // Only the owner and admins check the site pin (section 8): anyone else who opens it goes back to the project.
  if (role.isSuccess && !canApproveSite(role.data)) return <Redirect href={{ pathname: '/projects/[id]', params: { id } }} />;
  const projectName = overview.data?.project.name ?? '';
  let view: PinReviewView;
  if (review.data) {
    view = {
      status: 'ready',
      projectName,
      pin: review.data,
      working: decide.isPending ? (decide.variables?.kind ?? null) : null,
      error: decide.isError ? t(failureKey(decide.error)) : undefined,
    };
  } else view = review.isError ? { status: 'error', projectName } : { status: 'loading', projectName };

  return (
    <PinReviewScreen
      view={view}
      offline={!online}
      onBack={() => goBack(router)}
      onConfirm={() => decide.mutate({ kind: 'confirm' })}
      onReject={(reason) => decide.mutate({ kind: 'reject', reason })}
      onRetry={() => void review.refetch()}
    />
  );
}
