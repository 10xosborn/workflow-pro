import { formatGhs } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/tokens';

import { Money } from './Money';
import { Text } from './Text';

export type PayRateProps = {
  /** A day rate, a weekly wage or a monthly expectation, in whole pesewas. */
  pay: { basis: 'daily' | 'weekly' | 'monthly'; pesewas: number };
  testID?: string;
};

/**
 * Pay set as money (DESIGN.md, Money): the amount in Barlow figures, "GHS 450", with what it's for
 * beside it in words, "a week". A screen reader hears the two as one phrase, "GHS 450 a week".
 */
export function PayRate({ pay, testID }: PayRateProps) {
  const { t } = useTranslation();
  const spoken = t(`pay.${pay.basis}`, { money: formatGhs(pay.pesewas) });
  const unit = ({ daily: 'pay.unitDaily', weekly: 'pay.unitWeekly', monthly: 'pay.unitMonthly' } as const)[pay.basis];
  return (
    <View accessible aria-label={spoken} style={styles.rate} testID={testID}>
      <Money pesewas={pay.pesewas} />
      <Text variant="body">{t(unit)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // The words sit on the figure's baseline; at large text sizes they wrap under it, never cut.
  rate: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
});
