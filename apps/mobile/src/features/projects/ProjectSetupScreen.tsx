import { formatGhanaTime, type CrewStatus } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { TextLink } from '@/components/Button';
import { Detail } from '@/components/Detail';
import { EmptyState } from '@/components/EmptyState';
import { PayRate } from '@/components/PayRate';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenError } from '@/components/ScreenError';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab, type SlabProps } from '@/components/Slab';
import { StatusPill, type StatusPillProps } from '@/components/StatusPill';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { workingDaysLine } from '@/lib/working-days';
import { colors, spacing } from '@/theme/tokens';

import { areaLine } from './area';
import type { SiteSetupStep } from './project-overview';
import { setupFact, type CrewRow, type ProjectSetup, type ProjectSetupView, type SetupFact } from './project-setup';

export type ProjectSetupScreenProps = {
  view: ProjectSetupView;
  /** The project's tab; none when it stands in behind a pushed screen, such as the edit form while it loads. */
  tabs?: TabItem[];
  offline?: boolean;
  onRetry?: () => void;
  onChangeDetails?: () => void;
  /**
   * The site record's setup, once someone has joined (P3): the step it's at, and the site lead's
   * name. The slab's action opens what waits for the client: naming the site lead, the pin, a spot.
   */
  site?: { step: SiteSetupStep; lead: string | null };
  onSlabAction?: () => void;
  onChangeSiteLead?: () => void;
};

/**
 * The client's project while it's set up (P2 build sheet, step 3; PLAN.md section 14's setup
 * sequence): the details they gave, and the crew Kraphtsmen's admin records, each with where
 * they've got to. The client waits on others here, so the slab shows a fact and no orange action.
 * Offline, the saved copy stays readable and says when it was saved (DESIGN.md, States).
 */
export function ProjectSetupScreen({ view, tabs, offline = false, onRetry, onChangeDetails, site, onSlabAction, onChangeSiteLead }: ProjectSetupScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const title = view.status === 'ready' ? view.project.name : (view.name ?? t('project.context'));
  const savedAt = view.status === 'ready' ? view.offlineSince : undefined;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={t('project.context')} title={title} inPaddedContent />
        {savedAt ? (
          <Banner message={t('state.offline', { time: formatGhanaTime(new Date(savedAt)) })} testID="project-setup-offline" />
        ) : offline ? (
          <Banner message={t('failure.needsSignal')} testID="project-setup-offline" />
        ) : null}
        {view.status === 'loading' ? <RowSkeleton rows={4} accessibilityLabel={t('project.loading')} /> : null}
        {view.status === 'error' && onRetry ? <ScreenError onRetry={onRetry} /> : null}
        {view.status === 'ready' ? (
          <Ready project={view.project} offline={offline} onChangeDetails={onChangeDetails} site={crewJoined(view.project) ? site : undefined} onChangeSiteLead={onChangeSiteLead} />
        ) : null}
      </ScrollView>
      <Slab {...(view.status === 'ready' ? slabFor(t, view.project, offline, site, onSlabAction) : {})} tabs={tabs} />
    </View>
  );
}

type ReadyProps = Pick<ProjectSetupScreenProps, 'onChangeDetails' | 'site' | 'onChangeSiteLead'> & { project: ProjectSetup; offline: boolean };

