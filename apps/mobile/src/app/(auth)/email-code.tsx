import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { CodeScreen } from '@/features/account/CodeScreen';
import { emailProblem } from '@/features/account/credentials';
import { useCodeEntry } from '@/features/account/use-code-entry';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

export default function EmailCodeRoute() {
  const { email, from } = useLocalSearchParams<{ email?: string; from?: string }>();
  if (typeof email !== 'string' || emailProblem(email) !== null) return <Redirect href="/email" />;
  return <EmailCode email={email} afterSignUp={from === 'sign-up'} />;
}

// The code that confirms a new account's email (Auth's confirmation email carries a code, not a
// link: supabase/templates/confirmation.html).
function EmailCode({ email, afterSignUp }: { email: string; afterSignUp: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const entry = useCodeEntry({
    confirm: (token) => getSupabase().auth.verifyOtp({ email, token, type: 'email' }),
    resend: () => getSupabase().auth.resend({ type: 'signup', email }),
  });
  return (
    <CodeScreen
      sentTo={email}
      channel="email"
      // Auth answers a sign-up for an address that already has an account as if it were new, and
      // sends nothing, so nobody can test which addresses have accounts. Say what to do then.
      note={afterSignUp ? t('code.existingAccount') : undefined}
      code={entry.code}
      onChangeCode={entry.change}
      onConfirm={(value) => void entry.confirm(value)}
      error={entry.error}
      confirming={entry.confirming}
      resendIn={entry.resendIn}
      resending={entry.resending}
      resent={entry.resent}
      offline={!online}
      onResend={() => void entry.resend()}
      onBack={() => goBack(router)}
    />
  );
}
