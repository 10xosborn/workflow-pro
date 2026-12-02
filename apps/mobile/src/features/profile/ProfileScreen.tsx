import { formatGhanaDay, formatGhanaPhone, formatGhanaTime, publishFields } from '@workflow-pro/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { DayChooser } from '@/components/DayChooser';
import { Detail } from '@/components/Detail';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { Icon } from '@/components/Icon';
import { PayRate } from '@/components/PayRate';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab, type SlabProps } from '@/components/Slab';
import { StatusPill } from '@/components/StatusPill';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { areaLine, areaOf } from '@/features/projects/area';
import { colors, spacing } from '@/theme/tokens';

import { CompletenessMeter } from './CompletenessMeter';
import { WorkerCardView } from './WorkerCardView';
import { ghanaNoonOf, meterOf, type Availability, type BuildStep, type SkillRef, type TradeRef, type WorkerProfile } from './worker-profile';

export type ProfileView =
  | { status: 'loading' }
  | { status: 'error' }
  /** Signed in as a worker, with no profile started. */
  | { status: 'empty' }
  | {
      status: 'ready';
      profile: WorkerProfile;
      trades: TradeRef[];
      skills: SkillRef[];
      portraitUri?: string;
      /** The availability as it holds today: a "Busy until" that has passed is available again. */
      availability: Availability;
      /** The "Busy until" day being chosen, once the chooser is open; null while it's closed. */
      busyDraft: { day: string | null } | null;
      busyRange: { first: string; last: string };
      settingAvailability: boolean;
      publishing: boolean;
      unpublishing: boolean;
      error?: string;
    };

export type ProfileScreenProps = {
  view: ProfileView;
  tabs: TabItem[];
  offline: boolean;
  /** When the shown profile was saved on the phone, while offline. */
  savedAt?: string;
  onBuild: () => void;
  onEdit: (step: BuildStep) => void;
  onPublish: () => void;
  onUnpublish: () => void;
  onAvailableNow: () => void;
  onBusyOpen: () => void;
  onBusyDay: (day: string) => void;
  onBusySave: () => void;
  onBusyCancel: () => void;
  onAccount: () => void;
  /** Opens the worker's documents (slice 1.3); absent while ID uploads aren't open. */
  onDocuments?: () => void;
  onRetry: () => void;
};

/**
 * The worker's Profile tab (slice 1.2, step 5): published or not, the availability toggle ("Available
 * now" or "Busy until Tue 2 Dec"), the meter with what's missing, the card as employers see it, and
 * each section with its way to edit. Account and settings live here, as the worker's tabs have no
 * Account tab (DESIGN.md, TabBar).
 */
export function ProfileScreen(props: ProfileScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { view, tabs, offline, savedAt, onBuild, onRetry, onAccount, onDocuments } = props;
  // Offline, the banner says why and the slab's button keeps its own words, switched off (FINDING-007).
  const offlineVersion = (action: { label: string }) => ({ label: action.label, onPress: () => {}, disabled: true });

  let body: ReactNode;
  let slab: SlabProps = { tabs };
  if (view.status === 'loading') {
    body = <RowSkeleton rows={4} portrait accessibilityLabel={t('profile.loading')} />;
  } else if (view.status === 'error') {
    body = <EmptyState message={t('profile.loadFailed')} action={{ label: t('state.retry'), onPress: onRetry }} />;
  } else if (view.status === 'empty') {
    body = <EmptyState message={t('profile.empty')} testID="profile-empty" />;
    const start = { label: t('profile.build.start'), onPress: onBuild };
    slab = { tabs, fact: t('profile.slab.hidden'), action: offline ? offlineVersion(start) : start };
  } else {
    const missingToPublish = publishFields.filter((field) => view.profile.missing.includes(field));
    const published = view.profile.publishedAt !== null;
    const visible = view.profile.card?.published === true;
    const action =
      missingToPublish.length > 0
        ? { label: t('profile.build.finish'), onPress: onBuild }
        : published
          ? undefined
          : { label: t('profile.review.publish'), onPress: props.onPublish, loading: view.publishing };
    slab = {
      tabs,
      fact: visible ? t('profile.slab.visible') : published ? t('profile.slab.held') : t('profile.slab.hidden'),
      action: action && offline ? offlineVersion(action) : action,
    };
    body = <ReadyProfile {...props} view={view} />;
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle title={t('profile.title')} inPaddedContent />
        {offline ? <Banner message={savedAt ? t('state.offline', { time: formatGhanaTime(new Date(savedAt)) }) : t('state.needsSignal')} testID="profile-offline" /> : null}
        {body}
        {onDocuments ? (
          <Block onPress={onDocuments} accessibilityLabel={t('documents.entry')} testID="profile-documents">
            <View style={styles.row}>
              <View style={styles.grow}>
                <Text variant="body-strong">{t('documents.entry')}</Text>
                <Text color="ink-secondary">{t('documents.entryHint')}</Text>
              </View>
              <Icon name="caret-right" />
            </View>
          </Block>
        ) : null}
        <Block onPress={onAccount} accessibilityLabel={t('profile.account')} testID="profile-account">
          <View style={styles.row}>
            <Text variant="body-strong" style={styles.grow}>
              {t('profile.account')}
            </Text>
            {/* A row that opens a screen ends in an arrow (DESIGN.md, ListItem). */}
            <Icon name="caret-right" />
          </View>
        </Block>
      </ScrollView>
      <Slab {...slab} />
    </View>
  );
}

