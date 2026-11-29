import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { emailProblem, normaliseEmail } from '@/features/account/credentials';
import { emailProblemKey } from '@/features/account/EmailScreen';
import { failureKey } from '@/features/account/failures';
import { ForgotPasswordScreen } from '@/features/account/ResetPasswordScreen';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

export default function ForgotPasswordRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (sending) return;
    const bad = emailProblem(email);
    if (bad) {
      setError(t(emailProblemKey[bad]));
      return;
    }
    const address = normaliseEmail(email);
    setError(undefined);
    setSending(true);
    // Auth answers the same whether or not the address has an account, so nobody can test which do.
    const { error: sendError } = await getSupabase().auth.resetPasswordForEmail(address);
    setSending(false);
    if (sendError) {
      setError(t(failureKey(sendError)));
      return;
    }
    router.push({ pathname: '/reset-password', params: { email: address } });
  };

  return (
    <ForgotPasswordScreen
      email={email}
      onChangeEmail={(text) => {
        setEmail(text);
        setError(undefined);
      }}
      error={error}
      sending={sending}
      offline={!online}
      onSend={() => void send()}
      onBack={() => goBack(router)}
    />
  );
}
