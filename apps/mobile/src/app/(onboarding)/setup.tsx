import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { setupStep, type AppRole } from '@/features/account/account';
import { failureKey } from '@/features/account/failures';
import { useAccount, useAgree, useSignOut, useSwitchRole } from '@/features/account/queries';
import { SetupScreen, type Agreement, type SetupView } from '@/features/account/SetupScreen';
import { useSignInIntent } from '@/features/account/sign-in-intent';
import { useMarkInteractive } from '@/lib/observe';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function SetupRoute() {
  const session = useSession();
  // The guard opens setup only with a session.
  if (session.status !== 'signed_in') return null;
  return <Setup userId={session.session.user.id} />;
}

function Setup({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const account = useAccount(userId);
  const switchRole = useSwitchRole(userId);
  const agree = useAgree(userId);
  const signOut = useSignOut();
  const intendedRole = useSignInIntent((state) => state.role);
  const forgetIntent = useSignInIntent((state) => state.forget);
  const [role, setRole] = useState<AppRole | null>(null);
  const [ticked, setTicked] = useState<Record<Agreement, boolean>>({ adult: false, terms: false, privacy: false });

  const step = account.data ? setupStep(account.data) : undefined;

  // A new account gets the role picked on the welcome screen, once. If that fails, the choice
  // shows with the reason, so the person can pick again.
  useEffect(() => {
    if (step === 'role' && intendedRole !== null && switchRole.isIdle) {
      switchRole.mutate(intendedRole, {
        onError: () => setRole(intendedRole),
        onSettled: forgetIntent,
      });
    }
  }, [step, intendedRole, switchRole, forgetIntent]);

  // With setup unfinished, the app opens here, ready once the account has loaded.
  useMarkInteractive(!account.isPending);

  const lineFor = (error: unknown) => t(failureKey(error));
  let view: SetupView;
  if (account.isPending) {
    view = { status: 'loading' };
  } else if (account.isError) {
    const key = failureKey(account.error);
    view = { status: 'error', message: t(key === 'failure.unknown' ? 'setup.loadFailed' : key) };
  } else if (step === 'blocked') {
    view = { status: 'blocked', reason: account.data.profile.status === 'suspended' ? 'suspended' : 'deleted' };
  } else if (step === 'role') {
    view =
      intendedRole !== null
        ? { status: 'applying' }
        : { status: 'role', role, saving: switchRole.isPending, error: switchRole.isError ? lineFor(switchRole.error) : undefined };
  } else {
    view = { status: 'agreements', ticked, saving: agree.isPending, error: agree.isError ? lineFor(agree.error) : undefined };
  }

  return (
    <SetupScreen
      view={view}
      offline={!online}
      onRetry={() => void account.refetch()}
      onChooseRole={(next) => {
        setRole(next);
        switchRole.reset();
      }}
      onSaveRole={() => {
        if (role !== null) switchRole.mutate(role);
      }}
      onTick={(agreement) => setTicked((now) => ({ ...now, [agreement]: !now[agreement] }))}
      onAgree={() => {
        if (account.data) agree.mutate(account.data);
      }}
      onOpenDocument={(kind) => router.push({ pathname: '/legal/[document]', params: { document: kind } })}
      onSignOut={() => signOut.mutate()}
    />
  );
}
