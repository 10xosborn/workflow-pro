import { useState } from 'react';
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
import { canEdit, type OrgRole, type OrgType, type OrgVerification } from '@/features/employer/employer';
import { EmployerCardView, type EmployerCard } from '@/features/employer/EmployerCardView';
import { colors, spacing } from '@/theme/tokens';

import type { AppRole, DocumentKind } from './account';

/** The employer's organisation on the Account tab (combined slice 1): none yet, or its card. */
export type AccountEmployerView =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'none' }
  | { status: 'ready'; card: EmployerCard; type: OrgType; role: OrgRole; verification: OrgVerification };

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
  /** Which notices reach the person (combined slice 1). */
  onOpenNotices?: () => void;
  /** Check-ins, check-outs and photos still on this phone: waiting to send, and not accepted (section 12). */
  sending?: { waiting: number; notAccepted: number };
  onOpenSending?: () => void;
  onDeleteAccount?: () => void;
  /** The role's tabs, once it has more than one screen to move between (P2). */
  tabs?: TabItem[];
  /** An employer's organisation, with its setup and profile (combined slice 1). */
  employer?: AccountEmployerView;
  onRetryEmployer?: () => void;
  onSetUpEmployer?: () => void;
  onEditEmployer?: () => void;
  /** The owner's and admins' documents and verification. */
  onOpenEmployerDocuments?: () => void;
  onOpenTeam?: () => void;
  /** Invites to a team waiting for this person, in either role. */
  invitesWaiting?: number;
  onOpenInvites?: () => void;
};

/** The signed-in person's account (P1 sign-in): who they are signed in as, the role switch and sign-out. */
export function AccountScreen({
  view,
  offline = false,
  onRetry,
  onSwitchRole,
  onSignOut,
  onOpenDocument,
  onOpenConsents,
  onOpenNotices,
  sending,
  onOpenSending,
  onDeleteAccount,
  tabs,
  employer,
  onRetryEmployer,
  onSetUpEmployer,
  onEditEmployer,
  onOpenEmployerDocuments,
  onOpenTeam,
  invitesWaiting = 0,
  onOpenInvites,
}: AccountScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // Signing out with commands still to send warns first: they stay for this account (SR-60).
  const [warning, setWarning] = useState(false);
  const waiting = sending?.waiting ?? 0;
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
                  {view.signedInWith ? (
                    <Text variant="body" color="ink-secondary">
                      {t('account.signedInWith', { who: view.signedInWith })}
                    </Text>
                  ) : null}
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
                {onSignOut && warning && waiting > 0 ? (
                  <View style={styles.warning}>
                    <Text variant="body-strong">{t('account.signOutWaiting', { count: waiting })}</Text>
                    <Button label={t('account.signOutAnyway')} onPress={onSignOut} loading={view.signingOut} />
                    <TextLink label={t('account.staySignedIn')} onPress={() => setWarning(false)} />
                  </View>
                ) : onSignOut ? (
                  <Button label={t('account.signOut')} onPress={waiting > 0 ? () => setWarning(true) : onSignOut} loading={view.signingOut} />
                ) : null}
                {view.error ? <FormError message={view.error} /> : null}
              </View>
              {onOpenInvites && invitesWaiting > 0 ? (
                <Block>
                  <View style={styles.facts}>
                    <Text variant="body-strong">{t('account.invites', { count: invitesWaiting })}</Text>
                    <TextLink label={t('account.openInvites')} onPress={onOpenInvites} testID="account-invites" />
                  </View>
                </Block>
              ) : null}
              {employer ? <EmployerSection view={employer} onRetry={onRetryEmployer} onSetUp={onSetUpEmployer} onEdit={onEditEmployer} onDocuments={onOpenEmployerDocuments} onTeam={onOpenTeam} /> : null}
              {onOpenSending && sending && (sending.waiting > 0 || sending.notAccepted > 0) ? (
                <Section title={t('account.sending')}>
                  <View style={styles.links}>
                    {sending.notAccepted > 0 ? <FormError message={t('account.notAccepted', { count: sending.notAccepted })} /> : null}
                    {sending.waiting > 0 ? (
                      <Text variant="body" color="ink-secondary">
                        {t('account.waiting', { count: sending.waiting })}
                      </Text>
                    ) : null}
                    <TextLink label={t('account.openSending')} onPress={onOpenSending} />
                  </View>
                </Section>
              ) : null}
              {onOpenNotices ? (
                <Section title={t('account.notices')}>
                  <TextLink label={t('account.openNotices')} onPress={onOpenNotices} testID="account-notices" />
                </Section>
              ) : null}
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

/**
 * The employer's organisation (combined slice 1, step 5): set it up, or see its card as workers will,
 * where its verification stands, and (the owner or an admin) change the profile.
 */
function EmployerSection({
  view,
  onRetry,
  onSetUp,
  onEdit,
  onDocuments,
  onTeam,
}: {
  view: AccountEmployerView;
  onRetry?: () => void;
  onSetUp?: () => void;
  onEdit?: () => void;
  onDocuments?: () => void;
  onTeam?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Section title={t('account.employer.heading')}>
      {view.status === 'loading' ? (
        <RowSkeleton rows={2} accessibilityLabel={t('employer.loading')} />
      ) : view.status === 'error' ? (
        <EmptyState message={t('employer.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
      ) : view.status === 'none' ? (
        <Block>
          <View style={styles.facts}>
            <Text variant="body">{t('account.employer.none')}</Text>
            {onSetUp ? <Button label={t('account.employer.setUp')} onPress={onSetUp} testID="account-employer-set-up" /> : null}
          </View>
        </Block>
      ) : (
        <View style={styles.links}>
          <EmployerCardView card={view.card} testID="account-employer-card" />
          {view.verification !== 'approved' ? (
            <Text variant="body" color="ink-secondary" testID="account-employer-verification">
              {t(`account.employer.verification.${view.verification}`)}
            </Text>
          ) : null}
          {/* While nothing is verified, or one was refused, the documents are the next step, so they
              get a button rather than one link among three (/design-review, FINDING-002). */}
          {onDocuments && canEdit(view.role) && (view.verification === 'unverified' || view.verification === 'rejected') ? (
            <Button
              kind="secondary"
              label={t(view.verification === 'rejected' ? 'account.employer.documentsRejected' : 'account.employer.documentsAdd')}
              onPress={onDocuments}
              testID="account-employer-documents-next"
            />
          ) : null}
          {onEdit && canEdit(view.role) ? <TextLink label={t('account.employer.edit')} onPress={onEdit} testID="account-employer-edit" /> : null}
          {onDocuments && canEdit(view.role) && (view.verification === 'pending' || view.verification === 'approved') ? (
            <TextLink label={t('account.employer.documents')} onPress={onDocuments} testID="account-employer-documents" />
          ) : null}
          {/* A site supervisor reads only their own row (section 8), so the team isn't theirs to open. */}
          {onTeam && view.role !== 'site_supervisor' ? <TextLink label={t('account.employer.team')} onPress={onTeam} testID="account-employer-team" /> : null}
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl + spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xl },
  facts: { gap: spacing.xs },
  actions: { gap: spacing.md },
  links: { gap: spacing.sm },
  warning: { gap: spacing.md },
});
