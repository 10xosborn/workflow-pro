import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { InvitesScreen, type InvitesView } from '@/features/employer/InvitesScreen';
import { useAcceptInvite, useDeclineInvite, useMyInvites } from '@/features/employer/queries';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function InvitesRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <Invites userId={session.session.user.id} />;
}

function Invites({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const invites = useMyInvites(userId);
  const accept = useAcceptInvite(userId);
  const decline = useDeclineInvite(userId);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  const answer = async (id: string, work: (id: string) => Promise<void>, after?: () => void) => {
    setBusy(id);
    setError(undefined);
    try {
      await work(id);
      after?.();
    } catch (failure) {
      setError(t(failureKey(failure)));
    } finally {
      setBusy(null);
    }
  };

  let view: InvitesView;
  if (invites.isPending) view = { status: 'loading' };
  else if (invites.isError) view = { status: 'error' };
  else view = { status: 'ready', invites: invites.data, busy, error };

  return (
    <InvitesScreen
      view={view}
      offline={!online}
      onRetry={() => void invites.refetch()}
      // Joining puts the person on the team's employer side, which Account shows.
      onAccept={(id) => void answer(id, (inviteId) => accept.mutateAsync(inviteId), () => router.replace('/account'))}
      onDecline={(id) => void answer(id, (inviteId) => decline.mutateAsync(inviteId))}
      onDone={() => goBack(router)}
    />
  );
}
