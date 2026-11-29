import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab } from '@/components/Slab';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { CaptureConsent, Consents } from './consents';
import { documentsAreDrafts } from './legal';

export type ConsentsView =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      consents: Consents;
      /** The consent being turned on or off. */
      changing?: CaptureConsent;
      /** What went wrong with the last change, and which consent it was. */
      failed?: { consent: CaptureConsent; message: string };
    };

export type ConsentsScreenProps = {
  view: ConsentsView;
  offline?: boolean;
  onBack: () => void;
  onRetry?: () => void;
  onTurnOn?: (consent: CaptureConsent) => void;
  onTurnOff?: (consent: CaptureConsent) => void;
  onOpenPrivacy?: () => void;
};

const order: readonly CaptureConsent[] = ['location', 'photos'];

/**
 * Location and photo consent (section 14's `settings/consents.tsx`; SR-39), reached from the
 * Account screen: each in plain words, on or off, with the way to change it. Turning one off asks
 * first, and says what it stops and who is told; turning one on again is a single tap.
 */
export function ConsentsScreen({ view, offline = false, onBack, onRetry, onTurnOn, onTurnOff, onOpenPrivacy }: ConsentsScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle title={t('consents.title')} back={{ label: t('nav.back'), onPress: onBack }} />
        <View style={styles.body}>
          {offline ? <Banner message={t('consents.offline')} /> : null}
          {documentsAreDrafts ? <Banner message={t('consents.draft')} /> : null}
          {view.status === 'loading' ? (
            <RowSkeleton rows={2} accessibilityLabel={t('consents.loading')} />
          ) : view.status === 'error' ? (
            <EmptyState message={t('consents.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
          ) : (
            <>
              {order.map((consent) => (
                <ConsentBlock
                  // A new block once it turns on or off, so a question asked before doesn't linger.
                  key={`${consent}-${view.consents[consent].on}`}
                  consent={consent}
                  on={view.consents[consent].on}
                  changing={view.changing === consent}
                  locked={offline || (view.changing !== undefined && view.changing !== consent)}
                  failure={view.failed?.consent === consent ? view.failed.message : undefined}
                  onTurnOn={onTurnOn}
                  onTurnOff={onTurnOff}
                />
              ))}
              <View style={styles.footer}>
                <Text variant="body" color="ink-secondary">
                  {t('consents.recordStays')}
                </Text>
                {onOpenPrivacy ? <TextLink label={t('legal.privacy.title')} onPress={onOpenPrivacy} /> : null}
              </View>
            </>
          )}
        </View>
      </ScrollView>
      {/* Every screen carries the slab with its one fact; a pushed screen carries it without tabs (DESIGN.md, Layout). */}
      <Slab fact={view.status === 'ready' ? consentsFact(t, view.consents) : undefined} />
    </View>
  );
}

// One whole sentence for each combination, never assembled from pieces (DESIGN.md, Copy Voice).
function consentsFact(t: TFunction, consents: Consents): string {
  if (consents.location.on) return consents.photos.on ? t('consents.slab.bothOn') : t('consents.slab.locationOnly');
  return consents.photos.on ? t('consents.slab.photosOnly') : t('consents.slab.bothOff');
}

type ConsentBlockProps = {
  consent: CaptureConsent;
  on: boolean;
  changing: boolean;
  /** Offline, or while the other consent changes. */
  locked: boolean;
  failure?: string;
  onTurnOn?: (consent: CaptureConsent) => void;
  onTurnOff?: (consent: CaptureConsent) => void;
};

function ConsentBlock({ consent, on, changing, locked, failure, onTurnOn, onTurnOff }: ConsentBlockProps) {
  const { t } = useTranslation();
  // Turning off asks first; the question closes once the answer is in or the worker keeps it on.
  const [asking, setAsking] = useState(false);
  const question = asking && on;
  return (
    <Block>
      <View style={styles.block}>
        <View style={styles.heading}>
          <Text variant="body-strong" style={styles.grow}>
            {t(`consents.${consent}.heading`)}
          </Text>
          <StatusPill tone="neutral" icon={on ? 'check-circle' : 'circle'} label={on ? t('consents.on') : t('consents.off')} />
        </View>
        <Text variant="body">{t(`consents.${consent}.body`)}</Text>
        {!on ? (
          <Text variant="body" color="ink-secondary">
            {t(`consents.${consent}.whileOff`)}
          </Text>
        ) : null}
        {question ? (
          <View style={styles.question}>
            <Text variant="body-strong">{t(`consents.${consent}.confirm`)}</Text>
            <Button size="small" label={t('consents.turnOff')} onPress={() => onTurnOff?.(consent)} loading={changing} disabled={locked} />
            <TextLink label={t('consents.keepOn')} onPress={() => setAsking(false)} />
          </View>
        ) : on ? (
          onTurnOff ? (
            <Button size="small" label={t('consents.turnOff')} onPress={() => setAsking(true)} disabled={locked} />
          ) : null
        ) : onTurnOn ? (
          <Button size="small" label={t('consents.turnOn')} onPress={() => onTurnOn(consent)} loading={changing} disabled={locked} />
        ) : null}
        {failure ? <FormError message={failure} /> : null}
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl + spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.lg },
  block: { gap: spacing.md },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  question: { gap: spacing.md },
  footer: { gap: spacing.sm },
});
