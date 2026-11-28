import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { ChoiceBlock } from '@/components/ChoiceBlock';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { TradeKey } from './client-project';

export type SiteLeadCandidate = { contractId: string; name: string | null; trade: TradeKey; current: boolean };

export type SiteLeadView =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; projectName: string; crew: SiteLeadCandidate[]; saving: boolean; error?: string };

export type SiteLeadScreenProps = {
  view: SiteLeadView;
  /** The crew member picked on this screen; none until one is. */
  chosen: string | null;
  offline?: boolean;
  onChoose: (contractId: string) => void;
  onSave: () => void;
  onBack: () => void;
  onRetry?: () => void;
};

/**
 * The site-lead setting (SR-17): the client names one of the crew on an active contract. The site
 * lead places the pin and proposes the photo spots on site. Naming one needs signal (DS-11).
 */
export function SiteLeadScreen({ view, chosen, offline = false, onChoose, onSave, onBack, onRetry }: SiteLeadScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const projectName = view.status === 'ready' ? view.projectName : '';
  const nameOf = (candidate: SiteLeadCandidate) => candidate.name ?? t('project.crew.unnamed');
  const picked = view.status === 'ready' ? view.crew.find((candidate) => candidate.contractId === chosen) : undefined;
  const changes = picked !== undefined && !picked.current;
  const current = view.status === 'ready' ? view.crew.find((candidate) => candidate.current) : undefined;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={projectName} title={t('siteLeadSetting.title')} back={{ label: projectName ? t('nav.backTo', { place: projectName }) : t('nav.back'), onPress: onBack }} />
        <View style={styles.body}>
          {offline ? <Banner message={t('siteLeadSetting.offline')} /> : null}
          {view.status === 'loading' ? (
            <RowSkeleton rows={3} accessibilityLabel={t('siteLeadSetting.loading')} />
          ) : view.status === 'error' ? (
            <EmptyState message={t('siteLeadSetting.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
          ) : view.crew.length === 0 ? (
            <EmptyState message={t('siteLeadSetting.noCrew')} />
          ) : (
            <>
              <Text variant="body">{t('siteLeadSetting.intro')}</Text>
              <View role="radiogroup" aria-label={t('siteLeadSetting.title')} style={styles.choices}>
                {view.crew.map((candidate) => (
                  <ChoiceBlock
                    key={candidate.contractId}
                    title={nameOf(candidate)}
                    detail={candidate.current ? t('siteLeadSetting.currentTrade', { trade: t(`trade.${candidate.trade}`) }) : t(`trade.${candidate.trade}`)}
                    selected={candidate.contractId === (chosen ?? view.crew.find((crew) => crew.current)?.contractId)}
                    onPress={() => onChoose(candidate.contractId)}
                  />
                ))}
              </View>
              {view.error ? <FormError message={view.error} /> : null}
            </>
          )}
        </View>
      </ScrollView>
      {/* The slab's one fact is who leads the site now; the action names who it will be. */}
      <Slab
        fact={view.status !== 'ready' ? undefined : current ? t('project.siteLead.is', { name: nameOf(current) }) : t('project.siteLead.none')}
        action={
          view.status !== 'ready' || picked === undefined
            ? undefined
            : offline
              ? { label: t('state.needsSignal'), onPress: onSave, disabled: true }
              : { label: t('siteLeadSetting.make', { name: nameOf(picked) }), onPress: onSave, disabled: !changes, loading: view.saving }
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  choices: { gap: spacing.md },
});
