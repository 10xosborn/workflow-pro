import { useTranslation } from 'react-i18next';

import { TextLink } from '@/components/Button';
import { OTPInput } from '@/components/OTPInput';
import { Text } from '@/components/Text';

import { SignInFrame } from './SignInFrame';

export const codeLength = 6;

export type CodeScreenProps = {
  /** Where the code went: a phone number as people write it, or an email address. */
  sentTo: string;
  channel: 'sms' | 'email';
  /** A line under where the code went, such as what to do if it never comes. */
  note?: string;
  code: string;
  onChangeCode: (code: string) => void;
  onConfirm: (code: string) => void;
  error?: string;
  confirming: boolean;
  /** Seconds before another code may be sent; 0 means now. */
  resendIn: number;
  resending: boolean;
  /** Set after a new code went out, so the person knows to look again. */
  resent?: boolean;
  offline?: boolean;
  onResend: () => void;
  onBack: () => void;
};

/** The six-digit code from the text or the email. The last digit confirms it; so does the slab. */
export function CodeScreen(props: CodeScreenProps) {
  const { sentTo, channel, note, code, onChangeCode, onConfirm, error, confirming, resendIn, resending, resent, offline = false, onResend, onBack } = props;
  const { t } = useTranslation();
  const complete = code.length === codeLength;
  return (
    <SignInFrame
      title={t('code.title')}
      back={{ label: channel === 'sms' ? t('code.changeNumber') : t('code.changeEmail'), onPress: onBack }}
      offline={offline}
      action={
        offline
          ? { label: t('state.needsSignal'), onPress: () => onConfirm(code), disabled: true }
          : { label: t('code.confirm'), onPress: () => onConfirm(code), disabled: !complete, loading: confirming }
      }
    >
      <Text variant="body">{channel === 'sms' ? t('code.sentSms', { phone: sentTo }) : t('code.sentEmail', { email: sentTo })}</Text>
      {note ? (
        <Text variant="body" color="ink-secondary">
          {note}
        </Text>
      ) : null}
      <OTPInput
        label={channel === 'sms' ? t('code.labelSms') : t('code.labelEmail')}
        value={code}
        onChangeText={onChangeCode}
        onComplete={offline ? undefined : onConfirm}
        error={error}
        length={codeLength}
        editable={!confirming}
        autoFocus
      />
      {resent ? <Text variant="body">{t('code.resent')}</Text> : null}
      {resendIn > 0 ? (
        <Text variant="body" color="ink-secondary">
          {t('code.resendIn', { count: resendIn })}
        </Text>
      ) : resending ? (
        <Text variant="body" color="ink-secondary">
          {t('code.resending')}
        </Text>
      ) : (
        <TextLink label={t('code.resend')} onPress={onResend} />
      )}
    </SignInFrame>
  );
}
