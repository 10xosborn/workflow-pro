import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { PlumbBob } from '@/components/PlumbBob';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab, type SlabProps } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, rounded, spacing } from '@/theme/tokens';

import type { SpotCamera } from './spot-camera';
import type { CameraBlock } from './spot-camera-flow';

// PLAN.md, section 14: the overlay shows at 35%, and at full strength while held.
const overlayAtRest = 0.35;

export type SpotCameraScreenProps = {
  view: SpotCamera;
  /** The live camera view; in the dev build, a sample site photo. */
  viewfinder: ReactNode;
  /** The reference photo drawn over the view, or nothing when none is saved on the phone. */
  reference: ReactNode | null;
  /** The photo just taken. */
  still: ReactNode;
  /** What went wrong with the last shot, such as the phone failing to save it. */
  notice?: string;
  // Each control shows only when it has something to do.
  onBack?: () => void;
  onTakePhoto?: () => void;
  onRetake?: () => void;
  onUsePhoto?: () => void;
  onChangeCaption?: (caption: string) => void;
  onOpenSettings?: () => void;
  /** With no check-in open: to the check-in. */
  onCheckIn?: () => void;
  /** With photo consent off: to the consent settings. */
  onOpenConsent?: () => void;
  /** When the spot couldn't load. */
  onRetry?: () => void;
  /**
   * `reference`: the site lead's reference photo for a spot (section 5.10): nothing to line up
   * with, and the shot goes to the client for approval.
   */
  mode?: 'spot' | 'reference';
};

const blockedLine = {
  'check-in-first': 'camera.checkInFirst',
  'check-in-ended': 'camera.checkInEnded',
  'consent-off': 'camera.consentOff',
  'spot-gone': 'camera.spotGone',
  'reference-waiting': 'camera.referenceWaiting',
} as const satisfies Record<CameraBlock, string>;

/**
 * The spot camera (DESIGN.md, SpotCamera): a faint overlay of the spot's reference photo, or the
 * worker's own last photo since it, so every day's photo is taken from the same place. A pushed
 * screen, so the slab has no tabs.
 */
export function SpotCameraScreen(props: SpotCameraScreenProps) {
  const { view, viewfinder, reference, still, notice, onBack, onTakePhoto, onRetake, onUsePhoto, onChangeCaption, onOpenSettings, onCheckIn, onOpenConsent, onRetry, mode = 'spot' } = props;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [holding, setHolding] = useState(false);
  const back = onBack ? { label: t('nav.backTo', { place: view.projectName }), onPress: onBack } : undefined;
  const fact = mode === 'reference' ? t('spotReference.fact', { spot: view.spotName }) : t('camera.slab', { spot: view.spotName, done: view.done, total: view.total });
  const useLabel = mode === 'reference' ? t('spotReference.send') : t('camera.use');

  const blockedAction =
    view.blocked === 'consent-off'
      ? onOpenConsent && { label: t('camera.turnOnPhotos'), onPress: onOpenConsent }
      : view.blocked === 'check-in-first' || view.blocked === 'check-in-ended'
        ? onCheckIn && { label: view.blocked === 'check-in-ended' ? t('camera.checkInAgain') : t('checkIn.title'), onPress: onCheckIn }
        : undefined;
  const slab: SlabProps =
    view.phase === 'captured'
      ? { fact, action: onUsePhoto ? { label: useLabel, onPress: onUsePhoto, loading: view.busy } : undefined }
      : view.phase === 'framing'
        ? // With the phone nearly full, no more photos: those waiting to send are kept (section 14).
          { fact, action: onTakePhoto && !view.storageLow ? { label: t('camera.take'), onPress: onTakePhoto, loading: view.busy } : undefined }
        : view.phase === 'blocked'
          ? { fact, action: blockedAction || undefined }
          : { fact };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={view.projectName} title={view.spotName} back={back} />
        <View style={styles.body}>
          {view.storageLow ? <Banner message={t('camera.storageLow')} /> : null}
          {notice ? <FormError message={notice} /> : null}
          {view.phase === 'blocked' && view.blocked ? (
            <EmptyState message={t(blockedLine[view.blocked])} />
          ) : view.phase === 'error' ? (
            <EmptyState message={t('camera.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
          ) : view.phase === 'camera-off' ? (
            <EmptyState
              message={t('camera.off')}
              action={onOpenSettings ? { label: t('camera.openSettings'), onPress: onOpenSettings } : undefined}
            />
          ) : view.phase === 'starting' ? (
            // The camera starts under the cover, so it's ready when the cover lifts.
            <View style={styles.frame}>
              {viewfinder}
              <View role="progressbar" aria-label={t('camera.starting')} aria-busy accessible style={[StyleSheet.absoluteFill, styles.starting]}>
                <PlumbBob tone="on-blue" size={64} />
                <Text variant="body-strong" color="white">
                  {t('camera.starting')}
                </Text>
              </View>
            </View>
          ) : view.phase === 'captured' ? (
            <>
              <View role="img" aria-label={t('camera.still', { spot: view.spotName })} accessible style={styles.frame}>
                {still}
              </View>
              {onChangeCaption ? <Input label={t('camera.captionLabel')} value={view.caption ?? ''} onChangeText={onChangeCaption} editable={!view.busy} /> : null}
              {/* Keeping the photo is the slab's action; retaking is the quieter choice. */}
              {onRetake ? <Button label={t('camera.retake')} onPress={onRetake} disabled={view.busy} /> : null}
            </>
          ) : (
            <>
              {view.reference === 'none' && mode === 'spot' ? <Banner message={t('camera.noReference')} /> : null}
              <Pressable
                onPressIn={() => setHolding(true)}
                onPressOut={() => setHolding(false)}
                role="img"
                aria-label={t('camera.view', { spot: view.spotName })}
                style={styles.frame}
              >
                {viewfinder}
                {reference && view.reference !== 'none' ? (
                  <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: holding ? 1 : overlayAtRest }]}>
                    {reference}
                  </View>
                ) : null}
              </Pressable>
              {view.reference !== 'none' && mode === 'spot' ? (
                <Text variant="caption" color="ink-secondary">
                  {view.reference === 'last-photo' ? t('camera.hintLastPhoto') : t('camera.hint')}
                </Text>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      <Slab {...slab} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.md },
  // A portrait frame, as the phone holds the camera, with the photo corners of DESIGN.md.
  frame: { width: '100%', aspectRatio: 3 / 4, borderRadius: rounded['photo-in-block'], overflow: 'hidden', backgroundColor: colors.ink },
  starting: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.ink },
});
