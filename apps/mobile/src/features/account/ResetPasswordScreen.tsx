import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { TextLink } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { OTPInput } from '@/components/OTPInput';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import { codeLength } from './CodeScreen';
import { SignInFrame } from './SignInFrame';

export type ForgotPasswordScreenProps = {
  email: string;
  onChangeEmail: (text: string) => void;
  error?: string;
  sending: boolean;
  offline?: boolean;
  onSend: () => void;
  onBack: () => void;
};

/** The first step of a new password: the address the code goes to. */
export function ForgotPasswordScreen({ email, onChangeEmail, error, sending, offline = false, onSend, onBack }: ForgotPasswordScreenProps) {
  const { t } = useTranslation();
  return (
    <SignInFrame
      title={t('forgot.title')}
      back={{ label: t('nav.back'), onPress: onBack }}
      offline={offline}
      action={offline ? { label: t('state.needsSignal'), onPress: onSend, disabled: true } : { label: t('forgot.send'), onPress: onSend, loading: sending }}
    >
      <Text variant="body">{t('forgot.intro')}</Text>
      <Input
        label={t('email.label')}
        value={email}
        onChangeText={onChangeEmail}
        error={error}
        placeholder={t('email.placeholder')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
        returnKeyType="send"
        onSubmitEditing={onSend}
        editable={!sending}
        autoFocus
      />
    </SignInFrame>
  );
}

export type ResetPasswordScreenProps = {
  sentTo: string;
  code: string;
  onChangeCode: (code: string) => void;
  password: string;
  onChangePassword: (text: string) => void;
  codeError?: string;
  passwordError?: string;
  error?: string;
  saving: boolean;
  resendIn: number;
  resending: boolean;
  resent?: boolean;
  offline?: boolean;
  onSave: () => void;
  onResend: () => void;
  onBack: () => void;
};

/** The code from the email and the new password together, so one press sets it. */
export function ResetPasswordScreen(props: ResetPasswordScreenProps) {
  const { sentTo, code, password, codeError, passwordError, error, saving, resendIn, resending, resent, offline = false } = props;
  const { t } = useTranslation();
  const complete = code.length === codeLength && password !== '';
  return (
    <SignInFrame
      title={t('reset.title')}
      back={{ label: t('code.changeEmail'), onPress: props.onBack }}
      offline={offline}
      action={
        offline
          ? { label: t('state.needsSignal'), onPress: props.onSave, disabled: true }
          : { label: t('reset.save'), onPress: props.onSave, disabled: !complete, loading: saving }
      }
    >
      <Text variant="body">{t('reset.sent', { email: sentTo })}</Text>
      <OTPInput label={t('code.labelEmail')} value={code} onChangeText={props.onChangeCode} error={codeError} length={codeLength} editable={!saving} autoFocus />
      <View style={styles.password}>
        <Input
          label={t('reset.newPassword')}
          value={password}
          onChangeText={props.onChangePassword}
          error={passwordError}
          secret
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          editable={!saving}
        />
        {passwordError === undefined ? (
          <Text variant="body" color="ink-secondary">
            {t('email.passwordRule')}
          </Text>
        ) : null}
      </View>
      {error ? <FormError message={error} /> : null}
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
        <TextLink label={t('code.resend')} onPress={props.onResend} />
      )}
    </SignInFrame>
  );
}

const styles = StyleSheet.create({
  password: { gap: spacing.sm },
});
