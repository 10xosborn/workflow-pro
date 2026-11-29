import { formatGhanaDay, formatGhanaTime } from '@workflow-pro/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab, type SlabProps } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, rounded, spacing } from '@/theme/tokens';

import { pinReasonMax } from './pin-review';
import type { SpotDecision, SpotReview } from './spot-review';

export type SpotReviewView =
  | { status: 'loading'; projectName: string }
  | { status: 'error'; projectName: string }
  /** The spot isn't one waiting or live any more: decided elsewhere, or retired. */
  | { status: 'gone'; projectName: string }
  | { status: 'ready'; projectName: string; spot: SpotReview; working: SpotDecision['kind'] | null; error?: string };

export type SpotReviewScreenProps = {
  view: SpotReviewView;
  offline?: boolean;
  /** A reference photo, drawn full width; null while it loads. */
  renderPhoto: (path: string | null, photoId: string) => ReactNode;
  onBack: () => void;
  onDecide?: (decision: SpotDecision) => void;
  onRetry?: () => void;
};

/** The reason the client gives, which the site lead sees: needed to reject a spot or a reference, or to retire a spot. */
function ReasonForm({ label, button, working, offline, onSend, onCancel }: { label: string; button: string; working: boolean; offline: boolean; onSend: (reason: string) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  return (
    <View style={styles.block}>
      <Input
        label={label}
        value={reason}
        onChangeText={(text) => {
          setReason(text.slice(0, pinReasonMax));
          setMissing(false);
        }}
        error={missing ? t('spotReview.reasonRequired') : undefined}
        multiline
      />
      <Button
        label={offline ? t('state.needsSignal') : button}
        onPress={() => (reason.trim() === '' ? setMissing(true) : onSend(reason.trim()))}
        disabled={offline}
        loading={working}
      />
      <TextLink label={t('spotReview.keepDeciding')} onPress={onCancel} />
    </View>
  );
}

/**
 * A photo spot as the client decides on it (section 5.10): a proposed spot with its reference photo
 * to approve or reject; a live spot's new reference to take or decline, which re-bases the spot; or
 * a live spot to retire. Each needs signal (DS-11); rejecting and retiring need a reason.
 */
export function SpotReviewScreen({ view, offline = false, renderPhoto, onBack, onDecide, onRetry }: SpotReviewScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [reasonFor, setReasonFor] = useState<'reject-spot' | 'reject-reference' | 'retire' | null>(null);
  const back = { label: view.projectName ? t('nav.backTo', { place: view.projectName }) : t('nav.back'), onPress: onBack };
  const spot = view.status === 'ready' ? view.spot : undefined;
  const working = view.status === 'ready' ? view.working : null;
  const waiting = spot?.waiting ?? null;
  // Each photo carries its proof strip, as evidence photos do everywhere (DESIGN.md, Components).
  const waitingStrip = waiting
    ? waiting.taken_by
      ? t('spotReview.strip', { name: waiting.taken_by, day: formatGhanaDay(new Date(waiting.device_at)), time: formatGhanaTime(new Date(waiting.device_at)) })
      : t('spotReview.stripUnnamed', { day: formatGhanaDay(new Date(waiting.device_at)), time: formatGhanaTime(new Date(waiting.device_at)) })
    : undefined;
  const currentStrip = spot?.current?.valid_from ? t('spotReview.stripCurrent', { day: formatGhanaDay(new Date(spot.current.valid_from)) }) : undefined;

  // The slab holds the one approval the screen is for; rejecting and retiring are quieter choices.
  let slab: SlabProps = {};
  const approve = spot?.status === 'proposed' && waiting ? 'approve-spot' : spot?.status === 'live' && waiting ? 'approve-reference' : null;
  if (approve && onDecide && reasonFor === null) {
    const label = approve === 'approve-spot' ? t('spotReview.approveSpot') : t('spotReview.approveReference');
    slab = {
      action: offline ? { label: t('state.needsSignal'), onPress: () => onDecide({ kind: approve }), disabled: true } : { label, onPress: () => onDecide({ kind: approve }), loading: working === approve },
    };
  } else if (spot?.status === 'live' && !waiting) {
    slab = { fact: t('spotReview.liveFact') };
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle context={view.projectName} title={spot?.name ?? t('spotReview.title')} back={back} />
        <View style={styles.body}>
          {offline ? <Banner message={t('spotReview.offline')} /> : null}
          {view.status === 'loading' ? (
            <RowSkeleton rows={3} accessibilityLabel={t('spotReview.loading')} />
          ) : view.status === 'error' ? (
            <EmptyState message={t('spotReview.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
          ) : view.status === 'gone' ? (
            <EmptyState message={t('spotReview.gone')} />
          ) : spot ? (
            <>
              {waiting ? (
                <Section title={spot.status === 'proposed' ? t('spotReview.proposedHeading') : t('spotReview.newReferenceHeading')}>
                  <Block>
                    <View style={styles.photo} role="img" aria-label={t('spotReview.photoOf', { spot: spot.name })}>
                      {renderPhoto(waiting.path, waiting.photo_id)}
                    </View>
                    {waitingStrip ? (
                      <Text variant="caption" color="ink-secondary" style={styles.strip}>
                        {waitingStrip}
                      </Text>
                    ) : null}
                  </Block>
                </Section>
              ) : spot.status === 'proposed' ? (
                <EmptyState message={t('spotReview.photoOnItsWay')} />
              ) : null}
              {spot.current ? (
                <Section title={t('spotReview.currentHeading')}>
                  <Block>
                    <View style={styles.photo} role="img" aria-label={t('spotReview.currentOf', { spot: spot.name })}>
                      {renderPhoto(spot.current.path, spot.current.photo_id)}
                    </View>
                    {currentStrip ? (
                      <Text variant="caption" color="ink-secondary" style={styles.strip}>
                        {currentStrip}
                      </Text>
                    ) : null}
                  </Block>
                </Section>
              ) : null}
              <Text variant="body" color="ink-secondary">
                {spot.status === 'proposed' ? t('spotReview.whatApprovingDoes') : waiting ? t('spotReview.whatRebasingDoes') : t('spotReview.whatRetiringDoes')}
              </Text>
              {onDecide ? (
                <Block>
                  {reasonFor !== null ? (
                    <ReasonForm
                      label={reasonFor === 'retire' ? t('spotReview.retireReason') : t('spotReview.rejectReason')}
                      button={reasonFor === 'retire' ? t('spotReview.retire') : reasonFor === 'reject-spot' ? t('spotReview.rejectSpot') : t('spotReview.rejectReference')}
                      working={working === reasonFor}
                      offline={offline}
                      onSend={(reason) => onDecide({ kind: reasonFor, reason })}
                      onCancel={() => setReasonFor(null)}
                    />
                  ) : spot.status === 'proposed' ? (
                    // A proposed spot can be turned down with or without its photo, so one whose photo never
                    // arrives doesn't stay waiting for good.
                    <TextLink label={t('spotReview.rejectSpotOpen')} onPress={() => setReasonFor('reject-spot')} />
                  ) : waiting ? (
                    <TextLink label={t('spotReview.rejectReferenceOpen')} onPress={() => setReasonFor('reject-reference')} />
                  ) : (
                    <TextLink label={t('spotReview.retireOpen')} onPress={() => setReasonFor('retire')} />
                  )}
                </Block>
              ) : null}
              {view.error ? <FormError message={view.error} /> : null}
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
  // A portrait frame, as the phone held the camera, with the photo corners of DESIGN.md.
  photo: { width: '100%', aspectRatio: 3 / 4, borderRadius: rounded['photo-in-block'], overflow: 'hidden', backgroundColor: colors.ink },
  strip: { marginTop: spacing.md },
});
