import { formatGhanaDay, formatGhanaTime } from '@workflow-pro/shared';
import * as Haptics from 'expo-haptics';
import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { PlumbBob } from '@/components/PlumbBob';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { SettingOut } from '@/components/SettingOut';
import { Slab, type SlabProps } from '@/components/Slab';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { blockedKinds, type CheckIn, type CheckInView, type Outcome } from './check-in';
import { ghanaNoon } from './my-work';

export type CheckInScreenProps = {
  view: CheckInView;
  /** Saving the check-in on the phone: its button says it's busy. */
  saving?: boolean;
  /** What went wrong with the last check-in, such as the reason the server refused it. */
  notice?: string;
  // Each control shows only when it has something to do.
  onBack?: () => void;
  onCheckIn?: () => void;
  onTryAgain?: () => void;
  onCheckInAnyway?: () => void;
  onOpenMaps?: () => void;
  /** The app's own setting for location consent. */
  onOpenConsent?: () => void;
  /** The phone's settings, for its location permission or precise location. */
  onOpenSettings?: () => void;
  onRetry?: () => void;
};

// The sentence beside the plumb bob (PLAN.md, section 14, the check-in table). The worker is told
// plainly what they can fix; a hold from a tampering check never says more than that it will be checked.
function sentenceFor(t: TFunction, checkIn: CheckIn): string {
  const { outcome, pin } = checkIn;
  switch (outcome.kind) {
    case 'improving':
      return outcome.fix ? t('checkIn.finding', { accuracy: outcome.fix.accuracy }) : t('checkIn.findingMore');
    case 'no-location':
      return t('checkIn.noLocation');
    case 'poor-accuracy':
      return t('checkIn.poorAccuracy', { accuracy: outcome.fix.accuracy });
    case 'outside':
      return t('checkIn.outside', { metres: outcome.fix.metres });
    case 'test-location':
      return t('checkIn.testLocation');
    case 'not-started':
      return t('checkIn.notStarted', { day: formatGhanaDay(new Date(ghanaNoon(outcome.on))) });
    case 'already-in':
      return t('checkIn.alreadyIn', { time: formatGhanaTime(new Date(outcome.at)) });
    case 'consent-off':
      return t('checkIn.consentOff');
    case 'permission-off':
      return t('checkIn.permissionOff');
    case 'approximate':
      return t('checkIn.approximate');
    case 'ready':
    case 'checked-in': {
      const { metres, accuracy } = outcome.fix;
      if (pin.kind === 'none') return t('checkIn.noPin');
      if (pin.kind === 'proposed') return t('checkIn.proposed', { metres });
      if (pin.kind === 'by-hand') return t('checkIn.byHand', { metres });
      return t('checkIn.good', { metres, accuracy });
    }
  }
}

function fixOf(outcome: Outcome) {
  return 'fix' in outcome ? outcome.fix : undefined;
}

/**
 * Check-in (DESIGN.md, CheckIn): the setting-out drawing, the plumb bob and one sentence. When
 * the fix is good and inside the ring, the bob settles, the dot settles inside the ring and the
 * phone gives a success tick: DESIGN.md's one authored moment. A pushed screen, so no tabs.
 */
