import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { codeLength } from '@/features/account/CodeScreen';
import { emailProblem, passwordProblem } from '@/features/account/credentials';
import { passwordProblemKey } from '@/features/account/EmailScreen';
import { failureKey } from '@/features/account/failures';
import { ResetPasswordScreen } from '@/features/account/ResetPasswordScreen';
import { useCodeEntry } from '@/features/account/use-code-entry';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

export default function ResetPasswordRoute() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  if (typeof email !== 'string' || emailProblem(email) !== null) return <Redirect href="/forgot-password" />;
  return <ResetPassword email={email} />;
}

// The code from the recovery email and the new password, set with one press. The code signs the
// person in, and the password is saved straight after, before the session guard moves on; the
// password is checked against the rule first, so that save doesn't fail on it.
function ResetPassword({ email }: { email: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  const [error, setError] = useState<string>();
  const entry = useCodeEntry({
    confirm: async (token) => {
      const auth = getSupabase().auth;
      const verified = await auth.verifyOtp({ email, token, type: 'recovery' });
      if (verified.error) return verified;
      const saved = await auth.updateUser({ password });
      if (saved.error) setError(t(failureKey(saved.error)));
      return { error: null };
    },
    resend: () => getSupabase().auth.resetPasswordForEmail(email),
  });

  const save = () => {
    const bad = passwordProblem(password);
    setPasswordError(bad ? t(passwordProblemKey[bad]) : undefined);
    setError(undefined);
    if (bad || entry.code.length !== codeLength) return;
    void entry.confirm(entry.code);
  };

  return (
    <ResetPasswordScreen
      sentTo={email}
      code={entry.code}
      onChangeCode={entry.change}
      password={password}
      onChangePassword={(text) => {
        setPassword(text);
        setPasswordError(undefined);
      }}
      codeError={entry.error}
      passwordError={passwordError}
      error={error}
      saving={entry.confirming}
      resendIn={entry.resendIn}
      resending={entry.resending}
      resent={entry.resent}
      offline={!online}
      onSave={save}
      onResend={() => void entry.resend()}
      onBack={() => goBack(router)}
    />
  );
}
