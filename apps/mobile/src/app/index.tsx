import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { fixturesMode } from '@/lib/app-env';
import { colors } from '@/theme/tokens';

export default function Index() {
  const { t } = useTranslation();
  // `npm run web:fixtures` opens a dev build on the state pages: every screen in each state.
  if (fixturesMode) return <Redirect href="/__states" />;
  return (
    <View style={styles.screen}>
      <Text variant="title">{t('app.name')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
});
