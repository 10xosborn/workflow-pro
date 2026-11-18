import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { codeLength } from '@/features/account/CodeScreen';
import { emailProblem, passwordProblem } from '@/features/account/credentials';
import { passwordProblemKey } from '@/features/account/EmailScreen';
import { failureKey } from '@/features/account/failures';
import { ResetPasswordScreen } from '@/features/account/ResetPasswordScreen';
import { useSignInIntent } from '@/features/account/sign-in-intent';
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
// person in before the password is saved, so the sign-in screens are held open (routeGuards) until
// it is: a save that fails is shown here, and the next press saves again without a new code.
// Leaving the screen lets go, and the person goes on signed in, with their old password.
function ResetPassword({ email }: { email: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const setResetting = useSignInIntent((state) => state.setResettingPassword);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  // The code has signed the person in, and only the password is left to save.
  const [codeAccepted, setCodeAccepted] = useState(false);
  const entry = useCodeEntry({ resend: () => getSupabase().auth.resetPasswordForEmail(email) });

  useEffect(() => () => setResetting(false), [setResetting]);

  const save = async () => {
    if (saving) return;
    const bad = passwordProblem(password);
    setPasswordError(bad ? t(passwordProblemKey[bad]) : undefined);
    setError(undefined);
    if (bad || (!codeAccepted && entry.code.length !== codeLength)) return;
    setSaving(true);
    const auth = getSupabase().auth;
    if (!codeAccepted) {
      setResetting(true);
      const verified = await auth.verifyOtp({ email, token: entry.code, type: 'recovery' });
      if (verified.error) {
        setResetting(false);
        setSaving(false);
        entry.fail(verified.error);
        return;
      }
      setCodeAccepted(true);
    }
    const saved = await auth.updateUser({ password });
    setSaving(false);
    if (saved.error) {
      setError(t(failureKey(saved.error)));
      return;
    }
    // Saved: the sign-in screens let go, and the person goes on with the new password.
    setResetting(false);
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
      saving={saving}
      resendIn={entry.resendIn}
      resending={entry.resending}
      resent={entry.resent}
      offline={!online}
      onSave={() => void save()}
      onResend={() => void entry.resend()}
      onBack={() => goBack(router)}
    />
  );
}
