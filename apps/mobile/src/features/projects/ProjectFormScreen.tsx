import { stepTime, weekdays, type Weekday } from '@workflow-pro/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { TextLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DayChooser } from '@/components/DayChooser';
import { FormError } from '@/components/FormError';
import { Icon } from '@/components/Icon';
import { Input } from '@/components/Input';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab } from '@/components/Slab';
import { Text } from '@/components/Text';
import { TimeStepper } from '@/components/TimeStepper';
import { hoursLine } from '@/lib/time-line';
import { colors, spacing } from '@/theme/tokens';

import { areaLine, areaOf, placeContext } from './area';
import { endDateLine, type PlaceOption, type ProjectFormValues, type ProjectFormView } from './project-form';

export type ProjectFormScreenProps = {
  view: ProjectFormView;
  offline?: boolean;
  onChange: (values: ProjectFormValues) => void;
  onPlaceQuery: (query: string) => void;
  onSave: () => void;
  onBack: () => void;
};

/**
 * Making a project, or changing its details (P2 build sheet, step 3; PLAN.md section 4.3): its
 * name, its town or area (the approximate site point, while the map waits for the app ID), a
 * GhanaPost GPS code and directions, its working days and hours, which are Ghana time, with the
 * phone's own beside them when it differs, and, if the client knows it, the day the work should end.
 * A client whose profile has no name also gives the one their crew will see. The slab rides above
 * the keyboard.
 */
export function ProjectFormScreen({ view, offline = false, onChange, onPlaceQuery, onSave, onBack }: ProjectFormScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { values, problems } = view;
  const set = (patch: Partial<ProjectFormValues>) => onChange({ ...values, ...patch });
  const toggleDay = (day: Weekday) =>
    set({ days: values.days.includes(day) ? values.days.filter((d) => d !== day) : weekdays.filter((d) => d === day || values.days.includes(d)) });

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle
          context={t('project.context')}
          title={t(view.mode === 'create' ? 'project.form.newTitle' : 'project.form.editTitle')}
          back={{ label: t('project.form.back'), onPress: onBack }}
          inPaddedContent
        />
        {offline ? <Banner message={t('failure.needsSignal')} testID="project-form-offline" /> : null}

        <Section title={t('project.form.projectHeading')}>
          <Block>
            <View style={styles.fields}>
              <Input
                label={t('project.form.name')}
                value={values.name}
                onChangeText={(name) => set({ name })}
                error={problems.name && t(`project.problem.name.${problems.name}`)}
                testID="project-name"
              />
              {values.place ? (
                <View style={styles.chosen}>
                  <Text variant="label">{t('project.form.area')}</Text>
                  <View style={styles.chosenRow}>
                    <Icon name="map-pin" />
                    <Text variant="body-strong" style={styles.grow}>
                      {areaLine(t, areaOf(values.place))}
                    </Text>
                  </View>
                  <TextLink label={t('project.form.areaChange')} onPress={() => set({ place: null })} testID="project-area-change" />
                </View>
              ) : (
                <View style={styles.search}>
                  <Input label={t('project.form.area')} value={view.placeQuery} onChangeText={onPlaceQuery} testID="project-area" />
                  <Text variant="body" color="ink-secondary">
                    {t('project.form.areaHint')}
                  </Text>
                  <PlaceList view={view} onChoose={(place) => set({ place })} />
                </View>
              )}
              <Input
                label={t('project.form.ghanaPost')}
                value={values.ghanaPost}
                onChangeText={(ghanaPost) => set({ ghanaPost })}
                error={problems.ghanaPost && t(`project.problem.ghanaPost.${problems.ghanaPost}`)}
                autoCapitalize="characters"
                testID="project-ghanapost"
              />
              <Input
                label={t('project.form.address')}
                value={values.address}
                onChangeText={(address) => set({ address })}
                error={problems.address && t(`project.problem.address.${problems.address}`)}
                testID="project-address"
              />
            </View>
          </Block>
        </Section>

        <Section title={t('project.form.daysHeading')}>
          <Block>
            <Text variant="label">{t('project.form.days')}</Text>
            <View style={styles.chips}>
              {weekdays.map((day) => (
                <Chip
                  key={day}
                  label={t(`weekday.short.${day}`)}
                  accessibilityLabel={t(`weekday.long.${day}`)}
                  selected={values.days.includes(day)}
                  onPress={() => toggleDay(day)}
                  testID={`project-day-${day}`}
                />
              ))}
            </View>
            {problems.days ? <FormError message={t(`project.problem.days.${problems.days}`)} /> : null}
            <TimeStepper
              label={t('project.form.starts')}
              value={values.start}
              onEarlier={() => set({ start: stepTime(values.start, -1) })}
              onLater={() => set({ start: stepTime(values.start, 1) })}
              earlierLabel={t('project.form.startEarlier')}
              laterLabel={t('project.form.startLater')}
              testID="project-start"
            />
            <TimeStepper
              label={t('project.form.ends')}
              value={values.end}
              onEarlier={() => set({ end: stepTime(values.end, -1) })}
              onLater={() => set({ end: stepTime(values.end, 1) })}
              earlierLabel={t('project.form.endEarlier')}
              laterLabel={t('project.form.endLater')}
              testID="project-end"
            />
            <Text variant="caption" color="ink-secondary" style={styles.hoursLine} testID="project-hours-line">
              {hoursLine(t, view.viewerZone, values, new Date())}
            </Text>
            {problems.hours ? <FormError message={t(`project.problem.hours.${problems.hours}`)} /> : null}
          </Block>
        </Section>

        <EndDateSection endDate={values.endDate} range={view.endRange} onChange={(endDate) => set({ endDate })} />

        {view.askName ? (
          <Section title={t('project.form.youHeading')}>
            <Block>
              <View style={styles.fields}>
                <Input
                  label={t('project.form.yourName')}
                  value={values.yourName}
                  onChangeText={(yourName) => set({ yourName })}
                  error={problems.yourName && t(`project.problem.yourName.${problems.yourName}`)}
                  autoComplete="name"
                  testID="project-your-name"
                />
                <Text variant="body" color="ink-secondary">
                  {t('project.form.yourNameHint')}
                </Text>
              </View>
            </Block>
          </Section>
        ) : null}

        {view.error ? <FormError message={view.error} testID="project-form-error" /> : null}
      </ScrollView>
      <Slab
        action={{
          label: t(view.mode === 'create' ? 'project.form.create' : 'project.form.save'),
          onPress: onSave,
          loading: view.saving,
          disabled: offline,
          testID: 'project-save',
        }}
      />
    </KeyboardAvoidingView>
  );
}