export function CheckInScreen(props: CheckInScreenProps) {
  const { view, saving = false, notice, onBack, onCheckIn, onTryAgain, onCheckInAnyway, onOpenMaps, onOpenConsent, onOpenSettings, onRetry } = props;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const outcome = view.status === 'ready' ? view.checkIn.outcome.kind : undefined;

  // The success tick marks the moment of checking in: the outcome turning to checked-in while the
  // screen is open, never a screen that opens on a check-in already done.
  const before = useRef(outcome);
  useEffect(() => {
    const moment = outcome === 'checked-in' && before.current !== undefined && before.current !== 'checked-in';
    if (moment && Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    before.current = outcome;
  }, [outcome]);

  const project = view.status === 'ready' ? view.checkIn.projectName : view.projectName;
  const back = onBack ? { label: project ? t('nav.backTo', { place: project }) : t('nav.back'), onPress: onBack } : undefined;

  if (view.status !== 'ready') {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
          <ScreenTitle context={project} title={t('checkIn.title')} back={back} />
          <View style={styles.body}>
            {view.status === 'loading' ? (
              <RowSkeleton rows={2} accessibilityLabel={t('checkIn.loading')} />
            ) : (
              <EmptyState message={t('checkIn.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
            )}
          </View>
        </ScrollView>
        <Slab fact={t('checkIn.notYet')} />
      </View>
    );
  }

  const { checkIn } = view;
  const sentence = sentenceFor(t, checkIn);
  const kind = checkIn.outcome.kind;
  const settled = kind !== 'improving';
  const queued = checkIn.outcome.kind === 'checked-in' && checkIn.outcome.queued;

  // Section 14's last rows draw nothing: there's no reading to show.
  if (blockedKinds.has(kind)) {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
          <ScreenTitle context={project} title={t('checkIn.title')} back={back} />
          <View style={styles.body}>
            {notice ? <FormError message={notice} /> : null}
            <Block>
              <Text variant="body-strong">{sentence}</Text>
            </Block>
          </View>
        </ScrollView>
        <Slab {...slabFor(t, checkIn, saving, { onCheckIn, onTryAgain, onCheckInAnyway, onOpenConsent, onOpenSettings })} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={project} title={t('checkIn.title')} back={back} />
        <View style={styles.body}>
          {notice ? <FormError message={notice} /> : null}
          <Block>
            <SettingOut
              pin={checkIn.pin.kind === 'proposed' ? { ...checkIn.pin, label: t('checkIn.proposedMark') } : checkIn.pin}
              fix={fixOf(checkIn.outcome)}
              settled={kind === 'checked-in' || kind === 'ready'}
              accessibilityLabel={sentence}
            />
            <View style={styles.reading}>
              {/* The sentence beside it says what the bob shows; the slab's button says it's busy. */}
              <PlumbBob settled={settled} />
              <View style={styles.words}>
                <Text variant="body-strong">{sentence}</Text>
                {kind === 'improving' && fixOf(checkIn.outcome) ? (
                  <Text variant="caption" color="ink-secondary">
                    {t('checkIn.findingMore')}
                  </Text>
                ) : null}
                {/* A clock more than 10 minutes out holds the check-in: in review is a status, with an icon and a word (DESIGN.md, Colors). */}
                {checkIn.clockMinutesOut && checkIn.clockMinutesOut > 10 ? (
                  <StatusPill tone="in-review" icon="hourglass" label={t('checkIn.willBeChecked')} />
                ) : null}
                {checkIn.clockMinutesOut ? (
                  <Text variant="caption">
                    {checkIn.clockMinutesOut > 10
                      ? t('checkIn.clockHeld', { count: checkIn.clockMinutesOut })
                      : t('checkIn.clockOut', { count: checkIn.clockMinutesOut })}
                  </Text>
                ) : null}
              </View>
            </View>
            {queued ? <StatusPill tone="neutral" icon="wifi-slash" label={t('work.queued')} /> : null}
            {onOpenMaps && checkIn.pin.kind !== 'none' ? <TextLink label={t('checkIn.openMaps')} onPress={onOpenMaps} /> : null}
          </Block>
          {/* With a poor fix, trying again comes first; checking in anyway is the quieter choice. */}
          {kind === 'poor-accuracy' && onCheckInAnyway ? <Button label={t('checkIn.anyway')} onPress={onCheckInAnyway} loading={saving} /> : null}
        </View>
      </ScrollView>
      <Slab {...slabFor(t, checkIn, saving, { onCheckIn, onTryAgain, onCheckInAnyway })} />
    </View>
  );
}

function slabFor(
  t: TFunction,
  checkIn: CheckIn,
  saving: boolean,
  handlers: Pick<CheckInScreenProps, 'onCheckIn' | 'onTryAgain' | 'onCheckInAnyway' | 'onOpenConsent' | 'onOpenSettings'>,
): SlabProps {
  const { outcome } = checkIn;
  const fact =
    outcome.kind === 'checked-in' || outcome.kind === 'already-in'
      ? t('checkIn.checkedIn', { time: formatGhanaTime(new Date(outcome.at)) })
      : t('checkIn.notYet');
  const action = (label: string, onPress: (() => void) | undefined, extra: { loading?: boolean } = {}) =>
    onPress ? { action: { label, onPress, ...extra } } : {};
  switch (outcome.kind) {
    case 'improving':
      // "Check in" waits for a good enough fix.
      return { fact, ...action(t('checkIn.title'), handlers.onCheckIn, { loading: true }) };
    case 'ready':
      return { fact, ...action(t('checkIn.title'), handlers.onCheckIn, { loading: saving }) };
    case 'no-location':
    case 'poor-accuracy':
      return { fact, ...action(t('checkIn.tryAgain'), handlers.onTryAgain) };
    case 'outside':
    case 'test-location':
      return { fact, ...action(t('checkIn.anyway'), handlers.onCheckInAnyway, { loading: saving }) };
    case 'consent-off':
      return { fact, ...action(t('checkIn.turnOnLocation'), handlers.onOpenConsent) };
    case 'permission-off':
    case 'approximate':
      return { fact, ...action(t('checkIn.openPhoneSettings'), handlers.onOpenSettings) };
    case 'checked-in':
    case 'already-in':
    case 'not-started':
      return { fact };
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  reading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  words: { flex: 1, gap: spacing.xs },
});
