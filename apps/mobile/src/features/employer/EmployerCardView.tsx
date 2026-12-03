import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Block } from '@/components/Block';
import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { Portrait } from '@/components/Portrait';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

/** What any signed-in person may see of an employer (section 4.1's `org_cards`). */
export type EmployerCard = {
  orgId: string;
  type: 'company' | 'individual';
  /** The company's own name, or the individual's from their profile; null while they have none. */
  name: string | null;
  /** The logo's public link, for a company that added one. */
  logoUri?: string;
  /** Kraphtsmen's team approved the required documents (combined slice 1's verification rule). */
  verified: boolean;
  /** The town and region, such as "Kasoa, Central"; null before the employer gives one. */
  areaLabel: string | null;
};

export type EmployerCardViewProps = {
  card: EmployerCard;
  testID?: string;
};

/**
 * The employer's card (combined slice 1, step 5): name, logo or portrait, company or individual, the
 * area and the verified tick, as workers will see it on a job and an offer. Nothing else is on the
 * card, so nothing else shows: no registration or TIN numbers, no documents, no team.
 */
export function EmployerCardView({ card, testID }: EmployerCardViewProps) {
  const { t } = useTranslation();
  return (
    <Block testID={testID}>
      <View style={styles.top}>
        {card.type === 'company' ? <Logo uri={card.logoUri} size="large" /> : <Portrait name={card.name ?? ''} size="large" />}
        <View style={styles.who}>
          <Text variant="title">{card.name ?? t('employer.card.noName')}</Text>
          <Text variant="label" color="ink-secondary">
            {t(card.type === 'company' ? 'employer.card.company' : 'employer.card.individual')}
          </Text>
          {card.areaLabel ? (
            <Text variant="body" color="ink-secondary">
              {card.areaLabel}
            </Text>
          ) : null}
          {card.verified ? (
            <View style={styles.verified} testID={testID && `${testID}-verified`}>
              <Icon name="seal-check" tone="blue" />
              <Text variant="body-strong" color="blue">
                {t('employer.card.verified')}
              </Text>
            </View>
          ) : (
            <Text variant="body" color="ink-secondary" testID={testID && `${testID}-not-verified`}>
              {t('employer.card.notVerified')}
            </Text>
          )}
        </View>
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', gap: spacing.lg },
  who: { flex: 1, gap: spacing.xs },
  verified: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
});
