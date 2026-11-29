import { isAuthError } from '@supabase/supabase-js';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { emailProblem, normaliseEmail, passwordProblem } from '@/features/account/credentials';
import { EmailScreen, emailProblemKey, passwordProblemKey, type EmailMode } from '@/features/account/EmailScreen';
import { failureKey } from '@/features/account/failures';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

export default function EmailRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const { mode: asked } = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<EmailMode>(asked === 'sign-up' ? 'sign-up' : 'sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const [error, setError] = useState<string>();
  const [working, setWorking] = useState(false);

  const submit = async () => {
    if (working) return;
    const badEmail = emailProblem(email);
    // A new password must meet the rule; signing in only needs one typed.
    const badPassword = mode === 'sign-up' ? passwordProblem(password) : password === '' ? 'empty' : null;
    setEmailError(badEmail ? t(emailProblemKey[badEmail]) : undefined);
    setPasswordError(badPassword ? t(passwordProblemKey[badPassword]) : undefined);
    setError(undefined);
    if (badEmail || badPassword) return;

    const address = normaliseEmail(email);
    const auth = getSupabase().auth;
    setWorking(true);
    if (mode === 'sign-up') {
      const { error: signUpError } = await auth.signUp({ email: address, password });
      setWorking(false);
      if (signUpError) {
        if (isAuthError(signUpError) && signUpError.code === 'weak_password') setPasswordError(t('failure.weakPassword'));
        else setError(t(failureKey(signUpError)));
        return;
      }
      router.push({ pathname: '/email-code', params: { email: address, from: 'sign-up' } });
      return;
    }

    const { error: signInError } = await auth.signInWithPassword({ email: address, password });
    if (signInError && isAuthError(signInError) && signInError.code === 'email_not_confirmed') {
      // A new account that never entered its code: send a fresh one and ask for it.
      await auth.resend({ type: 'signup', email: address });
      setWorking(false);
      router.push({ pathname: '/email-code', params: { email: address } });
      return;
    }
    setWorking(false);
    if (signInError) setError(t(failureKey(signInError)));
    // Signed in: the session guard moves on to setup or the app.
  };

  return (
    <EmailScreen
      mode={mode}
      email={email}
      password={password}
      onChangeEmail={(text) => {
        setEmail(text);
        setEmailError(undefined);
        setError(undefined);
      }}
      onChangePassword={(text) => {
        setPassword(text);
        setPasswordError(undefined);
        setError(undefined);
      }}
      emailError={emailError}
      passwordError={passwordError}
      error={error}
      working={working}
      offline={!online}
      onSubmit={() => void submit()}
      onSwitchMode={() => {
        setMode((now) => (now === 'sign-in' ? 'sign-up' : 'sign-in'));
        setPasswordError(undefined);
        setError(undefined);
      }}
      onForgotPassword={() => router.push('/forgot-password')}
      onBack={() => goBack(router)}
    />
  );
}
