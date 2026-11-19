import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { CheckRow } from '@/components/CheckRow';
import { ChoiceBlock } from '@/components/ChoiceBlock';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { PlumbBob } from '@/components/PlumbBob';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import type { AppRole, DocumentKind } from './account';
import { SignInFrame } from './SignInFrame';

export type Agreement = 'adult' | 'terms' | 'privacy';

export type SetupView =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  /** Giving a new account the role picked on the welcome screen. */
  | { status: 'applying' }
  | { status: 'blocked'; reason: 'suspended' | 'deleted' }
  | { status: 'role'; role: AppRole | null; saving: boolean; error?: string }
  | { status: 'agreements'; ticked: Record<Agreement, boolean>; saving: boolean; error?: string };

export type SetupScreenProps = {
  view: SetupView;
  offline?: boolean;
  onRetry?: () => void;
  onChooseRole?: (role: AppRole) => void;
  onSaveRole?: () => void;
  onTick?: (agreement: Agreement) => void;
  onAgree?: () => void;
  onOpenDocument?: (kind: DocumentKind) => void;
  onSignOut?: () => void;
};

/**
 * What a signed-in person does once, before the app opens (P1 sign-in): pick a role if the welcome
 * screen's pick didn't carry over, then confirm they're 18 or older and agree to the documents.
 */
export function SetupScreen({ view, offline = false, onRetry, onChooseRole, onSaveRole, onTick, onAgree, onOpenDocument, onSignOut }: SetupScreenProps) {
  const { t } = useTranslation();
  const needsSignal = { label: t('state.needsSignal'), onPress: () => {}, disabled: true };

  if (view.status === 'loading' || view.status === 'applying') {
    const words = view.status === 'loading' ? t('setup.loading') : t('setup.applying');
    return (
      <SignInFrame title={t('app.name')} offline={offline}>
        <View style={styles.waiting}>
          <PlumbBob size={88} />
          <Text variant="body">{words}</Text>
        </View>
      </SignInFrame>
    );
  }

  if (view.status === 'error') {
    return (
      <SignInFrame title={t('app.name')} offline={offline}>
        <EmptyState message={view.message} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
        {onSignOut ? <Button size="small" label={t('setup.signOut')} onPress={onSignOut} /> : null}
      </SignInFrame>
    );
  }

  if (view.status === 'blocked') {
    return (
      <SignInFrame title={t('app.name')} offline={offline}>
        <EmptyState
          message={view.reason === 'suspended' ? t('setup.suspended') : t('setup.deleted')}
          action={onSignOut ? { label: t('setup.signOut'), onPress: onSignOut } : undefined}
        />
      </SignInFrame>
    );
  }

  if (view.status === 'role') {
    return (
      <SignInFrame
        title={t('setup.roleTitle')}
        offline={offline}
        action={
          offline
            ? needsSignal
            : { label: t('setup.saveRole'), onPress: () => onSaveRole?.(), disabled: view.role === null, loading: view.saving }
        }
      >
        <View role="radiogroup" style={styles.options}>
          <ChoiceBlock
            icon="hard-hat"
            title={t('welcome.worker.title')}
            detail={t('welcome.worker.detail')}
            selected={view.role === 'worker'}
            onPress={() => onChooseRole?.('worker')}
          />
          <ChoiceBlock
            icon="briefcase"
            title={t('welcome.employer.title')}
            detail={t('welcome.employer.detail')}
            selected={view.role === 'employer'}
            onPress={() => onChooseRole?.('employer')}
          />
        </View>
        {view.error ? <FormError message={view.error} /> : null}
        {onSignOut ? <Button size="small" label={t('setup.signOut')} onPress={onSignOut} /> : null}
      </SignInFrame>
    );
  }

  const { ticked } = view;
  const allTicked = ticked.adult && ticked.terms && ticked.privacy;
  return (
    <SignInFrame
      title={t('setup.agreeTitle')}
      offline={offline}
      action={offline ? needsSignal : { label: t('setup.agree'), onPress: () => onAgree?.(), disabled: !allTicked, loading: view.saving }}
    >
      <View style={styles.rows}>
        <View style={styles.agreement}>
          <CheckRow label={t('setup.adult')} checked={ticked.adult} onPress={() => onTick?.('adult')} />
          <Text variant="body" color="ink-secondary" style={styles.why}>
            {t('setup.adultWhy')}
          </Text>
        </View>
        <CheckRow
          label={t('setup.terms')}
          checked={ticked.terms}
          onPress={() => onTick?.('terms')}
          link={onOpenDocument ? { label: t('setup.readTerms'), onPress: () => onOpenDocument('terms') } : undefined}
        />
        <CheckRow
          label={t('setup.privacy')}
          checked={ticked.privacy}
          onPress={() => onTick?.('privacy')}
          link={onOpenDocument ? { label: t('setup.readPrivacy'), onPress: () => onOpenDocument('privacy') } : undefined}
        />
      </View>
      {view.error ? <FormError message={view.error} /> : null}
    </SignInFrame>
  );
}

const styles = StyleSheet.create({
  waiting: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing['2xl'] },
  options: { gap: spacing.md },
  // Each agreement keeps its explanation or link close and stands well apart from the next, so a
  // "Read the..." link reads as part of the statement above it, not the one below.
  rows: { gap: spacing.xl },
  agreement: { gap: spacing.xs },
  // Lines the explanation up with the statement, past the 24 box and its gap, as CheckRow does its link.
  why: { paddingLeft: 24 + spacing.md },
});
