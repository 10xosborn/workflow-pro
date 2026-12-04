import { FunctionsFetchError } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { formatGhanaPhone, isRefusalCode } from '@workflow-pro/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCompanyHandovers } from '@/features/account/company-handovers';
import { requestAccountDeletion, type DeleteOutcome } from '@/features/account/delete-account';
import { DeleteAccountScreen, type CompaniesView, type DeleteAccountView } from '@/features/account/DeleteAccountScreen';
import { failureKey } from '@/features/account/failures';
import { useAccount } from '@/features/account/queries';
import { useSignInIntent } from '@/features/account/sign-in-intent';
import { useCodeEntry } from '@/features/account/use-code-entry';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { goBack } from '@/lib/back';
import { clearReadCache } from '@/lib/read-cache';
import { useSession } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

export default function DeleteAccountRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <DeleteAccount userId={session.session.user.id} email={session.session.user.email ?? null} />;
}

// What asking for the deletion came to: done (the app has let go of the session, and the guard
// returns to the welcome screen, which says the account was deleted), a fresh sign-in needed first,
// or the line for what went wrong.
type Attempt = { kind: 'done' } | { kind: 'reauthenticate' } | { kind: 'failed'; line: string };

function DeleteAccount({ userId, email }: { userId: string; email: string | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const queryClient = useQueryClient();
  const account = useAccount(userId);
  const markDeleted = useSignInIntent((state) => state.markDeleted);
  const outbox = useOutbox();
  const [view, setView] = useState<Exclude<DeleteAccountView, { status: 'code' }>>({ status: 'confirm', deleting: false });
  // The number a fresh code went to, once the sign-in turned out too old to delete with.
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const phone = account.data?.profile.phone_e164 ?? null;
  // Who takes over each company the person owns. Offline, with nothing read yet, the banner says
  // enough: the read waits for signal, as the deletion does.
  const employer = account.data?.profile.is_employer === true;
  const handovers = useCompanyHandovers(userId, employer);
  const companies: CompaniesView | undefined = !employer
    ? undefined
    : handovers.data !== undefined
      ? { status: 'ready', companies: handovers.data }
      : handovers.isError
        ? { status: 'failed', onRetry: () => void handovers.refetch() }
        : online
          ? { status: 'loading' }
          : undefined;

  const lineFor = (outcome: Exclude<DeleteOutcome, { kind: 'deleted' | 'reauthenticate' }>) => {
    if (outcome.kind === 'refused') return isRefusalCode(outcome.code) ? t(failureKey({ code: outcome.code })) : t('deleteAccount.failed');
    return outcome.error instanceof FunctionsFetchError ? t('failure.needsSignal') : t('deleteAccount.failed');
  };

  const attempt = async (): Promise<Attempt> => {
    const outcome = await requestAccountDeletion();
    if (outcome.kind === 'deleted') {
      markDeleted();
      queryClient.clear();
      await clearReadCache();
      // The account's captures still on the phone, with their locations and photo files, go too. The
      // account is gone either way, so a phone store that fails here doesn't keep it signed in.
      await outbox.forget().catch(() => {});
      await getSupabase().auth.signOut({ scope: 'local' });
      return { kind: 'done' };
    }
    if (outcome.kind === 'reauthenticate') return { kind: 'reauthenticate' };
    return { kind: 'failed', line: lineFor(outcome) };
  };

  if (codeSentTo !== null) {
    return <DeleteWithCode phone={codeSentTo} companies={companies} offline={!online} attempt={attempt} onBack={() => goBack(router)} />;
  }

  return (
    <DeleteAccountScreen
      view={view}
      companies={companies}
      offline={!online}
      onBack={() => goBack(router)}
      onDelete={() => {
        setView({ status: 'confirm', deleting: true });
        void (async () => {
          const result = await attempt();
          if (result.kind === 'failed') {
            setView({ status: 'confirm', deleting: false, error: result.line });
          } else if (result.kind === 'reauthenticate') {
            if (phone === null) {
              setView({ status: 'password', password: '', working: false });
              return;
            }
            // The code step opens once a code has gone out; if none could go, the reason shows here.
            const { error } = await getSupabase().auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
            if (error) setView({ status: 'confirm', deleting: false, error: t(failureKey(error)) });
            else setCodeSentTo(phone);
          }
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
          const result = await attempt();
          if (result.kind !== 'done') {
            setView({ status: 'password', password: '', working: false, error: result.kind === 'failed' ? result.line : t('deleteAccount.failed') });
          }
        })();
      }}
    />
  );
}

// The fresh code from a text that shows it's the person, with the code screen's countdown and
// resend. The last digit or the button confirms it, and then the deletion goes ahead.
function DeleteWithCode({
  phone,
  companies,
  offline,
  attempt,
  onBack,
}: {
  phone: string;
  companies: CompaniesView | undefined;
  offline: boolean;
  attempt: () => Promise<Attempt>;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const entry = useCodeEntry({
    confirm: async (token) => {
      const { error } = await getSupabase().auth.verifyOtp({ phone, token, type: 'sms' });
      if (error) return { error };
      const result = await attempt();
      if (result.kind === 'done') return { error: null };
      return { error: null, line: result.kind === 'failed' ? result.line : t('deleteAccount.failed') };
    },
    resend: () => getSupabase().auth.signInWithOtp({ phone, options: { shouldCreateUser: false } }),
  });
  return (
    <DeleteAccountScreen
      view={{
        status: 'code',
        sentTo: formatGhanaPhone(phone),
        code: entry.code,
        working: entry.confirming,
        error: entry.error,
        resendIn: entry.resendIn,
        resending: entry.resending,
        resent: entry.resent,
      }}
      companies={companies}
      offline={offline}
      onChangeCode={entry.change}
      onConfirmCode={(code) => void entry.confirm(code)}
      onResendCode={() => void entry.resend()}
      onBack={onBack}
    />
  );
}
