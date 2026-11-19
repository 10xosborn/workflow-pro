import { formatGhs } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenError } from '@/components/ScreenError';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab } from '@/components/Slab';
import { StatusPill, type StatusPillProps } from '@/components/StatusPill';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { dayParts, setupFact, type CrewRow, type CrewStatus, type ProjectSetup, type ProjectSetupView, type SetupFact } from './project-setup';

export type ProjectSetupScreenProps = {
  view: ProjectSetupView;
  tabs: TabItem[];
  offline?: boolean;
  onRetry?: () => void;
  onChangeDetails?: () => void;
};

/**
 * The client's project while it's set up (P2 build sheet, step 3; PLAN.md section 14's setup
 * sequence): the details they gave, and the crew WorkFlow Pro's admin records, each with where
 * they've got to. The client waits on others here, so the slab shows a fact and no orange action.
 */
export function ProjectSetupScreen({ view, tabs, offline = false, onRetry, onChangeDetails }: ProjectSetupScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const title = view.status === 'ready' ? view.project.name : (view.name ?? t('project.context'));

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={t('project.context')} title={title} />
        {view.status === 'loading' ? <RowSkeleton rows={4} accessibilityLabel={t('project.loading')} /> : null}
        {view.status === 'error' && onRetry ? <ScreenError onRetry={onRetry} /> : null}
        {view.status === 'ready' ? <Ready project={view.project} offline={offline} onChangeDetails={onChangeDetails} /> : null}
      </ScrollView>
      <Slab fact={view.status === 'ready' ? factLine(t, setupFact(view.project)) : undefined} tabs={tabs} />
    </View>
  );
}

function Ready({ project, offline, onChangeDetails }: { project: ProjectSetup; offline: boolean; onChangeDetails?: () => void }) {
  const { t } = useTranslation();
  const days = dayParts(project.days);
  return (
    <>
      {offline ? <Banner message={t('failure.needsSignal')} testID="project-setup-offline" /> : null}
      {project.pilot ? <Banner message={t('project.pilotNotice')} testID="project-pilot-notice" /> : null}

      <Section title={t('project.setup.detailsHeading')}>
        <Block>
          <Detail label={t('project.setup.area')} value={project.area ? t('project.form.areaChosen', project.area) : t('project.setup.noArea')} />
          {project.ghanaPost ? <Detail label={t('project.setup.ghanaPost')} value={project.ghanaPost} separated /> : null}
          {project.address ? <Detail label={t('project.setup.address')} value={project.address} separated /> : null}
          <Detail
            label={t('project.setup.days')}
            value={
              days.kind === 'range'
                ? t('project.setup.dayRange', { from: t(`weekday.short.${days.from}`), to: t(`weekday.short.${days.to}`) })
                : days.days.map((day) => t(`weekday.short.${day}`)).join(', ')
            }
            separated
          />
          <Detail label={t('project.setup.hours')} value={t('project.setup.hoursValue', { start: project.start, end: project.end })} separated />
          {onChangeDetails && !offline ? <TextLink label={t('project.setup.change')} onPress={onChangeDetails} testID="project-change-details" /> : null}
        </Block>
      </Section>

      <Section title={t('project.setup.crewHeading')}>
        {project.crew.length === 0 ? (
          <EmptyState message={t('project.setup.noCrew')} testID="project-no-crew" />
        ) : (
          <Block>
            {project.crew.map((row, index) => (
              <CrewLine key={row.id} row={row} separated={index > 0} />
            ))}
          </Block>
        )}
      </Section>
    </>
  );
}

function Detail({ label, value, separated }: { label: string; value: string; separated?: boolean }) {
  return (
    <View style={[styles.detail, separated && styles.separated]}>
      <Text variant="caption" color="ink-secondary">
        {label}
      </Text>
      <Text variant="body">{value}</Text>
    </View>
  );
}

const pills: Record<CrewStatus, Omit<StatusPillProps, 'label' | 'testID'> & { label: 'project.crew.invited' | 'project.crew.joined' | 'project.crew.somethingWrong' | 'project.crew.withdrawn' | 'project.crew.ranOut' }> = {
  invited: { tone: 'in-review', icon: 'hourglass', label: 'project.crew.invited' },
  joined: { tone: 'neutral', icon: 'check-circle', label: 'project.crew.joined' },
  something_wrong: { tone: 'error', icon: 'warning-circle', label: 'project.crew.somethingWrong' },
  withdrawn: { tone: 'neutral', icon: 'x-circle', label: 'project.crew.withdrawn' },
  ran_out: { tone: 'neutral', icon: 'hourglass', label: 'project.crew.ranOut' },
};

function CrewLine({ row, separated }: { row: CrewRow; separated: boolean }) {
  const { t } = useTranslation();
  const pill = pills[row.status];
  const trade = t(`trade.${row.trade}`);
  const money = formatGhs(row.pay.pesewas);
  return (
    <View style={[styles.crew, separated && styles.separated]} testID={`crew-${row.id}`}>
      {/* The status sits on the name's line, so the pay line below keeps the full width. */}
      <View style={styles.crewTop}>
        <Text variant="body-strong" style={styles.grow}>
          {row.name}
        </Text>
        <StatusPill tone={pill.tone} icon={pill.icon} label={t(pill.label)} testID={`crew-${row.id}-status`} />
      </View>
      <Text variant="body" color="ink-secondary">
        {row.pay.basis === 'daily' ? t('project.setup.payDaily', { trade, money }) : t('project.setup.payWeekly', { trade, money })}
      </Text>
    </View>
  );
}

function factLine(t: TFunction, fact: SetupFact): string {
  switch (fact.kind) {
    case 'setting-up':
      return t('project.slab.settingUp');
    case 'waiting-for-crew':
      return t('project.slab.waitingForCrew');
    case 'waiting-to-join':
      return t('project.slab.waitingToJoin');
    case 'joined':
      return t('project.slab.joinedOf', { joined: fact.joined, total: fact.total });
    case 'all-joined':
      return t('project.slab.allJoined');
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  detail: { gap: 2, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.line },
  crew: { gap: spacing.xs, minHeight: 64, justifyContent: 'center', paddingVertical: spacing.sm },
  crewTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
});
