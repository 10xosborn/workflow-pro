import { formatGhanaPhone } from '@workflow-pro/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CodeScreen, codeLength } from '@/features/account/CodeScreen';
import { failureKey } from '@/features/account/failures';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

// Auth sends at most one code a minute to a number (its own limit, and send-sms's cap).
const resendSeconds = 60;

export default function CodeRoute() {
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  if (typeof phone !== 'string' || !/^\+[1-9]\d{6,14}$/.test(phone)) return <Redirect href="/phone" />;
  return <PhoneCode phone={phone} />;
}

function PhoneCode({ phone }: { phone: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [resendIn, setResendIn] = useState(resendSeconds);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (resendIn <= 0) return;
    const tick = setTimeout(() => setResendIn((seconds) => seconds - 1), 1000);
    return () => clearTimeout(tick);
  }, [resendIn]);

  const confirm = async (value: string) => {
    if (confirming || value.length !== codeLength) return;
    setConfirming(true);
    setError(undefined);
    const { error: verifyError } = await getSupabase().auth.verifyOtp({ phone, token: value, type: 'sms' });
    if (verifyError) {
      setConfirming(false);
      setCode('');
      setError(t(failureKey(verifyError)));
    }
    // Signed in: the session guard moves on to setup or the app.
  };

  const resend = async () => {
    if (resending) return;
    setResending(true);
    setResent(false);
    setError(undefined);
    const { error: sendError } = await getSupabase().auth.signInWithOtp({ phone });
    setResending(false);
    if (sendError) {
      setError(t(failureKey(sendError)));
      return;
    }
    setCode('');
    setResent(true);
    setResendIn(resendSeconds);
  };

  return (
    <CodeScreen
      sentTo={formatGhanaPhone(phone)}
      channel="sms"
      code={code}
      onChangeCode={(value) => {
        setCode(value);
        setError(undefined);
      }}
      onConfirm={(value) => void confirm(value)}
      error={error}
      confirming={confirming}
      resendIn={resendIn}
      resending={resending}
      resent={resent}
      offline={!online}
      onResend={() => void resend()}
      onBack={() => goBack(router)}
    />
  );
}
