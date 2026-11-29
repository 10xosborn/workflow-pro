import { parseGhanaPhone } from '@workflow-pro/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { PhoneScreen, phoneProblemKey } from '@/features/account/PhoneScreen';
import { useSignInIntent } from '@/features/account/sign-in-intent';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

export default function PhoneRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  // Workers sign in with their phone (SUPER_PROMPT 5.1); everyone else may use email instead.
  const pickedWorker = useSignInIntent((state) => state.role === 'worker');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (sending) return;
    const parsed = parseGhanaPhone(phone);
    if (!parsed.ok) {
      setError(t(phoneProblemKey[parsed.problem]));
      return;
    }
    setError(undefined);
    setSending(true);
    const { error: sendError } = await getSupabase().auth.signInWithOtp({ phone: parsed.e164 });
    setSending(false);
    if (sendError) {
      setError(t(failureKey(sendError)));
      return;
    }
    router.push({ pathname: '/code', params: { phone: parsed.e164 } });
  };

  return (
    <PhoneScreen
      phone={phone}
      onChangePhone={(text) => {
        setPhone(text);
        setError(undefined);
      }}
      error={error}
      sending={sending}
      offline={!online}
      onSend={() => void send()}
      onBack={() => goBack(router)}
      onUseEmail={pickedWorker ? undefined : () => router.push('/email')}
    />
  );
}
