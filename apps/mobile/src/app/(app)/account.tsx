import { formatGhanaPhone } from '@workflow-pro/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AccountScreen, type AccountEmployerView, type AccountView } from '@/features/account/AccountScreen';
import { failureKey } from '@/features/account/failures';
import { useAccount, useSignOut, useSwitchRole } from '@/features/account/queries';
import { useMyEmployer, useMyInvites } from '@/features/employer/queries';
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
  const isEmployer = account.data?.profile.active_role === 'employer';
  const employer = useMyEmployer(isEmployer ? userId : null);
  const invites = useMyInvites(userId);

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

  // The employer's organisation shows for the employer role only.
  let employerView: AccountEmployerView | undefined;
  if (isEmployer) {
    if (employer.isPending) employerView = { status: 'loading' };
    else if (employer.isError) employerView = { status: 'error' };
    else if (employer.data === null) employerView = { status: 'none' };
    else employerView = { status: 'ready', card: employer.data.card, type: employer.data.org.type, role: employer.data.role, verification: employer.data.org.verification };
  }

  return (
    <AccountScreen
      view={view}
      employer={employerView}
      onRetryEmployer={() => void employer.refetch()}
      onSetUpEmployer={() => router.push('/employer/setup')}
      onEditEmployer={() => router.push('/employer/profile')}
      onOpenEmployerDocuments={() => router.push('/employer/documents')}
      onOpenTeam={() => router.push('/employer/team')}
      invitesWaiting={invites.data?.length ?? 0}
      onOpenInvites={() => router.push('/invites')}
      offline={!online}
      onRetry={() => void account.refetch()}
      onSwitchRole={(role) => switchRole.mutate(role)}
      onSignOut={() => signOut.mutate()}
      onOpenDocument={(kind) => router.push({ pathname: '/legal/[document]', params: { document: kind } })}
      onOpenConsents={() => router.push('/settings/consents')}
      onOpenNotices={() => router.push('/settings/notices')}
      sending={{ waiting: outbox.waiting.length, notAccepted: outbox.notAccepted.length }}
      onOpenSending={() => router.push('/sending')}
      onDeleteAccount={() => router.push('/delete-account')}
      tabs={tabs}
    />
  );
}
