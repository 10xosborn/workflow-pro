import { formatGhanaPhone } from '@workflow-pro/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AccountScreen, type AccountView } from '@/features/account/AccountScreen';
import { failureKey } from '@/features/account/failures';
import { useAccount, useSignOut, useSwitchRole } from '@/features/account/queries';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { useSession } from '@/lib/session';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

export default function AccountRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <Account userId={session.session.user.id} />;
}

function Account({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const account = useAccount(userId);
  const switchRole = useSwitchRole(userId);
  const signOut = useSignOut();
  const tabs = useRoleTabs(account.data?.profile.active_role, 'account');
  const outbox = useOutbox();

  const profile = account.data?.profile;
  let view: AccountView;
  if (account.isPending) {
    view = { status: 'loading' };
  } else if (profile === undefined || profile.active_role === null) {
    view = { status: 'error', message: t('account.loadFailed') };
  } else {
    const failure = switchRole.isError ? switchRole.error : signOut.isError ? signOut.error : null;
    view = {
      status: 'ready',
      role: profile.active_role,
      signedInWith: profile.phone_e164 ? formatGhanaPhone(profile.phone_e164) : (profile.email ?? ''),
      switching: switchRole.isPending,
      signingOut: signOut.isPending,
      error: failure ? t(failureKey(failure)) : undefined,
    };
  }

  return (
    <AccountScreen
      view={view}
      offline={!online}
      onRetry={() => void account.refetch()}
      onSwitchRole={(role) => switchRole.mutate(role)}
      onSignOut={() => signOut.mutate()}
      onOpenDocument={(kind) => router.push({ pathname: '/legal/[document]', params: { document: kind } })}
      onOpenConsents={() => router.push('/settings/consents')}
      sending={{ waiting: outbox.waiting.length, notAccepted: outbox.notAccepted.length }}
      onOpenSending={() => router.push('/sending')}
      onDeleteAccount={() => router.push('/delete-account')}
      tabs={tabs}
    />
  );
}
