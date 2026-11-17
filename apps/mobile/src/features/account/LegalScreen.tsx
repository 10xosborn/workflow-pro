import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { DocumentKind } from './account';
import { documents, documentsAreDrafts } from './legal';

export type LegalScreenProps = {
  kind: DocumentKind;
  onBack: () => void;
};

/** The terms of use or the privacy notice, read in the app. It works without signal: the text ships with the app. */
export function LegalScreen({ kind, onBack }: LegalScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const document = documents[kind];
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle title={t(document.title)} back={{ label: t('nav.back'), onPress: onBack }} />
        <View style={styles.body}>
          {documentsAreDrafts ? <Banner message={t('legal.draft')} /> : null}
          {document.sections.map(([heading, body]) => (
            <View key={heading} style={styles.section}>
              <Text variant="body-strong" role="heading">
                {t(heading)}
              </Text>
              <Text variant="body">{t(body)}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl + spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xl },
  section: { gap: spacing.sm },
});
