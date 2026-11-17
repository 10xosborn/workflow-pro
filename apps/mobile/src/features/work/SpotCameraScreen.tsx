import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PlumbBob } from '@/components/PlumbBob';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab, type SlabProps } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, rounded, spacing } from '@/theme/tokens';

import type { SpotCamera } from './spot-camera';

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
  // Each control shows only when it has something to do.
  onBack?: () => void;
  onTakePhoto?: () => void;
  onRetake?: () => void;
  onUsePhoto?: () => void;
  onOpenSettings?: () => void;
};

/**
 * The spot camera (DESIGN.md, SpotCamera): a faint overlay of the spot's reference photo, or the
 * worker's own last photo since it, so every day's photo is taken from the same place. A pushed
 * screen, so the slab has no tabs.
 */
export function SpotCameraScreen({ view, viewfinder, reference, still, onBack, onTakePhoto, onRetake, onUsePhoto, onOpenSettings }: SpotCameraScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [holding, setHolding] = useState(false);
  const back = onBack ? { label: t('nav.backTo', { place: view.projectName }), onPress: onBack } : undefined;
  const fact = t('camera.slab', { spot: view.spotName, done: view.done, total: view.total });

  const slab: SlabProps =
    view.phase === 'captured'
      ? { fact, action: onUsePhoto ? { label: t('camera.use'), onPress: onUsePhoto } : undefined }
      : view.phase === 'framing'
        ? { fact, action: onTakePhoto ? { label: t('camera.take'), onPress: onTakePhoto } : undefined }
        : { fact };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={view.projectName} title={view.spotName} back={back} />
        <View style={styles.body}>
          {view.storageLow ? <Banner message={t('camera.storageLow')} /> : null}
          {view.phase === 'camera-off' ? (
            <EmptyState
              message={t('camera.off')}
              action={onOpenSettings ? { label: t('camera.openSettings'), onPress: onOpenSettings } : undefined}
            />
          ) : view.phase === 'starting' ? (
            <View role="progressbar" aria-label={t('camera.starting')} aria-busy accessible style={[styles.frame, styles.starting]}>
              <PlumbBob tone="on-blue" size={64} />
              <Text variant="body-strong" color="white">
                {t('camera.starting')}
              </Text>
            </View>
          ) : view.phase === 'captured' ? (
            <>
              <View role="img" aria-label={t('camera.still', { spot: view.spotName })} accessible style={styles.frame}>
                {still}
              </View>
              {/* Keeping the photo is the slab's action; retaking is the quieter choice. */}
              {onRetake ? <Button label={t('camera.retake')} onPress={onRetake} /> : null}
            </>
          ) : (
            <>
              {view.reference === 'none' ? <Banner message={t('camera.noReference')} /> : null}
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
              {view.reference !== 'none' ? (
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
  starting: { alignItems: 'center', justifyContent: 'center', gap: spacing.md },
});
