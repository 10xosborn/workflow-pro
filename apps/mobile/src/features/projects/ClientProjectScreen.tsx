import { formatGhanaDay, formatGhanaTime, formatGhs } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { EvidencePhoto } from '@/components/EvidencePhoto';
import { Money } from '@/components/Money';
import { Portrait } from '@/components/Portrait';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab, type SlabProps } from '@/components/Slab';
import { StatusPill } from '@/components/StatusPill';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { timeLine } from '@/lib/time-line';
import { colors, spacing } from '@/theme/tokens';

import type { ClientProjectView, DayRow, ItemRef, OnSitePerson, PaymentRecord, ProjectOverview, SlabState } from './client-project';

const day = (iso: string) => formatGhanaDay(new Date(iso));
const time = (iso: string) => formatGhanaTime(new Date(iso));

export type ClientProjectScreenProps = {
  view: ClientProjectView;
  tabs: TabItem[];
  /** The photo for a spot, drawn full width. */
  renderPhoto: (spotId: string) => ReactNode;
  // Each control shows only when it has something to do: no screen has a dead button.
  onSlabAction?: () => void;
  onOpenSpot?: (spotId: string) => void;
  onReviewWeek?: (weekId: string) => void;
  onRecordPayment?: (contractId: string) => void;
  onRetry?: () => void;
};

/**
 * The client's project screen (PLAN.md, section 14): the title with the time line, the pilot
 * banner, who's on site, photos by spot, what waits for the client, this week's days, issues,
 * then the payments recorded outside the app. The slab holds the one thing to do next.
 */
export function ClientProjectScreen(props: ClientProjectScreenProps) {
  const { view, tabs, onRetry } = props;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  if (view.status !== 'ready') {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
          <ScreenTitle context={t('project.context')} title={view.name} />
          <View style={styles.body}>
            {view.status === 'loading' ? (
              <RowSkeleton rows={4} portrait accessibilityLabel={t('project.loading')} />
            ) : (
              <EmptyState message={t('project.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
            )}
          </View>
        </ScrollView>
        <Slab tabs={tabs} />
      </View>
    );
  }

  const { project, offlineSince } = view;
  const offline = offlineSince !== undefined;
  const now = new Date(project.now);
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle
          context={t('project.context')}
          title={project.name}
          timeLine={t('project.dayLine', { day: formatGhanaDay(now), timeLine: timeLine(t, project.viewerZone, now) })}
        />
        <View style={styles.body}>
          {offline ? <Banner message={t('state.offline', { time: time(offlineSince) })} /> : null}
          {project.pilot ? <Banner message={t('project.pilotNotice')} /> : null}
          <OnSite people={project.onSite} />
          <Photos {...props} project={project} />
          <Waiting project={project} onReviewWeek={props.onReviewWeek} />
          <Days days={project.days} />
          <Issues project={project} />
          <Payments payments={project.payments} onRecord={offline ? undefined : props.onRecordPayment} />
        </View>
      </ScrollView>
      <Slab {...slabFor(t, project.slab, offline, props.onSlabAction)} tabs={tabs} />
    </View>
  );
}

function slabFor(t: TFunction, slab: SlabState, offline: boolean, onPress?: () => void): Omit<SlabProps, 'tabs'> {
  // Approving and recording a payment need signal: offline, the button says so (section 14).
  const action = (label: string): Pick<SlabProps, 'action'> =>
    onPress === undefined ? {} : { action: offline ? { label: t('state.needsSignal'), onPress, disabled: true } : { label, onPress } };
  switch (slab.kind) {
    case 'item-waiting':
      return slab.item.kind === 'milestone'
        ? {
            fact: t('project.slab.waitedMilestone', { name: slab.name, count: slab.days, number: slab.item.number }),
            ...action(t('project.slab.reviewMilestone', { name: slab.name, number: slab.item.number })),
          }
        : {
            fact: t('project.slab.waitedWeek', { name: slab.name, count: slab.days, day: day(slab.item.endsOn) }),
            ...action(t('project.slab.reviewWeek', { name: slab.name, day: day(slab.item.endsOn) })),
          };
    case 'record-payment':
      return {
        fact:
          slab.item.kind === 'milestone'
            ? t('project.slab.approvedMilestone', { name: slab.name, number: slab.item.number })
            : t('project.slab.approvedWeek', { name: slab.name, day: day(slab.item.endsOn) }),
        ...action(t('project.slab.record')),
      };
    case 'up-to-date':
      return { fact: t('project.slab.upToDate', { count: slab.onSite }) };
    case 'waiting-for-crew':
      // The client waits on someone else, so there's no orange action.
      return { fact: t('project.slab.waitingForCrew') };
  }
}

