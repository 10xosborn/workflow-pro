import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { codeLength } from './CodeScreen';
import { failureKey } from './failures';

// Auth sends at most one code a minute to an address or number.
export const resendSeconds = 60;

type Attempt = () => Promise<{ error: unknown }>;

/**
 * Typing a six-digit code that came by text or email: the code, its error, the wait before another
 * may be sent, and the two actions. `confirm` signs the person in, and the session guard moves on.
 */
export function useCodeEntry({ confirm, resend }: { confirm: (code: string) => ReturnType<Attempt>; resend: Attempt }) {
  const { t } = useTranslation();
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

  return {
    code,
    error,
    confirming,
    resendIn,
    resending,
    resent,
    change: (value: string) => {
      setCode(value);
      setError(undefined);
    },
    confirm: async (value: string) => {
      if (confirming || value.length !== codeLength) return;
      setConfirming(true);
      setError(undefined);
      const result = await confirm(value);
      if (result.error) {
        setConfirming(false);
        setCode('');
        setError(t(failureKey(result.error)));
      }
    },
    resend: async () => {
      if (resending) return;
      setResending(true);
      setResent(false);
      setError(undefined);
      const result = await resend();
      setResending(false);
      if (result.error) {
        setError(t(failureKey(result.error)));
        return;
      }
      setCode('');
      setResent(true);
      setResendIn(resendSeconds);
    },
  };
}
