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
import type { CompanyHandover } from './company-handovers';

/** Who takes over each company the person owns, while it's read, when it couldn't be, and once it is. */
export type CompaniesView = { status: 'loading' } | { status: 'failed'; onRetry: () => void } | { status: 'ready'; companies: CompanyHandover[] };

export type DeleteAccountView =
  | { status: 'confirm'; deleting: boolean; error?: string }
  /** The sign-in is too old to delete with: a code went to the person's phone. */
  | {
      status: 'code';
      sentTo: string;
      code: string;
      working: boolean;
      error?: string;
      /** Seconds before another code may be sent; 0 means now. */
      resendIn: number;
      resending: boolean;
      /** Set after a new code went out, so the person knows to look again. */
      resent?: boolean;
    }
  /** The same for an email account: the password again. */
  | { status: 'password'; password: string; working: boolean; error?: string };

export type DeleteAccountScreenProps = {
  view: DeleteAccountView;
  /** Left out for someone who can't own a company, and while offline, when the banner says enough. */
  companies?: CompaniesView;
  offline?: boolean;
  onDelete?: () => void;
  onChangeCode?: (code: string) => void;
  onConfirmCode?: (code: string) => void;
  onResendCode?: () => void;
  onChangePassword?: (password: string) => void;
  onConfirmPassword?: () => void;
  onBack: () => void;
};

/**
 * Deleting the account in the app (SUPER_PROMPT 5.1; a store requirement). It says what goes and
 * what stays before anything happens, including who takes over each company the person owns, and
 * asks the person to show it's them when their sign-in is more than 10 minutes old. The delete is
 * red, never the orange action (DESIGN.md).
 */
export function DeleteAccountScreen({ view, companies, offline = false, ...on }: DeleteAccountScreenProps) {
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

          {companies ? <Companies view={companies} /> : null}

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
              {view.resent ? <Text variant="body">{t('code.resent')}</Text> : null}
              {view.resendIn > 0 ? (
                <Text variant="body" color="ink-secondary">
                  {t('code.resendIn', { count: view.resendIn })}
                </Text>
              ) : view.resending ? (
                <Text variant="body" color="ink-secondary">
                  {t('code.resending')}
                </Text>
              ) : (
                <TextLink label={t('code.resend')} onPress={() => on.onResendCode?.()} />
              )}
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
            <Button
              kind="destructive"
              label={view.status === 'confirm' ? t('deleteAccount.delete') : t('deleteAccount.confirm')}
              onPress={() => {
                if (view.status === 'code') on.onConfirmCode?.(view.code);
                else if (view.status === 'password') on.onConfirmPassword?.();
                else on.onDelete?.();
              }}
              loading={working}
              disabled={
                offline || (view.status === 'password' && view.password === '') || (view.status === 'code' && view.code.length !== codeLength)
              }
            />
            <TextLink label={t('deleteAccount.keep')} onPress={on.onBack} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

// Each company the person owns, with who runs it once they've gone; nothing for someone who owns none.
function Companies({ view }: { view: CompaniesView }) {
  const { t } = useTranslation();
  if (view.status === 'loading') {
    return (
      <Text variant="body" color="ink-secondary">
        {t('deleteAccount.companies.loading')}
      </Text>
    );
  }
  if (view.status === 'failed') {
    return (
      <View style={styles.facts}>
        <Text variant="body">{t('deleteAccount.companies.failed')}</Text>
        <TextLink label={t('state.retry')} onPress={view.onRetry} />
      </View>
    );
  }
  if (view.companies.length === 0) return null;
  return (
    <Block>
      <View style={styles.facts}>
        <Text variant="label">{t('deleteAccount.companies.heading')}</Text>
        {view.companies.map((company) => (
          <Text key={company.orgId} variant="body">
            {company.successor === null
              ? t(company.hasTeam ? 'deleteAccount.companies.noAdmin' : 'deleteAccount.companies.alone', { company: company.orgName })
              : company.successor.name === null
                ? t('deleteAccount.companies.successorUnnamed', { company: company.orgName })
                : t('deleteAccount.companies.successor', { name: company.successor.name, company: company.orgName })}
          </Text>
        ))}
      </View>
    </Block>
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