function Ready({ project, offline, onChangeDetails, site, onChangeSiteLead }: ReadyProps) {
  const { t } = useTranslation();
  return (
    <>
      {project.pilot ? <Banner message={t('project.pilotNotice')} testID="project-pilot-notice" /> : null}

      {site ? (
        <Section title={t('project.siteLead.heading')}>
          <Block>
            <Text variant="body-strong">{site.lead ? t('project.siteLead.is', { name: site.lead }) : t('project.siteLead.none')}</Text>
            <Text variant="body" color="ink-secondary">
              {t('project.siteLead.what')}
            </Text>
            {/* While naming the site lead is the next step, it's the slab's one action; after that, the section holds the quiet way to change one, or name one again. */}
            {onChangeSiteLead && !offline && site.step.kind !== 'name-site-lead' ? (
              <TextLink label={site.lead ? t('project.siteLead.change') : t('project.slab.nameSiteLeadAction')} onPress={onChangeSiteLead} />
            ) : null}
          </Block>
        </Section>
      ) : null}

      <Section title={t('project.setup.detailsHeading')}>
        <Block>
          <Detail label={t('project.setup.area')} value={project.area ? areaLine(t, project.area) : t('project.setup.noArea')} />
          {project.ghanaPost ? <Detail label={t('project.setup.ghanaPost')} value={project.ghanaPost} separated figure /> : null}
          {project.address ? <Detail label={t('project.setup.address')} value={project.address} separated /> : null}
          <Detail label={t('project.setup.days')} value={workingDaysLine(t, project.days)} separated />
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

type PillLabel = 'project.crew.invited' | 'project.crew.joined' | 'project.crew.ended' | 'project.crew.somethingWrong' | 'project.crew.withdrawn' | 'project.crew.ranOut';

const pills: Record<CrewStatus, Omit<StatusPillProps, 'label' | 'testID'> & { label: PillLabel }> = {
  invited: { tone: 'in-review', icon: 'hourglass', label: 'project.crew.invited' },
  joined: { tone: 'neutral', icon: 'check-circle', label: 'project.crew.joined' },
  ended: { tone: 'neutral', icon: 'check-square', label: 'project.crew.ended' },
  something_wrong: { tone: 'error', icon: 'warning-circle', label: 'project.crew.somethingWrong' },
  withdrawn: { tone: 'neutral', icon: 'x-circle', label: 'project.crew.withdrawn' },
  ran_out: { tone: 'neutral', icon: 'hourglass', label: 'project.crew.ranOut' },
};

function CrewLine({ row, separated }: { row: CrewRow; separated: boolean }) {
  const { t } = useTranslation();
  const pill = pills[row.status];
  return (
    <View style={[styles.crew, separated && styles.separated]} testID={`crew-${row.id}`}>
      {/* The status sits on the name's line, so the trade and the pay below keep the full width. */}
      <View style={styles.crewTop}>
        <Text variant="body-strong" style={styles.grow}>
          {row.name}
        </Text>
        <StatusPill tone={pill.tone} icon={pill.icon} label={t(pill.label)} testID={`crew-${row.id}-status`} />
      </View>
      <View style={styles.crewWork}>
        <Text variant="body" color="ink-secondary" style={styles.grow}>
          {t(`trade.${row.trade}`)}
        </Text>
        <PayRate pay={row.pay} testID={`crew-${row.id}-pay`} />
      </View>
      {/* A record the admin made again later is history; the person's newer record is further down. */}
      {row.superseded ? (
        <Text variant="caption" color="ink-secondary" testID={`crew-${row.id}-recorded-again`}>
          {t('project.crew.recordedAgain')}
        </Text>
      ) : null}
    </View>
  );
}

/** Someone has joined, so the site record's setup can start (P3). */
const crewJoined = (project: Pick<ProjectSetup, 'pilot' | 'crew'>) => {
  const fact = setupFact(project);
  return fact.kind === 'joined' || fact.kind === 'all-joined';
};

// The slab while the project is set up: P2's fact about the crew until someone has joined, then the
// site record's step. Naming the site lead, checking the pin and checking a spot are the client's
// to do, so they get the orange action; they need signal (DS-11). Waiting on the site lead is a fact.
function slabFor(t: TFunction, project: ProjectSetup, offline: boolean, site: ProjectSetupScreenProps['site'], onPress?: () => void): Omit<SlabProps, 'tabs'> {
  if (site === undefined || !crewJoined(project) || site.step.kind === 'done') return { fact: factLine(t, setupFact(project)) };
  const step = site.step;
  const action = (label: string): Pick<SlabProps, 'action'> =>
    onPress === undefined ? {} : { action: offline ? { label: t('state.needsSignal'), onPress, disabled: true } : { label, onPress } };
  const name = site.lead;
  switch (step.kind) {
    case 'name-site-lead':
      return { fact: t('project.slab.nameSiteLead'), ...action(t('project.slab.nameSiteLeadAction')) };
    case 'pin-proposed':
      return {
        fact: name ? t('project.slab.pinProposed', { name }) : t('project.slab.pinProposedUnnamed'),
        ...action(t('project.slab.checkPin')),
      };
    case 'spot-proposed':
      return {
        fact: name ? t('project.slab.spotProposed', { name, spot: step.spot }) : t('project.slab.spotProposedUnnamed', { spot: step.spot }),
        ...action(t('project.slab.checkSpot')),
      };
    case 'waiting-for-pin':
      return { fact: name ? t('project.slab.waitingForPin', { name }) : t('project.slab.waitingForPinUnnamed') };
    case 'waiting-for-spots':
      return { fact: name ? t('project.slab.waitingForSpots', { name }) : t('project.slab.waitingForSpotsUnnamed') };
    case 'waiting-for-check-in':
      return { fact: t('project.slab.waitingForCheckIn') };
  }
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
  separated: { borderTopWidth: 1, borderTopColor: colors.line },
  crew: { gap: spacing.xs, minHeight: 64, justifyContent: 'center', paddingVertical: spacing.sm },
  crewTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // The trade and the pay share a baseline; a long trade name wraps rather than pushing the pay off.
  crewWork: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.md },
  grow: { flex: 1 },
});
