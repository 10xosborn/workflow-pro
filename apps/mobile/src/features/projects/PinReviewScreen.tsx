import { formatGhanaDay, formatGhanaTime } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { Detail } from '@/components/Detail';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab, type SlabProps } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { distanceParts, pinReasonMax, type PinReview } from './pin-review';

export type PinReviewView =
  | { status: 'loading'; projectName: string }
  | { status: 'error'; projectName: string }
  | { status: 'ready'; projectName: string; pin: PinReview; working: 'confirm' | 'reject' | null; error?: string };

export type PinReviewScreenProps = {
  view: PinReviewView;
  offline?: boolean;
  onBack: () => void;
  onConfirm?: () => void;
  onReject?: (reason: string) => void;
  onRetry?: () => void;
};

const distance = (t: TFunction, metres: number) => {
  const parts = distanceParts(metres);
  return parts.unit === 'm' ? t('distance.metres', { value: parts.value }) : t('distance.km', { value: parts.value });
};

/**
 * Checking the site pin (section 5.10; DS-17): who proposed it and when, how far it is from the
 * area's point, how accurate it is and the nearest place, then "Confirm the pin" or a rejection
 * with a reason, which sends the site lead back to place it again. Both need signal (DS-11).
 */
export function PinReviewScreen({ view, offline = false, onBack, onConfirm, onReject, onRetry }: PinReviewScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [missingReason, setMissingReason] = useState(false);
  const back = { label: view.projectName ? t('nav.backTo', { place: view.projectName }) : t('nav.back'), onPress: onBack };
  const pin = view.status === 'ready' ? view.pin : undefined;
  const working = view.status === 'ready' ? view.working : null;

  let slab: SlabProps = {};
  if (pin?.status === 'confirmed') slab = { fact: t('pinReview.confirmedFact') };
  else if (pin?.status === 'none') slab = { fact: t('pinReview.noneFact') };
  else if (pin?.status === 'proposed' && onConfirm && !rejecting) {
    slab = { action: offline ? { label: t('state.needsSignal'), onPress: onConfirm, disabled: true } : { label: t('pinReview.confirm'), onPress: onConfirm, loading: working === 'confirm' } };
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle context={view.projectName} title={t('pinReview.title')} back={back} />
        <View style={styles.body}>
          {offline ? <Banner message={t('pinReview.offline')} /> : null}
          {view.status === 'loading' ? (
            <RowSkeleton rows={3} accessibilityLabel={t('pinReview.loading')} />
          ) : view.status === 'error' ? (
            <EmptyState message={t('pinReview.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
          ) : pin?.status === 'none' ? (
            <EmptyState
              message={
                pin.capture_failed
                  ? pin.proposed_by
                    ? t('pinReview.failed', { name: pin.proposed_by })
                    : t('pinReview.failedUnnamed')
                  : t('pinReview.none')
              }
            />
          ) : pin ? (
            <>
              <Block>
                <View style={styles.block}>
                  <Text variant="body-strong">
                    {pin.status === 'confirmed'
                      ? t('pinReview.confirmed')
                      : pin.proposed_at
                        ? pin.proposed_by
                          ? t('pinReview.proposedBy', { name: pin.proposed_by, day: formatGhanaDay(new Date(pin.proposed_at)), time: formatGhanaTime(new Date(pin.proposed_at)) })
                          : t('pinReview.proposedUnnamed', { day: formatGhanaDay(new Date(pin.proposed_at)), time: formatGhanaTime(new Date(pin.proposed_at)) })
                        : t('pinReview.proposedUndated')}
                  </Text>
                  {pin.distance_m !== null && pin.area ? (
                    <Detail label={t('pinReview.fromArea', { place: pin.area.name })} value={distance(t, pin.distance_m)} separated figure />
                  ) : null}
                  <Detail
                    label={t('pinReview.fromCrew')}
                    value={
                      pin.crew_cluster
                        ? t('pinReview.fromCrewValue', {
                            distance: distance(t, pin.crew_cluster.distance_m),
                            count: pin.crew_cluster.check_ins,
                            people: t('pinReview.crewPeople', { count: pin.crew_cluster.people }),
                          })
                        : t('pinReview.fromCrewNone')
                    }
                    separated
                  />
                  {pin.ghanapost_gps ? <Detail label={t('pinReview.ghanaPost')} value={pin.ghanapost_gps} separated figure /> : null}
                  {pin.accuracy_m !== null ? (
                    <Detail
                      label={t('pinReview.accuracy')}
                      value={pin.fix_count ? t('pinReview.accuracyFrom', { accuracy: pin.accuracy_m, count: pin.fix_count }) : t('pinReview.accuracyOnly', { accuracy: pin.accuracy_m })}
                      separated
                    />
                  ) : null}
                  {pin.nearest ? <Detail label={t('pinReview.nearest')} value={t('pinReview.nearestValue', { place: pin.nearest.name, distance: distance(t, pin.nearest.distance_m) })} separated /> : null}
                </View>
              </Block>
              {pin.status === 'proposed' ? (
                <Text variant="body" color="ink-secondary">
                  {t('pinReview.whatItDoes')}
                </Text>
              ) : null}
              {pin.status === 'proposed' && onReject ? (
                rejecting ? (
                  <View style={styles.block}>
                    <Input
                      label={t('pinReview.reasonLabel')}
                      value={reason}
                      onChangeText={(text) => {
                        setReason(text.slice(0, pinReasonMax));
                        setMissingReason(false);
                      }}
                      error={missingReason ? t('pinReview.reasonRequired') : undefined}
                      multiline
                    />
                    <Text variant="caption" color="ink-secondary">
                      {t('pinReview.reasonHint')}
                    </Text>
                    <Button
                      label={offline ? t('state.needsSignal') : t('pinReview.reject')}
                      onPress={() => {
                        if (reason.trim() === '') setMissingReason(true);
                        else onReject(reason.trim());
                      }}
                      disabled={offline}
                      loading={working === 'reject'}
                    />
                    <TextLink label={t('pinReview.keep')} onPress={() => setRejecting(false)} />
                  </View>
                ) : (
                  <TextLink label={t('pinReview.rejectOpen')} onPress={() => setRejecting(true)} />
                )
              ) : null}
              {view.status === 'ready' && view.error ? <FormError message={view.error} /> : null}
            </>
          ) : null}
        </View>
      </ScrollView>
      <Slab {...slab} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  block: { gap: spacing.md },
});
