import { jobTypes, weekdays, type JobType, type Weekday } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Block } from '@/components/Block';
import { TextLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DayChooser } from '@/components/DayChooser';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { Section } from '@/components/Section';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import { ProfileStepFrame } from './ProfileStepFrame';
import type { AvailabilityProblems, AvailabilityValues } from './worker-profile';

export type AvailabilityStepView = {
  mode: 'build' | 'edit';
  values: AvailabilityValues;
  problems: AvailabilityProblems;
  /** The days the start date may be: today to a year ahead. */
  startRange: { first: string; last: string };
  saving: boolean;
  error?: string;
};

export type AvailabilityStepScreenProps = {
  view: AvailabilityStepView;
  offline: boolean;
  onChange: (values: AvailabilityValues) => void;
  onSave: () => void;
  back: { label: string; onPress: () => void };
};

/**
 * Step 3, Availability (slice 1.2, step 4): working days, the work taken (full-time, contract, day
 * labour), the expected daily rate in GHS and an optional monthly one (kept in pesewas), how far
 * the worker travels, when they can start, and notes such as "has own tools".
 */
export function AvailabilityStepScreen({ view, offline, onChange, onSave, back }: AvailabilityStepScreenProps) {
  const { t } = useTranslation();
  const { values, problems } = view;
  const set = (patch: Partial<AvailabilityValues>) => onChange({ ...values, ...patch });
  const toggleDay = (day: Weekday) =>
    set({ days: values.days.includes(day) ? values.days.filter((d) => d !== day) : weekdays.filter((d) => d === day || values.days.includes(d)) });
  const toggleJob = (job: JobType) =>
    set({ jobTypes: values.jobTypes.includes(job) ? values.jobTypes.filter((j) => j !== job) : jobTypes.filter((j) => j === job || values.jobTypes.includes(j)) });
  const dailyLine = problems.daily ? t(`profile.availability.problem.daily.${problems.daily === 'required' ? 'required' : 'invalid'}`) : undefined;
  const monthlyLine = problems.monthly ? t('profile.availability.problem.monthly') : undefined;
  const radiusLine = problems.radius ? t(`profile.availability.problem.radius.${problems.radius === 'required' ? 'required' : 'invalid'}`) : undefined;
  const notesLine = problems.notes ? t(`profile.availability.problem.notes.${problems.notes === 'tooLong' ? 'tooLong' : 'invalid'}`) : undefined;

  return (
    <ProfileStepFrame
      step="availability"
      mode={view.mode}
      offline={offline}
      action={{ label: t(view.mode === 'build' ? 'profile.build.saveAndGoOn' : 'profile.build.save'), onPress: onSave, loading: view.saving }}
      back={back}
      testID="profile-availability"
    >
      <Section title={t('profile.availability.daysHeading')}>
        <Block>
          <View style={styles.chips}>
            {weekdays.map((day) => (
              <Chip
                key={day}
                label={t(`weekday.short.${day}`)}
                accessibilityLabel={t(`weekday.long.${day}`)}
                selected={values.days.includes(day)}
                onPress={() => toggleDay(day)}
                testID={`profile-day-${day}`}
              />
            ))}
          </View>
          {problems.days ? <FormError message={t('profile.availability.problem.days')} /> : null}
        </Block>
      </Section>

      {/* Its own section, so each heading names one thing (/design-review, FINDING-014). */}
      <Section title={t('profile.availability.jobTypes')}>
        <Block>
          <View style={styles.chips}>
            {jobTypes.map((job) => (
              <Chip key={job} label={t(`profile.jobType.${job}`)} selected={values.jobTypes.includes(job)} onPress={() => toggleJob(job)} testID={`profile-job-type-${job}`} />
            ))}
          </View>
        </Block>
      </Section>

      <Section title={t('profile.availability.payHeading')}>
        <Block>
          <View style={styles.fields}>
            <View style={styles.field}>
              <Input
                label={t('profile.availability.daily')}
                value={values.daily}
                onChangeText={(daily) => set({ daily })}
                error={dailyLine}
                keyboardType="decimal-pad"
                testID="profile-daily"
              />
              <Text variant="body" color="ink-secondary">
                {t('profile.availability.dailyHint')}
              </Text>
            </View>
            <Input
              label={t('profile.availability.monthly')}
              value={values.monthly}
              onChangeText={(monthly) => set({ monthly })}
              error={monthlyLine}
              keyboardType="decimal-pad"
              testID="profile-monthly"
            />
          </View>
        </Block>
      </Section>

      <Section title={t('profile.availability.whereHeading')}>
        <Block>
          <View style={styles.fields}>
            <Input
              label={t('profile.availability.radius')}
              value={values.radius}
              onChangeText={(radius) => set({ radius })}
              error={radiusLine}
              keyboardType="number-pad"
              testID="profile-radius"
            />
            <DayChooser
              label={t('profile.availability.start')}
              value={values.availableFrom}
              first={view.startRange.first}
              last={view.startRange.last}
              onChange={(availableFrom) => set({ availableFrom })}
              testID="profile-start"
            />
            {values.availableFrom ? <TextLink label={t('profile.availability.startClear')} onPress={() => set({ availableFrom: null })} testID="profile-start-clear" /> : null}
            <View style={styles.field}>
              <Input
                label={t('profile.availability.notes')}
                value={values.notes}
                onChangeText={(notes) => set({ notes })}
                error={notesLine}
                multiline
                testID="profile-notes"
              />
              <Text variant="body" color="ink-secondary">
                {t('profile.availability.notesHint')}
              </Text>
            </View>
          </View>
        </Block>
      </Section>

      {view.error ? <FormError message={view.error} testID="profile-availability-error" /> : null}
    </ProfileStepFrame>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  fields: { gap: spacing.lg },
  field: { gap: spacing.xs },
});
