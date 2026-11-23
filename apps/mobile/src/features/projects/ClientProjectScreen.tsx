import { formatGhanaDay, formatGhanaTime } from '@workflow-pro/shared';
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

import type { ClientProjectView, DayRow, ItemRef, OnSitePerson, PaymentRecord, ProjectOverview, SlabState, SpotPhoto } from './client-project';
import { paymentFact } from './payment-fact';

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
  onRecordPayment?: (paymentItemId: string) => void;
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
          timeLine={dayLine(t, project, now)}
        />
        <View style={styles.body}>
          {offline ? <Banner message={t('state.offline', { time: time(offlineSince) })} /> : null}
          {project.pilot ? <Banner message={t('project.pilotNotice')} /> : null}
          <OnSite people={project.onSite} lastWorkingDay={project.day?.kind === 'last-working-day'} />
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
    case 'pin-proposed':
      return { fact: slab.name ? t('project.slab.pinProposed', { name: slab.name }) : t('project.slab.pinProposedUnnamed'), ...action(t('project.slab.checkPin')) };
    case 'spot-proposed':
      return {
        fact: slab.name ? t('project.slab.spotProposed', { name: slab.name, spot: slab.spot }) : t('project.slab.spotProposedUnnamed', { spot: slab.spot }),
        ...action(t('project.slab.checkSpot')),
      };
    case 'up-to-date':
      return { fact: t('project.slab.upToDate', { count: slab.onSite }) };
    case 'waiting-for-crew':
      // The client waits on someone else, so there's no orange action.
      return { fact: t('project.slab.waitingForCrew') };
  }
}

// The title's line (DS-8): today, with Ghana time against the client's own; the last working day
// until today's working hours start; or, today with nobody in yet, when work starts.
function dayLine(t: TFunction, project: ProjectOverview, now: Date): string {
  const shown = project.day;
  if (shown?.kind === 'last-working-day') return t('project.lastWorkingDay', { day: formatGhanaDay(new Date(`${shown.date}T12:00:00Z`)) });
  if (shown?.startsAt) return t('project.workStarts', { time: shown.startsAt, timeLine: timeLine(t, project.viewerZone, now) });
  return t('project.dayLine', { day: formatGhanaDay(now), timeLine: timeLine(t, project.viewerZone, now) });
}

// DESIGN.md, Typography: rows switch from side by side to stacked above 1.3 times text size.
function useStackedRows(): boolean {
  return useWindowDimensions().fontScale > 1.3;
}

function OnSite({ people, lastWorkingDay }: { people: OnSitePerson[]; lastWorkingDay: boolean }) {
  const { t } = useTranslation();
  return (
    <Section title={lastWorkingDay ? t('project.onSite.headingLastDay') : t('project.onSite.heading')}>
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
  const trade = person.siteLead ? t('project.onSite.tradeLead', { trade: t(`trade.${person.trade}`) }) : t(`trade.${person.trade}`);
  const { status } = person;
  const detail =
    (status.kind === 'in' || status.kind === 'checked-out') && status.metres !== undefined && status.accuracy !== undefined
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
        {status.kind === 'not-scheduled' ? t('project.onSite.notScheduled') : t('project.onSite.notInYet')}
      </Text>
    );
  // Marks without a hold read as section 14 words them, under the name.
  const marks = (person.marks ?? []).map((mark) => (
    <StatusPill key={mark} tone="neutral" icon="warning-circle" label={mark === 'far-from-site' ? t('project.onSite.farFromSite') : t('project.onSite.outsideHours')} />
  ));
  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <Portrait name={person.name} />
      <View style={styles.rowWords}>
        <Text variant="body-strong">{person.name}</Text>
        <Text variant="caption" color="ink-secondary">
          {detail}
        </Text>
        {marks.length > 0 ? <View style={styles.marks}>{marks}</View> : null}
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
      {project.photos.length === 0 && (project.missing ?? []).length === 0 ? (
        <EmptyState message={t('project.photos.none')} />
      ) : (
        project.photos.map((photo) => (
          <EvidencePhoto
            key={photo.spotId}
            title={photo.spotName}
            strip={stripOf(t, photo)}
            image={renderPhoto(photo.spotId)}
            status={
              photo.status === 'sending'
                ? { tone: 'neutral', label: t('project.photos.sending') }
                : photo.status === 'being-checked'
                  ? { tone: 'in-review', label: t('project.photos.beingChecked') }
                  : photo.status === 'doesnt-count'
                    ? { tone: 'neutral', label: t('project.photos.doesntCount') }
                    : undefined
            }
            onPress={onOpenSpot ? () => onOpenSpot(photo.spotId) : undefined}
            accessibilityLabel={onOpenSpot ? t('project.photos.open', { spot: photo.spotName }) : undefined}
          />
        ))
      )}
      {(project.missing ?? []).length > 0 ? (
        <Block>
          {(project.missing ?? []).map((spot, index) => (
            <View key={spot.spotId} style={[styles.row, index > 0 && styles.rowLine]}>
              <Text variant="body-strong" style={styles.rowWords}>
                {spot.spotName}
              </Text>
              <Text variant="caption">{t('project.photos.noPhoto')}</Text>
            </View>
          ))}
        </Block>
      ) : null}
    </Section>
  );
}

// The proof strip (section 14; DS-9) names the check-in its place comes from, with the pin as it
// stood: confirmed, proposed, placed by hand, moved since, or none yet.
function stripOf(t: TFunction, photo: SpotPhoto): string {
  const base = { day: day(photo.takenAt), time: time(photo.takenAt), name: photo.by, checkIn: time(photo.checkInAt) };
  const measured = photo.metres !== undefined && photo.accuracy !== undefined ? { metres: photo.metres, accuracy: photo.accuracy } : undefined;
  if (photo.pin === 'none' || measured === undefined) return t('project.photos.stripNoPin', base);
  if (photo.pinMovedOn) return t('project.photos.stripMoved', { ...base, ...measured, moved: day(`${photo.pinMovedOn}T12:00:00Z`) });
  if (photo.pin === 'proposed') return t('project.photos.stripProposed', { ...base, ...measured });
  if (photo.pin === 'by-hand') return t('project.photos.stripByHand', { ...base, ...measured });
  return t('project.photos.strip', { ...base, ...measured });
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

function Payments({ payments, onRecord }: { payments: PaymentRecord[]; onRecord?: (paymentItemId: string) => void }) {
  const { t } = useTranslation();
  if (payments.length === 0) return null;
  return (
    <Section title={t('project.payments.heading')}>
      {payments.map((payment) => (
        <Block key={payment.id}>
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
          {onRecord ? <TextLink label={t('project.payments.record')} onPress={() => onRecord(payment.id)} /> : null}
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
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
});
