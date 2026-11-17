import { FunctionsFetchError } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { formatGhanaPhone, isRefusalCode } from '@workflow-pro/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { requestAccountDeletion, type DeleteOutcome } from '@/features/account/delete-account';
import { DeleteAccountScreen, type DeleteAccountView } from '@/features/account/DeleteAccountScreen';
import { failureKey } from '@/features/account/failures';
import { useAccount } from '@/features/account/queries';
import { useSignInIntent } from '@/features/account/sign-in-intent';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

export default function DeleteAccountRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <DeleteAccount userId={session.session.user.id} email={session.session.user.email ?? null} />;
}

function DeleteAccount({ userId, email }: { userId: string; email: string | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const queryClient = useQueryClient();
  const account = useAccount(userId);
  const markDeleted = useSignInIntent((state) => state.markDeleted);
  const [view, setView] = useState<DeleteAccountView>({ status: 'confirm', deleting: false });
  const phone = account.data?.profile.phone_e164 ?? null;

  const lineFor = (outcome: Exclude<DeleteOutcome, { kind: 'deleted' | 'reauthenticate' }>) => {
    if (outcome.kind === 'refused') return isRefusalCode(outcome.code) ? t(failureKey({ code: outcome.code })) : t('deleteAccount.failed');
    return outcome.error instanceof FunctionsFetchError ? t('failure.needsSignal') : t('deleteAccount.failed');
  };

  // Asks for the deletion; on success the Auth user is gone, so the app forgets the session and
  // the guard returns to the welcome screen, which says the account was deleted.
  const attempt = async (onFailure: (error: string) => void) => {
    const outcome = await requestAccountDeletion();
    if (outcome.kind === 'deleted') {
      markDeleted();
      queryClient.clear();
      await getSupabase().auth.signOut({ scope: 'local' });
      return;
    }
    if (outcome.kind === 'reauthenticate') {
      if (phone) {
        const { error } = await getSupabase().auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
        setView({ status: 'code', sentTo: formatGhanaPhone(phone), code: '', working: false, error: error ? t(failureKey(error)) : undefined });
      } else {
        setView({ status: 'password', password: '', working: false });
      }
      return;
    }
    onFailure(lineFor(outcome));
  };

  return (
    <DeleteAccountScreen
      view={view}
      offline={!online}
      onBack={() => goBack(router)}
      onDelete={() => {
        setView({ status: 'confirm', deleting: true });
        void attempt((error) => setView({ status: 'confirm', deleting: false, error }));
      }}
      onChangeCode={(code) => setView((now) => (now.status === 'code' ? { ...now, code, error: undefined } : now))}
      onConfirmCode={(code) => {
        if (view.status !== 'code' || phone === null) return;
        const sentTo = view.sentTo;
        setView({ status: 'code', sentTo, code, working: true });
        void (async () => {
          const { error } = await getSupabase().auth.verifyOtp({ phone, token: code, type: 'sms' });
          if (error) {
            setView({ status: 'code', sentTo, code: '', working: false, error: t(failureKey(error)) });
            return;
          }
          await attempt((failure) => setView({ status: 'code', sentTo, code: '', working: false, error: failure }));
        })();
      }}
      onChangePassword={(password) => setView((now) => (now.status === 'password' ? { ...now, password, error: undefined } : now))}
      onConfirmPassword={() => {
        if (view.status !== 'password' || email === null) return;
        const password = view.password;
        setView({ status: 'password', password, working: true });
        void (async () => {
          const { error } = await getSupabase().auth.signInWithPassword({ email, password });
          if (error) {
            setView({ status: 'password', password: '', working: false, error: t(failureKey(error)) });
            return;
          }
          await attempt((failure) => setView({ status: 'password', password: '', working: false, error: failure }));
        })();
      }}
    />
  );
}
