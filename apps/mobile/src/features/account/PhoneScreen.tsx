import type { GhanaPhoneProblem } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';

import { TextLink } from '@/components/Button';
import { Input } from '@/components/Input';
import { Text } from '@/components/Text';

import { SignInFrame } from './SignInFrame';

// The line for each way a typed number can be wrong.
export const phoneProblemKey = {
  empty: 'phone.problem.empty',
  not_digits: 'phone.problem.notDigits',
  not_ghana: 'phone.problem.notGhana',
  wrong_length: 'phone.problem.wrongLength',
  not_mobile: 'phone.problem.notMobile',
} as const satisfies Record<GhanaPhoneProblem, string>;

export type PhoneScreenProps = {
  phone: string;
  onChangePhone: (text: string) => void;
  /** What's wrong with the number, or with sending the code, as a sentence. */
  error?: string;
  sending: boolean;
  offline?: boolean;
  onSend: () => void;
  onBack: () => void;
  /** Employers may use email instead; workers sign in with their phone (SUPER_PROMPT 5.1). */
  onUseEmail?: () => void;
};

/** The phone number for the sign-in code. It takes "024 123 4567" as people write it. */
export function PhoneScreen({ phone, onChangePhone, error, sending, offline = false, onSend, onBack, onUseEmail }: PhoneScreenProps) {
  const { t } = useTranslation();
  return (
    <SignInFrame
      title={t('phone.title')}
      back={{ label: t('nav.back'), onPress: onBack }}
      offline={offline}
      action={offline ? { label: t('state.needsSignal'), onPress: onSend, disabled: true } : { label: t('phone.send'), onPress: onSend, loading: sending }}
    >
      <Text variant="body">{t('phone.intro')}</Text>
      <Input
        label={t('phone.label')}
        value={phone}
        onChangeText={onChangePhone}
        error={error}
        placeholder={t('phone.placeholder')}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="send"
        onSubmitEditing={onSend}
        editable={!sending}
        autoFocus
      />
      {onUseEmail ? <TextLink label={t('phone.useEmail')} onPress={onUseEmail} /> : null}
    </SignInFrame>
  );
}
