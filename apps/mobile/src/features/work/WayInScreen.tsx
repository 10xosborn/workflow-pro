import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { TextLink } from '@/components/Button';
import { CheckRow } from '@/components/CheckRow';
import { FormError } from '@/components/FormError';
import { Icon } from '@/components/Icon';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab } from '@/components/Slab';
import { Text } from '@/components/Text';
import type { CaptureConsent } from '@/features/account/consents';
import { documentsAreDrafts } from '@/features/account/legal';
import { colors, spacing } from '@/theme/tokens';

import type { WayInStep } from './way-in';

export type WayInScreenProps = {
  step: WayInStep;
  projectName: string;
  offline?: boolean;
  /** Giving consent, or waiting for the phone's prompt. */
  working?: boolean;
  error?: string;
  onBack?: () => void;
  /** The consent step's answer: location, and photos if ticked. */
  onAgree?: (consents: CaptureConsent[]) => void;
  /** An explainer's "Continue", which brings up the phone's prompt. */
  onContinue?: () => void;
  onOpenPrivacy?: () => void;
};

/**
 * Before the first check-in (section 14, the crew's way in; DS-14). The consent step says in plain
 * words what the site record keeps, and asks for each separately: location is needed to check in,
 * photos can wait. Each explainer says what the phone is about to ask and what to choose, before it
 * asks. A pushed screen, so no tabs; the slab holds the one way on.
 */
export function WayInScreen({ step, projectName, offline = false, working = false, error, onBack, onAgree, onContinue, onOpenPrivacy }: WayInScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [ticked, setTicked] = useState<Record<CaptureConsent, boolean>>({ location: false, photos: false });
  const back = onBack ? { label: t('nav.backTo', { place: projectName }), onPress: onBack } : undefined;

  if (step === 'consent') {
    const agree = () => onAgree?.(ticked.photos ? ['location', 'photos'] : ['location']);
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
          <ScreenTitle context={projectName} title={t('wayIn.title')} back={back} />
          <View style={styles.body}>
            {offline ? <Banner message={t('wayIn.offline')} /> : null}
            {documentsAreDrafts ? <Banner message={t('consents.draft')} /> : null}
            <Text variant="body">{t('wayIn.intro')}</Text>
            {(['location', 'photos'] as const).map((consent) => (
              <Block key={consent}>
                <View style={styles.block}>
                  <Text variant="body-strong">{t(`consents.${consent}.heading`)}</Text>
                  <Text variant="body">{t(`consents.${consent}.body`)}</Text>
                  <CheckRow
                    label={consent === 'location' ? t('wayIn.agreeLocation') : t('wayIn.agreePhotos')}
                    checked={ticked[consent]}
                    onPress={() => setTicked((now) => ({ ...now, [consent]: !now[consent] }))}
                  />
                </View>
              </Block>
            ))}
            <Text variant="body" color="ink-secondary">
              {t('wayIn.changeLater')}
            </Text>
            {onOpenPrivacy ? <TextLink label={t('legal.privacy.title')} onPress={onOpenPrivacy} /> : null}
            {error ? <FormError message={error} /> : null}
          </View>
        </ScrollView>
        <Slab
          action={
            onAgree
              ? offline
                ? { label: t('state.needsSignal'), onPress: agree, disabled: true }
                : { label: t('wayIn.continue'), onPress: agree, disabled: !ticked.location, loading: working }
              : undefined
          }
        />
      </View>
    );
  }

  const kind = step === 'location' ? 'location' : 'camera';
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={projectName} title={t(`wayIn.${kind}.title`)} back={back} />
        <View style={styles.body}>
          <Block>
            <View style={styles.block}>
              <View style={styles.heading}>
                <Icon name={kind === 'location' ? 'map-pin' : 'camera'} size={26} />
                <Text variant="body" style={styles.grow}>
                  {t(`wayIn.${kind}.body`)}
                </Text>
              </View>
              {kind === 'location' ? <Text variant="body-strong">{t('wayIn.location.precise')}</Text> : null}
            </View>
          </Block>
          {error ? <FormError message={error} /> : null}
        </View>
      </ScrollView>
      <Slab action={onContinue ? { label: t('wayIn.continue'), onPress: onContinue, loading: working } : undefined} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  block: { gap: spacing.md },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  grow: { flex: 1 },
});
