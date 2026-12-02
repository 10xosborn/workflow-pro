import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PlumbBob } from '@/components/PlumbBob';
import { Text } from '@/components/Text';
import { DocumentsPanel, type DocumentsView } from '@/features/documents/DocumentsScreen';
import { idCheck, type AddKind } from '@/features/documents/documents';
import { spacing } from '@/theme/tokens';

import { ProfileStepFrame } from './ProfileStepFrame';

export type VerifyStepScreenProps = {
  /** The worker's documents: on their way, failed to load, or here. */
  view: { status: 'loading' } | { status: 'error' } | Extract<DocumentsView, { status: 'ready' }>;
  offline: boolean;
  onAdd: (kind: AddKind) => void;
  onRemove: (id: string) => void;
  onRetry: () => void;
  /** On to Availability: "Go on" once an ID is added, "Verify later" before. */
  onGoOn: () => void;
  back: { label: string; onPress: () => void };
};

/**
 * Verify who you are (slice 1.3, step 5), while ID uploads are open: the worker adds their ID,
 * selfie and certificates here, or later from their profile. Until an ID is added, adding it is the
 * step's orange button and "Verify later" is a white one; then "Go on" takes the slab
 * (/design-review, FINDING-001).
 */
export function VerifyStepScreen({ view, offline, onAdd, onRemove, onRetry, onGoOn, back }: VerifyStepScreenProps) {
  const { t } = useTranslation();
  const started = view.status === 'ready' && idCheck(view.documents).id !== null;
  return (
    <ProfileStepFrame
      step="verify"
      mode="build"
      offline={offline}
      action={started ? { label: t('profile.verify.goOn'), onPress: onGoOn } : undefined}
      back={back}
      testID="profile-verify-step"
    >
      <Text color="ink-secondary">{t('profile.verify.intro')}</Text>
      {view.status === 'ready' ? (
        <DocumentsPanel view={view} offline={offline} onAdd={onAdd} onRemove={onRemove} intro={false} firstStep={!started} />
      ) : view.status === 'error' ? (
        <EmptyState message={t('profile.loadFailed')} action={{ label: t('state.retry'), onPress: onRetry }} />
      ) : (
        <View style={styles.waiting} accessibilityLabel={t('documents.loading')}>
          <PlumbBob size={88} />
        </View>
      )}
      {started ? null : <Button kind="secondary" label={t('profile.verify.later')} onPress={onGoOn} disabled={offline} testID="profile-verify-later" />}
    </ProfileStepFrame>
  );
}

const styles = StyleSheet.create({
  waiting: { alignItems: 'center', paddingVertical: spacing['2xl'] },
});
