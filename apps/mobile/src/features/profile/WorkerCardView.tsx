import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Block } from '@/components/Block';
import { Detail } from '@/components/Detail';
import { Portrait } from '@/components/Portrait';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import type { WorkerCard } from './worker-profile';

export type WorkerCardViewProps = {
  card: WorkerCard;
  /** A signed link to the card's portrait, once it has one and the link is ready. */
  portraitUri?: string;
  testID?: string;
};

/**
 * The worker's card as a verified organisation reads it (section 4.1): name, portrait, the place's
 * name, trades, approved skills, years, languages and track record. Nothing else is on the card, so
 * nothing else shows: no phone, no point, no documents, no expected rate.
 */
export function WorkerCardView({ card, portraitUri, testID }: WorkerCardViewProps) {
  const { t } = useTranslation();
  const name = card.fullName ?? t('profile.card.noName');
  const primary = card.trades.find((trade) => trade.primary);
  const others = card.trades.filter((trade) => !trade.primary);
  const skills = card.skills.map((skill) => (skill.nameKey ? t(skill.nameKey as 'skill.mason.blockLaying') : (skill.customName ?? '')));
  const languages = card.languages.map((language) => t(`profile.language.${language}`));
  return (
    <Block testID={testID}>
      <View style={styles.top}>
        {/* Initials come from the real name only, never from "No name yet" (/design-review, FINDING-012). */}
        <Portrait name={card.fullName ?? ''} photoUri={portraitUri} size="large" />
        <View style={styles.who}>
          <Text variant="title">{name}</Text>
          {card.areaLabel ? (
            <Text variant="body" color="ink-secondary">
              {card.areaLabel}
            </Text>
          ) : null}
          <Text variant="label">
            {card.completedContracts === 0 ? t('profile.card.new') : t('profile.card.completed', { count: card.completedContracts })}
          </Text>
        </View>
      </View>
      {primary ? <Detail label={t('profile.card.mainTrade')} value={t(primary.nameKey as 'trade.mason')} separated /> : null}
      {others.length > 0 ? <Detail label={t('profile.card.otherTrades')} value={others.map((trade) => t(trade.nameKey as 'trade.mason')).join(', ')} separated /> : null}
      {skills.length > 0 ? <Detail label={t('profile.card.skills')} value={skills.join(', ')} separated /> : null}
      {card.yearsExperience !== null ? <Detail label={t('profile.card.experience')} value={t('profile.card.years', { count: card.yearsExperience })} separated /> : null}
      {languages.length > 0 ? <Detail label={t('profile.card.languages')} value={languages.join(', ')} separated /> : null}
    </Block>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', gap: spacing.lg, paddingBottom: spacing.md },
  who: { flex: 1, gap: spacing.xs },
});
