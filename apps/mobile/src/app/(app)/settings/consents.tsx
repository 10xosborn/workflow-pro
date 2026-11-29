import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { CaptureConsent } from '@/features/account/consents';
import { ConsentsScreen, type ConsentsView } from '@/features/account/ConsentsScreen';
import { failureKey } from '@/features/account/failures';
import { useConsents, useGiveConsents, useWithdrawConsent } from '@/features/account/queries';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function ConsentsRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <ConsentSettings userId={session.session.user.id} />;
}

function ConsentSettings({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const consents = useConsents(userId);
  const give = useGiveConsents(userId);
  const withdraw = useWithdrawConsent(userId);

  let view: ConsentsView;
  if (consents.data === undefined) {
    view = consents.isPending ? { status: 'loading' } : { status: 'error' };
  } else {
    const giving = give.variables?.[0];
    const changing: CaptureConsent | undefined = give.isPending ? giving : withdraw.isPending ? withdraw.variables : undefined;
    const failed =
      give.isError && giving
        ? { consent: giving, message: t(failureKey(give.error)) }
        : withdraw.isError && withdraw.variables
          ? { consent: withdraw.variables, message: t(failureKey(withdraw.error)) }
          : undefined;
    view = { status: 'ready', consents: consents.data, changing, failed };
  }

  return (
    <ConsentsScreen
      view={view}
      offline={!online}
      onBack={() => goBack(router)}
      onRetry={() => void consents.refetch()}
      onTurnOn={(consent) => {
        withdraw.reset();
        give.mutate([consent]);
      }}
      onTurnOff={(consent) => {
        give.reset();
        withdraw.mutate(consent);
      }}
      onOpenPrivacy={() => router.push({ pathname: '/legal/[document]', params: { document: 'privacy' } })}
    />
  );
}
