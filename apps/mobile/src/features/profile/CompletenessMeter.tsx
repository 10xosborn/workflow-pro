import type { MeterField } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

export type CompletenessMeterProps = { filled: number; total: number; missing: MeterField[]; testID?: string };

/**
 * How complete the profile is (section 9.5: fields filled ÷ fields available), as the database
 * counts it: "9 of 13 filled", a block for each field, and what to add next, never a number the
 * app made up.
 */
export function CompletenessMeter({ filled, total, missing, testID }: CompletenessMeterProps) {
  const { t } = useTranslation();
  const named = missing.map((field) => t(`profile.missing.${field}`));
  const next =
    named.length === 0
      ? t('profile.meter.full')
      : named.length === 1
        ? t('profile.meter.addOne', { first: named[0] })
        : named.length === 2
          ? t('profile.meter.addTwo', { first: named[0], second: named[1] })
          : t('profile.meter.addMore', { first: named[0], second: named[1], count: named.length - 2 });
  return (
    <View style={styles.meter} testID={testID}>
      <Text variant="body-strong">{t('profile.meter.filled', { filled, total })}</Text>
      <View style={styles.bar} aria-hidden>
        {Array.from({ length: total }, (_, index) => (
          <View key={index} style={[styles.segment, index < filled ? styles.on : styles.off]} />
        ))}
      </View>
      <Text variant="body" color="ink-secondary">
        {next}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  meter: { gap: spacing.sm },
  bar: { flexDirection: 'row', gap: 3 },
  segment: { flex: 1, height: 10, borderRadius: 2 },
  on: { backgroundColor: colors.blue },
  off: { backgroundColor: colors['blue-50'] },
});
