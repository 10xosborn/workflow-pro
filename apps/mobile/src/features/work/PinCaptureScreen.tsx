import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { Icon } from '@/components/Icon';
import { PlumbBob } from '@/components/PlumbBob';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab, type SlabProps } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { pinFixesNeeded, type PinProgress } from './pin-capture';

/** Why the pin can't be placed from this screen now. */
export type PinBlock = 'check-in-first' | 'proposed' | 'confirmed' | 'not-site-lead' | 'permission-off' | 'approximate';

export type PinCaptureView =
  | { status: 'loading'; projectName: string }
  | { status: 'error'; projectName: string }
  | { status: 'blocked'; projectName: string; block: PinBlock }
  | { status: 'ready'; projectName: string; progress: PinProgress; sending: boolean };

export type PinCaptureScreenProps = {
  view: PinCaptureView;
  offline?: boolean;
  /** What went wrong with the last proposal, such as the server's refusal. */
  notice?: string;
  onBack?: () => void;
  onPropose?: () => void;
  onTryAgain?: () => void;
  onOpenSettings?: () => void;
  onRetry?: () => void;
};

const blockLine = {
  'check-in-first': 'pin.checkInFirst',
  proposed: 'siteLead.pin.proposed',
  confirmed: 'siteLead.pin.confirmed',
  'not-site-lead': 'refusal.siteLeadRequired',
  'permission-off': 'checkIn.permissionOff',
  approximate: 'checkIn.approximate',
} as const satisfies Record<PinBlock, string>;

/**
 * Placing the site pin (section 5.10; DS-17): where to stand, and the readings as they come, "2 of
 * 3 good readings", until the pin settles and can be proposed. Proposing needs signal.
 */
export function PinCaptureScreen({ view, offline = false, notice, onBack, onPropose, onTryAgain, onOpenSettings, onRetry }: PinCaptureScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const back = onBack ? { label: view.projectName ? t('nav.backTo', { place: view.projectName }) : t('nav.back'), onPress: onBack } : undefined;
  const progress = view.status === 'ready' ? view.progress : undefined;
  const good = progress === undefined || progress.kind === 'mocked' ? 0 : progress.kind === 'ready' ? Math.min(progress.fixes, pinFixesNeeded) : progress.good;

  let slab: SlabProps = { fact: t('pin.notYet') };
  if (view.status === 'blocked' && (view.block === 'permission-off' || view.block === 'approximate') && onOpenSettings) {
    slab = { fact: t('pin.notYet'), action: { label: t('checkIn.openPhoneSettings'), onPress: onOpenSettings } };
  } else if (progress?.kind === 'ready' && onPropose) {
    slab = {
      fact: t('pin.notYet'),
      action: offline ? { label: t('state.needsSignal'), onPress: onPropose, disabled: true } : { label: t('pin.propose'), onPress: onPropose, loading: view.status === 'ready' && view.sending },
    };
  } else if ((progress?.kind === 'failed' || progress?.kind === 'mocked') && onTryAgain) {
    slab = { fact: t('pin.notYet'), action: { label: t('pin.tryAgain'), onPress: onTryAgain } };
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={view.projectName} title={t('pin.title')} back={back} />
        <View style={styles.body}>
          {offline ? <Banner message={t('pin.offline')} /> : null}
          {notice ? <FormError message={notice} /> : null}
          {view.status === 'loading' ? (
            <RowSkeleton rows={2} accessibilityLabel={t('pin.loading')} />
          ) : view.status === 'error' ? (
            <EmptyState message={t('pin.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
          ) : view.status === 'blocked' ? (
            <Block>
              <Text variant="body-strong">{t(blockLine[view.block])}</Text>
            </Block>
          ) : (
            <Block>
              <View style={styles.reading}>
                <PlumbBob settled={progress?.kind === 'ready'} />
                <View style={styles.words}>
                  <Text variant="body-strong">{t('pin.stand')}</Text>
                  <Text variant="body" color="ink-secondary">
                    {t('pin.standDetail')}
                  </Text>
                </View>
              </View>
              {/* The good readings as they come: a mark for each of the 3 needed. Once ready, the
                  "Ready" line counts every good reading, so the marks go without their own count. */}
              <View style={styles.marks} role="progressbar" aria-label={t('pin.readings', { good, needed: pinFixesNeeded })}>
                {Array.from({ length: pinFixesNeeded }, (_, index) => (
                  <Icon key={index} name={index < good ? 'check-circle' : 'circle'} tone={index < good ? 'blue' : 'ink-secondary'} size={26} />
                ))}
                {progress?.kind === 'ready' ? null : <Text variant="body-strong">{t('pin.readings', { good, needed: pinFixesNeeded })}</Text>}
              </View>
              {progress?.kind === 'looking' ? (
                <Text variant="caption" color="ink-secondary">
                  {progress.latest === null ? t('pin.waiting') : t('pin.latest', { accuracy: progress.latest })}
                </Text>
              ) : progress?.kind === 'ready' ? (
                <View style={styles.words}>
                  <Text variant="body">{t('pin.ready', { accuracy: progress.accuracy, fixes: progress.fixes })}</Text>
                  {progress.looking ? (
                    <Text variant="caption" color="ink-secondary">
                      {t('pin.stillLooking')}
                    </Text>
                  ) : null}
                </View>
              ) : progress?.kind === 'failed' ? (
                <FormError message={t('pin.failed')} />
              ) : progress?.kind === 'mocked' ? (
                <FormError message={t('pin.mocked')} />
              ) : null}
            </Block>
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
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  reading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1, gap: spacing.xs },
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: spacing.md },
});
