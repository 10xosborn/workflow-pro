import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme/tokens';

import { EmptyState } from './EmptyState';

export type ScreenErrorProps = { onRetry: () => void };

/**
 * What shows when a screen throws while it draws, instead of a blank app (CLAUDE.md: every screen
 * has an error state): one plain sentence and a way to try again. The error itself is never shown.
 */
export function ScreenError({ onRetry }: ScreenErrorProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.lg }]}>
      <EmptyState message={t('state.crashed')} action={{ label: t('state.retry'), onPress: onRetry }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page, paddingHorizontal: spacing.lg },
});