/**
 * The day the work should be finished (combined slice 1): none until the client adds one, chosen a
 * month at a time with the app's own day chooser, and removable.
 */
function EndDateSection({
  endDate,
  range,
  onChange,
}: {
  endDate: string | null;
  range: { first: string; last: string };
  onChange: (endDate: string | null) => void;
}) {
  const { t } = useTranslation();
  const [choosing, setChoosing] = useState(false);
  return (
    <Section title={t('project.form.endHeading')}>
      <Block>
        {choosing ? (
          <View style={styles.fields}>
            <DayChooser
              label={t('project.form.endChoose')}
              value={endDate}
              first={range.first}
              last={range.last}
              onChange={(day) => {
                onChange(day);
                setChoosing(false);
              }}
              testID="project-end-date-chooser"
            />
            <TextLink label={t('project.form.endCancel')} onPress={() => setChoosing(false)} testID="project-end-date-cancel" />
          </View>
        ) : endDate ? (
          <View style={styles.chosen}>
            <Text variant="body-strong" testID="project-end-date">
              {t('project.form.endChosen', { day: endDateLine(endDate) })}
            </Text>
            <View style={styles.links}>
              <TextLink label={t('project.form.endChange')} onPress={() => setChoosing(true)} testID="project-end-date-change" />
              <TextLink label={t('project.form.endRemove')} onPress={() => onChange(null)} testID="project-end-date-remove" />
            </View>
          </View>
        ) : (
          <View style={styles.chosen}>
            <Text variant="body" color="ink-secondary">
              {t('project.form.endHint')}
            </Text>
            <TextLink label={t('project.form.endAdd')} onPress={() => setChoosing(true)} testID="project-end-date-add" />
          </View>
        )}
      </Block>
    </Section>
  );
}

function PlaceList({ view, onChoose }: { view: ProjectFormView; onChoose: (place: PlaceOption) => void }) {
  const { t } = useTranslation();
  const results = view.placeResults;
  if (results.status === 'idle') return null;
  if (results.status === 'searching') {
    return (
      <Text variant="body" color="ink-secondary" testID="project-area-searching">
        {t('project.form.areaSearching')}
      </Text>
    );
  }
  if (results.status === 'failed') return <FormError message={t('project.form.areaFailed')} />;
  if (results.places.length === 0) {
    return (
      <Text variant="body" color="ink-secondary" testID="project-area-none">
        {t('project.form.areaNone')}
      </Text>
    );
  }
  return (
    <View role="list">
      {results.places.map((place, index) => (
        <Pressable
          key={place.id}
          role="button"
          accessibilityLabel={areaLine(t, areaOf(place))}
          onPress={() => onChoose(place)}
          style={({ pressed }) => [styles.place, index > 0 && styles.separated, pressed && styles.pressed]}
          testID={`project-place-${place.id}`}
        >
          <Icon name="map-pin" />
          <View style={styles.grow}>
            <Text variant="body-strong">{place.name}</Text>
            {/* The district tells apart the towns that share a name within a region. */}
            <Text variant="caption" color="ink-secondary">
              {placeContext(t, place)}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  fields: { gap: spacing.lg },
  search: { gap: spacing.sm },
  chosen: { gap: spacing.sm },
  chosenRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  hoursLine: { marginTop: spacing.sm },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg },
  place: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.line },
  pressed: { opacity: 0.7 },
});
