import { formatGhanaTime } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab } from '@/components/Slab';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { workSlab, type Engagement, type MyWorkView } from './my-work';
import { plannedFact } from './work-fact';

export type MyWorkScreenProps = {
  view: MyWorkView;
  tabs: TabItem[];
  offline?: boolean;
  /**
   * One sentence about what the worker just did, such as "Sent. WorkFlow Pro has your note.", or
   * why terms they answered have gone from the screen.
   */
  notice?: string;
  onRetry?: () => void;
  onOpen?: (contractId: string) => void;
};

/**
 * The worker's My work tab when it isn't one contract (PLAN.md section 14: one active contract
 * opens on it, several on My work): each engagement with when its work happens, or, before the
 * first, one sentence and a way to look again. Offline, the saved list stays readable and says
 * when it was saved (DESIGN.md, States).
 */
export function MyWorkScreen({ view, tabs, offline = false, notice, onRetry, onOpen }: MyWorkScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const savedAt = view.status === 'ready' ? view.offlineSince : undefined;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle title={t('work.context')} />
        <View style={styles.body}>
          {notice ? <Banner message={notice} testID="work-notice" /> : null}
          {savedAt ? (
            <Banner message={t('state.offline', { time: formatGhanaTime(new Date(savedAt)) })} testID="work-offline" />
          ) : offline ? (
            <Banner message={t('failure.needsSignal')} testID="work-offline" />
          ) : null}
          {view.status === 'loading' ? <RowSkeleton rows={2} accessibilityLabel={t('work.loading')} /> : null}
          {view.status === 'error' ? (
            <EmptyState message={t('work.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} testID="work-error" />
          ) : null}
          {view.status === 'ready' && view.engagements.length === 0 ? (
            <EmptyState message={t('work.list.empty')} action={onRetry ? { label: t('work.list.checkAgain'), onPress: onRetry } : undefined} testID="work-empty" />
          ) : null}
          {view.status === 'ready'
            ? view.engagements.map((engagement) => <EngagementRow key={engagement.contractId} engagement={engagement} now={view.now} onOpen={onOpen} />)
            : null}
        </View>
      </ScrollView>
      <Slab fact={view.status === 'ready' && view.engagements.length > 1 ? t('work.list.slab', { count: view.engagements.length }) : undefined} tabs={tabs} />
    </View>
  );
}

function EngagementRow({ engagement, now, onOpen }: { engagement: Engagement; now: string; onOpen?: (contractId: string) => void }) {
  const { t } = useTranslation();
  const trade = t(`trade.${engagement.trade}`);
  return (
    <Block onPress={onOpen && (() => onOpen(engagement.contractId))} accessibilityLabel={engagement.projectName} testID={`work-${engagement.contractId}`}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text variant="body-strong">{engagement.projectName}</Text>
          <Text variant="body" color="ink-secondary">
            {engagement.clientName === null ? trade : t('work.subtitle', { trade, client: engagement.clientName })}
          </Text>
          <Text variant="caption" color="ink-secondary">
            {plannedFact(t, workSlab(engagement, new Date(now)))}
          </Text>
        </View>
        <Icon name="arrow-right" />
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.md },
  // DESIGN.md, Layout: worker-facing rows are at least 64 high.
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64 },
  grow: { flex: 1, gap: 2 },
});
