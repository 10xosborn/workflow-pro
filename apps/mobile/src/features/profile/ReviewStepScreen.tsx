import type { MeterField } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Block } from '@/components/Block';
import { TextLink } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { Icon } from '@/components/Icon';
import { Section } from '@/components/Section';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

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

      {/* What publishing needs, said once: a row per field, each opening its step (/design-review, FINDING-005). */}
      {view.needs.length > 0 ? (
        <Section title={t('profile.review.needsHeading')}>
          <Block testID="profile-review-needs">
            <View role="list">
              {view.needs.map((field, index) => (
                <Pressable
                  key={field}
                  role="button"
                  accessibilityLabel={t(`profile.add.${field}`)}
                  onPress={() => onAdd(field)}
                  style={({ pressed }) => [styles.need, index > 0 && styles.separated, pressed && styles.pressed]}
                  testID={`profile-review-add-${field}`}
                >
                  <Text variant="body-strong" style={styles.grow}>
                    {t(`profile.add.${field}`)}
                  </Text>
                  <Icon name="caret-right" />
                </Pressable>
              ))}
            </View>
          </Block>
        </Section>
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

      {/* A refused publish names its fields in the rows above, so only other failures need a line. */}
      {view.error && view.needs.length === 0 ? <FormError message={view.error} testID="profile-review-error" /> : null}
      {view.published ? null : <TextLink label={t('profile.review.later')} onPress={onFinishLater} testID="profile-review-later" />}
    </ProfileStepFrame>
  );
}

const styles = StyleSheet.create({
  status: { alignItems: 'flex-start', gap: spacing.sm },
  // A worker-facing row: 64 high, ending in an arrow because it opens a step (DESIGN.md, ListItem).
  need: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64 },
  separated: { borderTopWidth: 1, borderTopColor: colors.line },
  pressed: { opacity: 0.7 },
  grow: { flex: 1 },
});
