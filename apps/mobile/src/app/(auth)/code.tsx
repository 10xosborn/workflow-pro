import { formatGhanaPhone } from '@workflow-pro/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { CodeScreen } from '@/features/account/CodeScreen';
import { useCodeEntry } from '@/features/account/use-code-entry';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

export default function CodeRoute() {
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  if (typeof phone !== 'string' || !/^\+[1-9]\d{6,14}$/.test(phone)) return <Redirect href="/phone" />;
  return <PhoneCode phone={phone} />;
}

function PhoneCode({ phone }: { phone: string }) {
  const router = useRouter();
  const online = useOnline();
  const entry = useCodeEntry({
    confirm: (token) => getSupabase().auth.verifyOtp({ phone, token, type: 'sms' }),
    resend: () => getSupabase().auth.signInWithOtp({ phone }),
  });
  return (
    <CodeScreen
      sentTo={formatGhanaPhone(phone)}
      channel="sms"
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
