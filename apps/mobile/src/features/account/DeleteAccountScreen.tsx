import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { OTPInput } from '@/components/OTPInput';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { codeLength } from './CodeScreen';

export type DeleteAccountView =
  | { status: 'confirm'; deleting: boolean; error?: string }
  /** The sign-in is too old to delete with: a code went to the person's phone. */
  | { status: 'code'; sentTo: string; code: string; working: boolean; error?: string }
  /** The same for an email account: the password again. */
  | { status: 'password'; password: string; working: boolean; error?: string };

export type DeleteAccountScreenProps = {
  view: DeleteAccountView;
  offline?: boolean;
  onDelete?: () => void;
  onChangeCode?: (code: string) => void;
  onConfirmCode?: (code: string) => void;
  onChangePassword?: (password: string) => void;
  onConfirmPassword?: () => void;
  onBack: () => void;
};

/**
 * Deleting the account in the app (SUPER_PROMPT 5.1; a store requirement). It says what goes and
 * what stays before anything happens, and asks the person to show it's them when their sign-in is
 * more than 10 minutes old. The delete is red, never the orange action (DESIGN.md).
 */
export function DeleteAccountScreen({ view, offline = false, ...on }: DeleteAccountScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const working = view.status === 'confirm' ? view.deleting : view.working;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle title={t('deleteAccount.title')} back={{ label: t('nav.back'), onPress: on.onBack }} />
        <View style={styles.body}>
          {offline ? <Banner message={t('deleteAccount.offline')} /> : null}
          <Block>
            <View style={styles.facts}>
              <Text variant="body">{t('deleteAccount.removed')}</Text>
              <Text variant="body">{t('deleteAccount.kept')}</Text>
            </View>
          </Block>

          {view.status === 'code' ? (
            <View style={styles.check}>
              <Text variant="body">{t('deleteAccount.checkCode', { phone: view.sentTo })}</Text>
              <OTPInput
                label={t('code.labelSms')}
                value={view.code}
                onChangeText={(code) => on.onChangeCode?.(code)}
                onComplete={offline ? undefined : on.onConfirmCode}
                length={codeLength}
                editable={!working}
                autoFocus
              />
            </View>
          ) : null}

          {view.status === 'password' ? (
            <View style={styles.check}>
              <Text variant="body">{t('deleteAccount.checkPassword')}</Text>
              <Input
                label={t('email.passwordLabel')}
                value={view.password}
                onChangeText={(password) => on.onChangePassword?.(password)}
                secret
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
                editable={!working}
                autoFocus
              />
            </View>
          ) : null}

          {view.error ? <FormError message={view.error} /> : null}

          <View style={styles.actions}>
            {view.status === 'code' ? null : (
              <Button
                kind="destructive"
                label={view.status === 'password' ? t('deleteAccount.confirmPassword') : t('deleteAccount.delete')}
                onPress={() => (view.status === 'password' ? on.onConfirmPassword?.() : on.onDelete?.())}
                loading={working}
                disabled={offline || (view.status === 'password' && view.password === '')}
              />
            )}
            <TextLink label={t('deleteAccount.keep')} onPress={on.onBack} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl + spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xl },
  facts: { gap: spacing.md },
  check: { gap: spacing.md },
  actions: { gap: spacing.md },
});