// DESIGN.md, Typography: rows switch from side by side to stacked above 1.3 times text size.
function useStackedRows(): boolean {
  return useWindowDimensions().fontScale > 1.3;
}

function OnSite({ people }: { people: OnSitePerson[] }) {
  const { t } = useTranslation();
  return (
    <Section title={t('project.onSite.heading')}>
      {people.length === 0 ? (
        <EmptyState message={t('project.onSite.noCrew')} />
      ) : (
        <Block>
          {people.map((person, index) => (
            <OnSiteRow key={person.id} person={person} first={index === 0} />
          ))}
        </Block>
      )}
    </Section>
  );
}

function OnSiteRow({ person, first }: { person: OnSitePerson; first: boolean }) {
  const { t } = useTranslation();
  const stacked = useStackedRows();
  const trade = t(`trade.${person.trade}`);
  const { status } = person;
  const detail =
    status.kind === 'in' || status.kind === 'checked-out'
      ? t('project.onSite.detail', { trade, metres: status.metres, accuracy: status.accuracy })
      : trade;
  const state =
    status.kind === 'in' ? (
      <Text variant="label">{t('project.onSite.inSince', { time: time(status.since) })}</Text>
    ) : status.kind === 'checked-out' ? (
      <Text variant="caption" color="ink-secondary">
        {t('project.onSite.checkedOut', { time: time(status.at) })}
      </Text>
    ) : status.kind === 'being-checked' ? (
      <StatusPill tone="in-review" icon="hourglass" label={t('project.onSite.beingChecked')} />
    ) : (
      <Text variant="caption" color="ink-secondary">
        {t('project.onSite.notInYet')}
      </Text>
    );
  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <Portrait name={person.name} />
      <View style={styles.rowWords}>
        <Text variant="body-strong">{person.name}</Text>
        <Text variant="caption" color="ink-secondary">
          {detail}
        </Text>
        {stacked ? state : null}
      </View>
      {stacked ? null : state}
    </View>
  );
}

function Photos({ project, renderPhoto, onOpenSpot }: ClientProjectScreenProps & { project: ProjectOverview }) {
  const { t } = useTranslation();
  return (
    <Section title={t('project.photos.heading')}>
      {project.photos.length === 0 ? (
        <EmptyState message={t('project.photos.none')} />
      ) : (
        project.photos.map((photo) => (
          <EvidencePhoto
            key={photo.spotId}
            title={photo.spotName}
            strip={t('project.photos.strip', {
              day: day(photo.takenAt),
              time: time(photo.takenAt),
              name: photo.by,
              checkIn: time(photo.checkInAt),
              metres: photo.metres,
              accuracy: photo.accuracy,
            })}
            image={renderPhoto(photo.spotId)}
            status={
              photo.status === 'sending'
                ? { tone: 'neutral', label: t('project.photos.sending') }
                : photo.status === 'being-checked'
                  ? { tone: 'in-review', label: t('project.photos.beingChecked') }
                  : undefined
            }
            onPress={onOpenSpot ? () => onOpenSpot(photo.spotId) : undefined}
            accessibilityLabel={onOpenSpot ? t('project.photos.open', { spot: photo.spotName }) : undefined}
          />
        ))
      )}
    </Section>
  );
}