function ReadyProfile({ view, offline, onEdit, onUnpublish, onAvailableNow, onBusyOpen, onBusyDay, onBusySave, onBusyCancel }: ProfileScreenProps & { view: Extract<ProfileView, { status: 'ready' }> }) {
  const { t } = useTranslation();
  const { profile } = view;
  const published = profile.publishedAt !== null;
  const visible = profile.card?.published === true;
  const tradeName = (id: string) => {
    const trade = view.trades.find((candidate) => candidate.id === id);
    return trade ? t(trade.nameKey as 'trade.mason') : '';
  };
  const skillNames = view.skills
    .filter((skill) => profile.skillIds.includes(skill.id))
    .map((skill) => (skill.nameKey ? t(skill.nameKey as 'skill.mason.blockLaying') : skill.waiting ? t('profile.skillWaiting', { skill: skill.customName }) : (skill.customName ?? '')));
  const meter = meterOf(profile);
  const busy = view.availability.kind === 'busy_until' ? view.availability.until : null;

  return (
    <>
      <Block testID="profile-status">
        <View style={styles.status}>
          {visible ? (
            <StatusPill tone="neutral" icon="eye" label={t('profile.status.published')} />
          ) : published ? (
            <StatusPill tone="in-review" icon="info" label={t('profile.status.held')} />
          ) : (
            <StatusPill tone="neutral" icon="eye-slash" label={t('profile.status.notPublished')} />
          )}
          <Text variant="body" color="ink-secondary">
            {visible ? t('profile.status.publishedLine') : published ? t('profile.status.heldLine') : t('profile.status.notPublishedLine')}
          </Text>
          {/* Only a card employers can see can be hidden: a held one is hidden already, and the slab's
              "Finish your profile" is its way back (/design-review, FINDING-008). */}
          {visible ? (
            <Button kind="secondary" size="small" label={t('profile.unpublish')} onPress={onUnpublish} loading={view.unpublishing} disabled={offline} testID="profile-unpublish" />
          ) : null}
        </View>
      </Block>

      <Section title={t('profile.availabilityHeading')}>
        <Block testID="profile-availability-block">
          <Text variant="body-strong" testID="profile-availability-now">
            {busy ? t('profile.busyUntil', { day: formatGhanaDay(ghanaNoonOf(busy)) }) : t('profile.availableNow')}
          </Text>
          {view.busyDraft ? (
            <View style={styles.busy}>
              <DayChooser label={t('profile.busyChoose')} value={view.busyDraft.day} first={view.busyRange.first} last={view.busyRange.last} onChange={onBusyDay} testID="profile-busy-day" />
              <View style={styles.buttons}>
                <Button
                  kind="secondary"
                  size="small"
                  // Names the outcome, with the day (DESIGN.md, Copy Voice; /design-review, FINDING-013).
                  label={view.busyDraft.day ? t('profile.busyUntil', { day: formatGhanaDay(ghanaNoonOf(view.busyDraft.day)) }) : t('profile.busySaveNoDay')}
                  onPress={onBusySave}
                  disabled={offline || view.busyDraft.day === null}
                  loading={view.settingAvailability}
                  testID="profile-busy-save"
                />
                <TextLink label={t('profile.busyCancel')} onPress={onBusyCancel} testID="profile-busy-cancel" />
              </View>
            </View>
          ) : (
            <View style={styles.buttons}>
              {busy ? (
                <Button kind="secondary" size="small" label={t('profile.setAvailable')} onPress={onAvailableNow} loading={view.settingAvailability} disabled={offline} testID="profile-available-now" />
              ) : null}
              <Button kind="secondary" size="small" label={busy ? t('profile.busyChange') : t('profile.setBusy')} onPress={onBusyOpen} disabled={offline} testID="profile-set-busy" />
            </View>
          )}
        </Block>
      </Section>

      {view.error ? <FormError message={view.error} testID="profile-error" /> : null}

      <Section title={t('profile.review.meterHeading')}>
        <Block>
          <CompletenessMeter {...meter} testID="profile-meter" />
        </Block>
      </Section>

      <Section title={t('profile.howEmployersSee')}>
        {profile.card ? (
          <WorkerCardView card={profile.card} portraitUri={view.portraitUri} testID="profile-card" />
        ) : (
          <Block>
            <Text variant="body" color="ink-secondary">
              {t('profile.review.noCard')}
            </Text>
          </Block>
        )}
      </Section>

      <Section title={t('profile.step.about.title')}>
        <Block testID="profile-section-about">
          <Detail label={t('profile.about.name')} value={profile.name ?? t('profile.notGiven')} />
          {profile.phone ? <Detail label={t('profile.about.phone')} value={formatGhanaPhone(profile.phone)} separated /> : null}
          <Detail label={t('profile.about.emailShort')} value={profile.email ?? t('profile.notGiven')} separated />
          <Detail label={t('profile.about.area')} value={profile.area ? areaLine(t, areaOf(profile.area)) : t('profile.notGiven')} separated />
          <View style={styles.edit}>
            <Button kind="secondary" size="small" label={t('profile.edit')} accessibilityLabel={t('profile.editAbout')} onPress={() => onEdit('about')} testID="profile-edit-about" />
          </View>
        </Block>
      </Section>

      <Section title={t('profile.step.trade.title')}>
        <Block testID="profile-section-trade">
          <Detail label={t('profile.card.mainTrade')} value={profile.primaryTradeId ? tradeName(profile.primaryTradeId) : t('profile.notGiven')} />
          {profile.otherTradeIds.length > 0 ? <Detail label={t('profile.card.otherTrades')} value={profile.otherTradeIds.map(tradeName).join(', ')} separated /> : null}
          <Detail label={t('profile.card.skills')} value={skillNames.length > 0 ? skillNames.join(', ') : t('profile.notGiven')} separated />
          <Detail
            label={t('profile.card.experience')}
            value={profile.yearsExperience === null ? t('profile.notGiven') : t('profile.card.years', { count: profile.yearsExperience })}
            separated
          />
          <Detail
            label={t('profile.card.languages')}
            value={profile.languages.length > 0 ? profile.languages.map((language) => t(`profile.language.${language}`)).join(', ') : t('profile.notGiven')}
            separated
          />
          <Detail label={t('profile.history.heading')} value={t('profile.history.count', { count: profile.history.length })} separated />
          <View style={styles.edit}>
            <Button kind="secondary" size="small" label={t('profile.edit')} accessibilityLabel={t('profile.editTrade')} onPress={() => onEdit('trade')} testID="profile-edit-trade" />
          </View>
        </Block>
      </Section>

      <Section title={t('profile.step.availability.title')}>
        <Block testID="profile-section-availability">
          <Detail
            label={t('profile.availability.daysHeading')}
            value={profile.workingDays.length > 0 ? profile.workingDays.map((day) => t(`weekday.short.${day}`)).join(', ') : t('profile.notGiven')}
          />
          <Detail
            label={t('profile.availability.jobTypes')}
            value={profile.jobTypes.length > 0 ? profile.jobTypes.map((job) => t(`profile.jobType.${job}`)).join(', ') : t('profile.notGiven')}
            separated
          />
          <Detail label={t('profile.availability.dailyShort')} separated>
            {profile.dailyPesewas === null ? <Text variant="body">{t('profile.notGiven')}</Text> : <PayRate pay={{ basis: 'daily', pesewas: profile.dailyPesewas }} />}
          </Detail>
          {profile.monthlyPesewas !== null ? (
            <Detail label={t('profile.availability.monthlyShort')} separated>
              <PayRate pay={{ basis: 'monthly', pesewas: profile.monthlyPesewas }} />
            </Detail>
          ) : null}
          <Detail
            label={t('profile.availability.radiusShort')}
            value={profile.travelRadiusKm === null ? t('profile.notGiven') : t('profile.km', { count: profile.travelRadiusKm })}
            separated
          />
          <Detail
            label={t('profile.availability.startShort')}
            value={profile.availableFrom ? formatGhanaDay(ghanaNoonOf(profile.availableFrom)) : t('profile.notGiven')}
            separated
          />
          {profile.notes ? <Detail label={t('profile.availability.notes')} value={profile.notes} separated /> : null}
          <View style={styles.edit}>
            <Button kind="secondary" size="small" label={t('profile.edit')} accessibilityLabel={t('profile.editAvailability')} onPress={() => onEdit('availability')} testID="profile-edit-availability" />
          </View>
        </Block>
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing['2xl'], gap: spacing.lg },
  status: { gap: spacing.sm, alignItems: 'flex-start' },
  busy: { gap: spacing.md, paddingTop: spacing.md },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, paddingTop: spacing.md },
  edit: { paddingTop: spacing.md, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  grow: { flex: 1 },
});
