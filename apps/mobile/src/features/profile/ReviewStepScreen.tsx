import type { MeterField } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { TextLink } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { Section } from '@/components/Section';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import { CompletenessMeter } from './CompletenessMeter';
import { ProfileStepFrame, type StepAction } from './ProfileStepFrame';
import { WorkerCardView } from './WorkerCardView';
import type { WorkerCard } from './worker-profile';

export type ReviewStepView = {
  card: WorkerCard | null;
  portraitUri?: string;
  meter: { filled: number; total: number; missing: MeterField[] };
  /** What publishing still needs (the refusal's list, when it named one), in the order the app names it. */
  needs: MeterField[];
  published: boolean;
  publishing: boolean;
  error?: string;
};

export type ReviewStepScreenProps = {
  view: ReviewStepView;
  offline: boolean;
  onPublish: () => void;
  /** Opens the step that holds a field publishing needs. */
  onAdd: (field: MeterField) => void;
  onFinishLater: () => void;
  back: { label: string; onPress: () => void };
};

/**
 * Step 4, Review and publish (slice 1.2, step 4): the card as employers will see it, the meter with
 * what's missing, and "Publish your profile". A profile missing what matching needs says which,
 * and opens the step to add it; a profile can also be left and finished later.
 */
export function ReviewStepScreen({ view, offline, onPublish, onAdd, onFinishLater, back }: ReviewStepScreenProps) {
  const { t } = useTranslation();
  const [first] = view.needs;
  const action: StepAction = first
    ? { label: t('profile.review.addMissing'), onPress: () => onAdd(first) }
    : view.published
      ? { label: t('profile.review.done'), onPress: onFinishLater }
      : { label: t('profile.review.publish'), onPress: onPublish, loading: view.publishing };

  return (
    <ProfileStepFrame
      step="review"
      mode="build"
      offline={offline}
      action={action}
      fact={view.published ? t('profile.slab.visible') : undefined}
      back={back}
      testID="profile-review"
    >
      {/* Publishing is the flow's outcome, so it says so, as the Profile tab does. */}
      {view.published ? (
        <Block testID="profile-review-published">
          <View style={styles.status}>
            <StatusPill tone="neutral" icon="eye" label={t('profile.status.published')} />
            <Text variant="body" color="ink-secondary">
              {t('profile.status.publishedLine')}
            </Text>
          </View>
        </Block>
      ) : null}

      {view.needs.length > 0 ? (
        <View style={styles.needs} testID="profile-review-needs">
          <Banner message={t('profile.review.needs', { list: view.needs.map((field) => t(`profile.missing.${field}`)).join(', ') })} />
          {view.needs.map((field) => (
            <TextLink key={field} label={t(`profile.add.${field}`)} onPress={() => onAdd(field)} testID={`profile-review-add-${field}`} />
          ))}
        </View>
      ) : null}

      <Section title={t('profile.review.cardHeading')}>
        {view.card ? (
          <WorkerCardView card={view.card} portraitUri={view.portraitUri} testID="profile-review-card" />
        ) : (
          <Block>
            <Text variant="body" color="ink-secondary">
              {t('profile.review.noCard')}
            </Text>
          </Block>
        )}
      </Section>

      <Section title={t('profile.review.meterHeading')}>
        <Block>
          <CompletenessMeter {...view.meter} testID="profile-review-meter" />
        </Block>
      </Section>

      {view.error ? <FormError message={view.error} testID="profile-review-error" /> : null}
      {view.published ? null : <TextLink label={t('profile.review.later')} onPress={onFinishLater} testID="profile-review-later" />}
    </ProfileStepFrame>
  );
}

const styles = StyleSheet.create({
  needs: { gap: spacing.sm },
  status: { alignItems: 'flex-start', gap: spacing.sm },
});
