import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { colors, spacing } from '@/theme/tokens';

export type EmployerStateScreenProps = {
  status: 'loading' | 'error';
  title: string;
  onRetry: () => void;
  onBack: () => void;
};

/** An employer screen while the employer loads, or when it couldn't, with Try again. */
export function EmployerStateScreen({ status, title, onRetry, onBack }: EmployerStateScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
      <ScreenTitle context={t('employer.profile.context')} title={title} back={{ label: t('employer.back'), onPress: onBack }} inPaddedContent />
      <View>
        {status === 'loading' ? (
          <RowSkeleton rows={4} accessibilityLabel={t('employer.loading')} />
        ) : (
          <EmptyState message={t('employer.loadFailed')} action={{ label: t('state.retry'), onPress: onRetry }} />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
});
