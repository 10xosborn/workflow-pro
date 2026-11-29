import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { TextLink } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import type { EmailProblem, PasswordProblem } from './credentials';
import { SignInFrame } from './SignInFrame';

export type EmailMode = 'sign-in' | 'sign-up';

// The line for each way a typed address or password can be wrong.
export const emailProblemKey = {
  empty: 'email.problem.empty',
  malformed: 'email.problem.malformed',
} as const satisfies Record<EmailProblem, string>;

export const passwordProblemKey = {
  empty: 'password.problem.empty',
  short: 'password.problem.short',
  needsLettersAndDigits: 'password.problem.needsLettersAndDigits',
} as const satisfies Record<PasswordProblem, string>;

export type EmailScreenProps = {
  mode: EmailMode;
  email: string;
  password: string;
  onChangeEmail: (text: string) => void;
  onChangePassword: (text: string) => void;
  emailError?: string;
  passwordError?: string;
  /** What went wrong with the whole attempt, such as no signal. */
  error?: string;
  working: boolean;
  offline?: boolean;
  onSubmit: () => void;
  onSwitchMode: () => void;
  onForgotPassword: () => void;
  onBack: () => void;
};

/** Email and a password, for the client abroad whose Ghana SIM may not get texts (P1 sign-in). */
export function EmailScreen(props: EmailScreenProps) {
  const { mode, email, password, onChangeEmail, onChangePassword, emailError, passwordError, error, working, offline = false } = props;
  const { t } = useTranslation();
  const signUp = mode === 'sign-up';
  return (
    <SignInFrame
      title={signUp ? t('email.titleSignUp') : t('email.titleSignIn')}
      back={{ label: t('nav.back'), onPress: props.onBack }}
      offline={offline}
      action={
        offline
          ? { label: t('state.needsSignal'), onPress: props.onSubmit, disabled: true }
          : { label: signUp ? t('email.signUp') : t('email.signIn'), onPress: props.onSubmit, loading: working }
      }
    >
      <Input
        label={t('email.label')}
        value={email}
        onChangeText={onChangeEmail}
        error={emailError}
        placeholder={t('email.placeholder')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType={signUp ? 'emailAddress' : 'username'}
        editable={!working}
        autoFocus
      />
      <View style={styles.password}>
        <Input
          label={t('email.passwordLabel')}
          value={password}
          onChangeText={onChangePassword}
          error={passwordError}
          secret
          autoCapitalize="none"
          autoComplete={signUp ? 'new-password' : 'current-password'}
          textContentType={signUp ? 'newPassword' : 'password'}
          returnKeyType="go"
          onSubmitEditing={props.onSubmit}
          editable={!working}
        />
        {signUp && passwordError === undefined ? (
          <Text variant="body" color="ink-secondary">
            {t('email.passwordRule')}
          </Text>
        ) : null}
      </View>
      {error ? <FormError message={error} /> : null}
      <View style={styles.links}>
        {signUp ? null : <TextLink label={t('email.forgot')} onPress={props.onForgotPassword} />}
        <TextLink label={signUp ? t('email.toSignIn') : t('email.toSignUp')} onPress={props.onSwitchMode} />
      </View>
    </SignInFrame>
  );
}

const styles = StyleSheet.create({
  password: { gap: spacing.sm },
  links: { gap: spacing.sm },
});
