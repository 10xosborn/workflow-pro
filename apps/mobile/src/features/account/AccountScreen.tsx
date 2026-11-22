import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab } from '@/components/Slab';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { AppRole, DocumentKind } from './account';

export type AccountView =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      role: AppRole;
      /** The phone number, as people write it, or the email the person signed in with. */
      signedInWith: string;
      switching: boolean;
      signingOut: boolean;
      error?: string;
    };

export type AccountScreenProps = {
  view: AccountView;
  offline?: boolean;
  onRetry?: () => void;
  onSwitchRole?: (role: AppRole) => void;
  onSignOut?: () => void;
  onOpenDocument?: (kind: DocumentKind) => void;
  /** Location and photo consent (SR-39). */
  onOpenConsents?: () => void;
  onDeleteAccount?: () => void;
  /** The role's tabs, once it has more than one screen to move between (P2). */
  tabs?: TabItem[];
};

/** The signed-in person's account (P1 sign-in): who they are signed in as, the role switch and sign-out. */
export function AccountScreen({ view, offline = false, onRetry, onSwitchRole, onSignOut, onOpenDocument, onOpenConsents, onDeleteAccount, tabs }: AccountScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle title={t('account.title')} />
        <View style={styles.body}>
          {offline ? <Banner message={t('account.offline')} /> : null}
          {view.status === 'loading' ? (
            <RowSkeleton rows={3} accessibilityLabel={t('account.loading')} />
          ) : view.status === 'error' ? (
            <EmptyState message={view.message} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
          ) : (
            <>
              <Block>
                <View style={styles.facts}>
                  <Text variant="body-strong">{view.role === 'worker' ? t('account.asWorker') : t('account.asEmployer')}</Text>
                  <Text variant="body" color="ink-secondary">
                    {t('account.signedInWith', { who: view.signedInWith })}
                  </Text>
                </View>
              </Block>
              <View style={styles.actions}>
                {onSwitchRole ? (
                  <Button
                    label={view.role === 'worker' ? t('account.switchToEmployer') : t('account.switchToWorker')}
                    onPress={() => onSwitchRole(view.role === 'worker' ? 'employer' : 'worker')}
                    loading={view.switching}
                    disabled={offline}
                  />
                ) : null}
                {onSignOut ? <Button label={t('account.signOut')} onPress={onSignOut} loading={view.signingOut} /> : null}
                {view.error ? <FormError message={view.error} /> : null}
              </View>
              {onOpenConsents ? (
                <Section title={t('account.consents')}>
                  <TextLink label={t('account.openConsents')} onPress={onOpenConsents} />
                </Section>
              ) : null}
              {onOpenDocument ? (
                <Section title={t('account.documents')}>
                  <View style={styles.links}>
                    <TextLink label={t('legal.terms.title')} onPress={() => onOpenDocument('terms')} />
                    <TextLink label={t('legal.privacy.title')} onPress={() => onOpenDocument('privacy')} />
                  </View>
                </Section>
              ) : null}
              {onDeleteAccount ? (
                <Section title={t('account.leaving')}>
                  <Button kind="destructive" size="small" label={t('account.delete')} onPress={onDeleteAccount} />
                </Section>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      {tabs ? <Slab tabs={tabs} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl + spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xl },
  facts: { gap: spacing.xs },
  actions: { gap: spacing.md },
  links: { gap: spacing.sm },
});