function Waiting({ project, onReviewWeek }: { project: ProjectOverview; onReviewWeek?: (weekId: string) => void }) {
  const { t } = useTranslation();
  if (project.waiting.length === 0) return null;
  return (
    <Section title={t('project.waiting.heading')}>
      {project.waiting.map((week) => (
        <Block key={week.id}>
          <Text variant="body-strong">{t('project.waiting.week', { day: day(week.endsOn), name: week.name })}</Text>
          <Text variant="caption" color="ink-secondary">
            {t('project.waiting.daysCounted', { count: week.counted })}
          </Text>
          {week.held > 0 ? (
            <Text variant="caption" color="ink-secondary">
              {t('project.waiting.daysHeld', { count: week.held })}
            </Text>
          ) : null}
          {onReviewWeek ? (
            <View style={styles.blockAction}>
              <Button size="small" label={t('project.waiting.reviewWeek')} onPress={() => onReviewWeek(week.id)} />
            </View>
          ) : null}
        </Block>
      ))}
    </Section>
  );
}

function Days({ days }: { days: DayRow[] }) {
  const { t } = useTranslation();
  if (days.length === 0) return null;
  return (
    <Section title={t('project.days.heading')}>
      <Block>
        {days.map((entry, index) => (
          <View key={entry.date} style={[styles.row, index > 0 && styles.rowLine]}>
            <Text variant="body-strong" style={styles.rowWords}>
              {day(entry.date)}
            </Text>
            {entry.kind === 'held' ? (
              <StatusPill tone="in-review" icon="hourglass" label={t('project.days.held')} />
            ) : entry.kind === 'no-check-in' ? (
              <Text variant="caption">{t('project.days.noCheckIn')}</Text>
            ) : (
              <Text variant="caption" color="ink-secondary">
                {t('project.days.photographed', { photographed: entry.photographed, total: entry.total })}
              </Text>
            )}
          </View>
        ))}
      </Block>
    </Section>
  );
}

function Issues({ project }: { project: ProjectOverview }) {
  const { t } = useTranslation();
  if (project.issues.length === 0) return null;
  return (
    <Section title={t('project.issues.heading')}>
      {project.issues.map((issue) => (
        <Block key={issue.id}>
          <View style={styles.spread}>
            <Text variant="body-strong" style={styles.rowWords}>
              {issue.title}
            </Text>
            <StatusPill tone="neutral" icon="warning-circle" label={t('project.issues.open')} />
          </View>
          <Text variant="caption" color="ink-secondary">
            {t('project.issues.reported', { name: issue.by, time: time(issue.at) })}
          </Text>
        </Block>
      ))}
    </Section>
  );
}

function itemTitle(t: TFunction, name: string, item: ItemRef): string {
  return item.kind === 'milestone'
    ? t('project.payments.milestone', { name, number: item.number })
    : t('project.payments.week', { name, day: day(item.endsOn) });
}

function paymentFact(t: TFunction, payment: PaymentRecord): string {
  if (payment.recorded === 0) return t('project.payments.nothing');
  if (payment.recorded >= payment.agreed && payment.confirmed >= payment.agreed) return t('project.payments.full');
  return t('project.payments.partial', {
    recorded: formatGhs(payment.recorded),
    agreed: formatGhs(payment.agreed),
    confirmed: formatGhs(payment.confirmed),
  });
}

function Payments({ payments, onRecord }: { payments: PaymentRecord[]; onRecord?: (contractId: string) => void }) {
  const { t } = useTranslation();
  if (payments.length === 0) return null;
  return (
    <Section title={t('project.payments.heading')}>
      {payments.map((payment) => (
        <Block key={payment.contractId}>
          <View style={styles.spread}>
            <Text variant="body-strong" style={styles.rowWords}>
              {itemTitle(t, payment.name, payment.item)}
            </Text>
            <View style={styles.agreed}>
              <Text variant="caption" color="ink-secondary">
                {t('project.payments.agreed')}
              </Text>
              <Money pesewas={payment.agreed} />
            </View>
          </View>
          <Text variant="body">{paymentFact(t, payment)}</Text>
          {onRecord ? <TextLink label={t('project.payments.record')} onPress={() => onRecord(payment.contractId)} /> : null}
        </Block>
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingVertical: spacing.sm },
  // Rows inside a block may use 1 px separators (DESIGN.md, Layout).
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowWords: { flex: 1, gap: 2 },
  spread: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginBottom: spacing.xs },
  agreed: { alignItems: 'flex-end' },
  blockAction: { marginTop: spacing.md },
});
