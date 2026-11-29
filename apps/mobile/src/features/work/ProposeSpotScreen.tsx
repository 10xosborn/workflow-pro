import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Input } from '@/components/Input';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

/** The longest spot name the server keeps. */
export const spotNameMax = 60;

export type ProposeSpotScreenProps = {
  projectName: string;
  name: string;
  /** What's wrong with the name, such as one already in use on the project. */
  error?: string;
  offline?: boolean;
  onChangeName: (name: string) => void;
  onContinue: () => void;
  onBack: () => void;
};

/**
 * Proposing a photo spot, before its reference photo (section 5.10): the spot's name, which the
 * crew sees on the camera every day. Proposing needs signal, so offline it waits.
 */
export function ProposeSpotScreen({ projectName, name, error, offline = false, onChangeName, onContinue, onBack }: ProposeSpotScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const tooLong = name.trim().length > spotNameMax;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle context={projectName} title={t('proposeSpot.title')} back={{ label: projectName ? t('nav.backTo', { place: projectName }) : t('nav.back'), onPress: onBack }} />
        <View style={styles.body}>
          {offline ? <Banner message={t('proposeSpot.offline')} /> : null}
          <Text variant="body">{t('proposeSpot.hint')}</Text>
          <Input
            label={t('proposeSpot.nameLabel')}
            value={name}
            onChangeText={onChangeName}
            error={tooLong ? t('proposeSpot.nameTooLong') : error}
            autoCapitalize="sentences"
            returnKeyType="next"
          />
        </View>
      </ScrollView>
      <Slab
        action={
          offline
            ? { label: t('state.needsSignal'), onPress: onContinue, disabled: true }
            : { label: t('proposeSpot.takeReference'), onPress: onContinue, disabled: name.trim() === '' || tooLong }
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
});
