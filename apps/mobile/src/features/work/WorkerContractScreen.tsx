import { formatGhanaDay, formatGhanaTime, formatGhs } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { MasonsLine } from '@/components/MasonsLine';
import { Money } from '@/components/Money';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab, type SlabProps } from '@/components/Slab';
import { StatusPill } from '@/components/StatusPill';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { TermsBlock } from './TermsBlock';
import type { ContractItem, PaymentPrompt, SiteLead, TodayCheckIn, WorkerContract, WorkerContractView, WorkerSlab } from './worker-contract';
import { plannedFact } from './work-fact';

const day = (iso: string) => formatGhanaDay(new Date(iso));
const time = (iso: string) => formatGhanaTime(new Date(iso));

export type PaymentAnswer = 'received' | 'not-received' | 'different';

export type WorkerContractScreenProps = {
  view: WorkerContractView;
  tabs: TabItem[];
  /** One sentence about what the worker just did, such as "Sent. Kraphtsmen has your note." */
  notice?: string;
  /** Opened from the My work list, the way back to it. */
  back?: { label: string; onPress: () => void };
  // Each control shows only when it has something to do.
  onSlabAction?: () => void;
  onTakePhoto?: (spotId: string) => void;
  onCheckOut?: () => void;
  onAnswerPayment?: (promptId: string, answer: PaymentAnswer) => void;
  onRetry?: () => void;
  /** Check-ins, check-outs and photos the server didn't accept, kept on the phone with the reason (section 12). */
  notAccepted?: number;
  onOpenSending?: () => void;
  // The site lead's tools, during their own open check-in (section 5.10).
  onPlacePin?: () => void;
  onProposeSpot?: () => void;
  onNewReference?: (spotId: string) => void;
};

/**
 * The worker's active contract (PLAN.md, section 14), in the worker's section order: the pilot
 * notice, today's check-in, the spots still to photograph, what waits for the worker, the
 * milestone on the mason's line, the milestones, issues, and the terms. Before its first check-in
 * (P2) it has only the notice and the terms. Worker rows are at least 64 high.
 */
export function WorkerContractScreen(props: WorkerContractScreenProps) {
  const { view, tabs, notice, back, onRetry } = props;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  if (view.status !== 'ready') {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
          <ScreenTitle title={t('work.context')} back={back} />
          <View style={styles.body}>
            {view.status === 'loading' ? (
              <RowSkeleton rows={3} accessibilityLabel={t('work.loading')} />
            ) : (
              <EmptyState message={t('work.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
            )}
          </View>
        </ScrollView>
        <Slab tabs={tabs} />
      </View>
    );
  }

  const { contract, offlineSince } = view;
  const offline = offlineSince !== undefined;
  const trade = t(`trade.${contract.trade}`);
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle
          context={t('work.context')}
          title={contract.projectName}
          timeLine={contract.clientName === null ? trade : t('work.subtitle', { trade, client: contract.clientName })}
          back={back}
        />
        <View style={styles.body}>
          {notice ? <Banner message={notice} testID="work-notice" /> : null}
          {props.notAccepted && props.onOpenSending ? (
            <Block>
              <View style={styles.prompt}>
                <FormError message={t('work.notAccepted', { count: props.notAccepted })} />
                <TextLink label={t('work.seeWhy')} onPress={props.onOpenSending} />
              </View>
            </Block>
          ) : null}
          {offline ? <Banner message={t('state.offline', { time: time(offlineSince) })} /> : null}
          {contract.pilot ? <Banner message={t('work.pilotNotice')} /> : null}
          {contract.today ? <Today today={contract.today} now={contract.now} photosOnPhone={contract.photosOnPhone} onCheckOut={props.onCheckOut} /> : null}
          <SpotsLeft spots={contract.spotsLeft} onTakePhoto={props.onTakePhoto} />
          {contract.siteLead ? (
            <SiteLeadSection siteLead={contract.siteLead} onPlacePin={props.onPlacePin} onProposeSpot={props.onProposeSpot} onNewReference={props.onNewReference} />
          ) : null}
          <Waiting prompts={contract.prompts} onAnswer={props.onAnswerPayment} />
          {contract.current ? <Line current={contract.current} pilot={contract.pilot} /> : null}
          <Items items={contract.items} />
          {contract.issues.length > 0 ? (
            <Section title={t('project.issues.heading')}>
              {contract.issues.map((issue) => (
                <Block key={issue.id}>
                  <View style={styles.spread}>
                    <Text variant="body-strong" style={styles.grow}>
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
          ) : null}
          {contract.terms ? (
            <Section title={t('work.terms.heading')}>
              <TermsBlock terms={contract.terms} />
            </Section>
          ) : null}
        </View>
      </ScrollView>
      <Slab {...slabFor(t, contract.slab, offline, props.onSlabAction)} tabs={tabs} />
    </View>
  );
}

function slabFor(t: TFunction, slab: WorkerSlab, offline: boolean, onPress?: () => void): Omit<SlabProps, 'tabs'> {
  // Check-ins and photos save on the phone and send later; submitting needs signal (section 14).
  const works = (label: string): Pick<SlabProps, 'action'> => (onPress ? { action: { label, onPress } } : {});
  const needsSignal = (label: string): Pick<SlabProps, 'action'> =>
    onPress ? { action: offline ? { label: t('state.needsSignal'), onPress, disabled: true } : { label, onPress } } : {};
  switch (slab.kind) {
    case 'not-checked-in':
      return { fact: t('work.slab.notCheckedIn'), ...works(t('work.slab.checkIn')) };
    case 'photos-to-take':
      return {
        fact: t('work.slab.photos', { time: time(slab.checkedInAt), done: slab.done, total: slab.total }),
        ...works(t('work.spots.takeNamed', { spot: slab.nextSpot })),
      };
    case 'checked-in':
      // Before any spot is live there's nothing to count (/qa ISSUE-003).
      return {
        fact: slab.total > 0 ? t('work.slab.photos', { time: time(slab.at), done: slab.done, total: slab.total }) : t('work.slab.checkedIn', { time: time(slab.at) }),
      };
    case 'changes-asked':
      return { fact: t('work.slab.changesAsked', { number: slab.milestone }), ...needsSignal(t('work.slab.resubmit', { number: slab.milestone })) };
    case 'can-submit':
      return { fact: t('work.slab.inProgress', { number: slab.milestone }), ...needsSignal(t('work.slab.submit', { number: slab.milestone })) };
    case 'checked-out':
      return { fact: t('work.slab.checkedOut', { time: time(slab.at) }) };
    case 'next-day':
    case 'starts':
    case 'today':
      return { fact: plannedFact(t, slab) };
  }
}

function Today({ today, now, photosOnPhone = 0, onCheckOut }: { today: TodayCheckIn; now: string; photosOnPhone?: number; onCheckOut?: () => void }) {
  const { t } = useTranslation();
  // Checking out asks first: the time it records is when the day on site ended, and a later check-out
  // can't move it on.
  const [asking, setAsking] = useState(false);
  const canCheckOut = (today.kind === 'in' || today.kind === 'being-checked') && onCheckOut !== undefined;
  // One status for what still waits on the phone (DESIGN.md, queued actions): the check-in or
  // check-out, today's photos, or both. A photo counts as soon as it's taken, so until it sends the
  // contract says it's still on the phone.
  const rowQueued = (today.kind === 'in' || today.kind === 'out') && today.queued === true;
  const queuedLabel = rowQueued
    ? photosOnPhone > 0
      ? today.kind === 'in'
        ? t('work.queuedInWithPhotos', { count: photosOnPhone })
        : t('work.queuedOutWithPhotos', { count: photosOnPhone })
      : t('work.queued')
    : photosOnPhone > 0
      ? t('work.photosQueued', { count: photosOnPhone })
      : undefined;
  const question = asking && canCheckOut;
  return (
    <Section title={t('work.today.heading')}>
      <Block>
        <View style={styles.workerRow}>
          {today.kind === 'not-in' ? (
            <View style={styles.grow}>
              <Text variant="body-strong">{t('work.today.notIn')}</Text>
              <Text variant="caption" color="ink-secondary">
                {/* Once the hours have begun, the start is past: "Work started at 07:00". */}
                {Date.parse(today.startsAt) <= Date.parse(now) ? t('work.today.startedAt', { time: time(today.startsAt) }) : t('work.today.startsAt', { time: time(today.startsAt) })}
              </Text>
            </View>
          ) : today.kind === 'out' ? (
            <Text variant="body-strong" style={styles.grow}>
              {t('work.today.out', { time: time(today.at) })}
            </Text>
          ) : (
            <View style={styles.grow}>
              <Text variant="body-strong">{t('work.today.in', { time: time(today.at) })}</Text>
              {today.kind === 'in' ? (
                <Text variant="caption" color="ink-secondary">
                  {today.pinned === false
                    ? t('work.today.accuracyOnly', { accuracy: today.accuracy })
                    : t('work.today.distance', { metres: today.metres, accuracy: today.accuracy })}
                </Text>
              ) : (
                <StatusPill tone="in-review" icon="hourglass" label={t('work.today.beingChecked')} />
              )}
            </View>
          )}
          {/* Check out is a secondary button on the checked-in block, never the slab's action. */}
          {canCheckOut && !question ? <Button size="small" label={t('work.today.checkOut')} onPress={() => setAsking(true)} /> : null}
        </View>
        {question ? (
          <View style={styles.prompt}>
            <Text variant="body-strong">{t('work.today.checkOutAsk', { time: time(new Date().toISOString()) })}</Text>
            <View style={styles.answers}>
              <Button
                size="small"
                label={t('work.today.checkOut')}
                onPress={() => {
                  setAsking(false);
                  onCheckOut?.();
                }}
              />
            </View>
            <TextLink label={t('work.today.notYet')} onPress={() => setAsking(false)} />
          </View>
        ) : null}
        {queuedLabel ? <StatusPill tone="neutral" icon="wifi-slash" label={queuedLabel} /> : null}
      </Block>
    </Section>
  );
}

function SpotsLeft({ spots, onTakePhoto }: { spots: WorkerContract['spotsLeft']; onTakePhoto?: (spotId: string) => void }) {
  const { t } = useTranslation();
  if (spots.length === 0) return null;
  return (
    <Section title={t('work.spots.heading')}>
      <Block>
        {spots.map((spot, index) => (
          <View key={spot.spotId} style={[styles.workerRow, index > 0 && styles.rowLine]}>
            <Text variant="body-strong" style={styles.grow}>
              {spot.name}
            </Text>
            {onTakePhoto ? <Button size="small" label={t('work.spots.take')} onPress={() => onTakePhoto(spot.spotId)} /> : null}
          </View>
        ))}
      </Block>
    </Section>
  );
}

type SiteLeadSectionProps = Pick<WorkerContractScreenProps, 'onPlacePin' | 'onProposeSpot' | 'onNewReference'> & { siteLead: SiteLead };

// The site lead's part (section 5.10; DS-17): the pin and the spots they proposed, each with where it
// stands with the client. Placing the pin and proposing spots happen on site, during their own open
// check-in, so without one the section says to check in first.
function SiteLeadSection({ siteLead, onPlacePin, onProposeSpot, onNewReference }: SiteLeadSectionProps) {
  const { t } = useTranslation();
  const onSite = onProposeSpot !== undefined;
  const pinLine =
    siteLead.pin === 'confirmed'
      ? t('siteLead.pin.confirmed')
      : siteLead.pin === 'proposed'
        ? t('siteLead.pin.proposed')
        : siteLead.captureFailed
          ? t('siteLead.pin.failed')
          : t('siteLead.pin.none');
  return (
    <Section title={t('siteLead.heading')}>
      <Block>
        <View style={[styles.workerRow]}>
          <Text variant="body-strong" style={styles.grow}>
            {pinLine}
          </Text>
          {siteLead.pin === 'none' && onPlacePin ? <Button size="small" label={t('siteLead.placePin')} onPress={onPlacePin} /> : null}
        </View>
        {siteLead.spots.map((spot) => (
          <View key={spot.spotId} style={[styles.workerRow, styles.rowLine]}>
            <View style={styles.grow}>
              <Text variant="body-strong">{spot.name}</Text>
              <Text variant="caption" color="ink-secondary">
                {spotLine(t, spot)}
              </Text>
            </View>
            {/* A live spot takes a new reference; a proposed one whose photo never reached the client, its first. */}
            {(spot.status === 'live' || spot.status === 'proposed') && !spot.referenceWaiting && onNewReference ? (
              <Button
                size="small"
                label={spot.status === 'live' ? t('siteLead.newReference') : t('siteLead.takeReference')}
                onPress={() => onNewReference(spot.spotId)}
              />
            ) : null}
          </View>
        ))}
      </Block>
      {onSite ? (
        <Button label={t('siteLead.proposeSpot')} onPress={onProposeSpot} />
      ) : (
        <Text variant="body" color="ink-secondary">
          {t('siteLead.checkInFirst')}
        </Text>
      )}
    </Section>
  );
}

function spotLine(t: TFunction, spot: SiteLead['spots'][number]): string {
  // The client approves a proposed spot by its photo, so one whose photo never arrived waits for it.
  if (spot.status === 'proposed') return spot.referenceWaiting ? t('siteLead.spot.proposed') : t('siteLead.spot.photoMissing');
  if (spot.status === 'rejected') return spot.reason ? t('siteLead.spot.rejectedBecause', { reason: spot.reason }) : t('siteLead.spot.rejected');
  if (spot.referenceWaiting) return t('siteLead.spot.referenceWaiting');
  if (spot.referenceRejectedReason) return t('siteLead.spot.referenceRejected', { reason: spot.referenceRejectedReason });
  return t('siteLead.spot.live');
}

function Waiting({ prompts, onAnswer }: { prompts: PaymentPrompt[]; onAnswer?: (promptId: string, answer: PaymentAnswer) => void }) {
  const { t } = useTranslation();
  if (prompts.length === 0) return null;
  return (
    <Section title={t('work.waiting.heading')}>
      {prompts.map((prompt) => (
        <Block key={prompt.id}>
          <View style={styles.prompt}>
            {prompt.overdue ? <StatusPill tone="in-review" icon="hourglass" label={t('work.payment.notAnswered')} /> : null}
            <Text variant="body">
              {t('work.payment.recorded', { amount: formatGhs(prompt.amount), number: prompt.milestone, day: day(prompt.recordedOn) })}
            </Text>
            <Text variant="body-strong">{t('work.payment.question')}</Text>
            {onAnswer ? (
              <>
                {/* The two answers are equal: neither is the screen's orange action. */}
                <View style={styles.answers}>
                  <View style={styles.grow}>
                    <Button label={t('work.payment.received')} onPress={() => onAnswer(prompt.id, 'received')} />
                  </View>
                  <View style={styles.grow}>
                    <Button label={t('work.payment.notReceived')} onPress={() => onAnswer(prompt.id, 'not-received')} />
                  </View>
                </View>
                <TextLink label={t('work.payment.different')} onPress={() => onAnswer(prompt.id, 'different')} />
              </>
            ) : null}
          </View>
        </Block>
      ))}
    </Section>
  );
}

function Line({ current, pilot }: { current: NonNullable<WorkerContract['current']>; pilot: boolean }) {
  const { t } = useTranslation();
  const pegs = [
    { label: t('work.line.agreed'), done: current.pegs.agreed },
    { label: t('work.line.submitted'), done: current.pegs.submitted },
    { label: t('work.line.approved'), done: current.pegs.approved },
    { label: t('work.line.recorded'), done: current.pegs.recorded },
    { label: t('work.line.confirmed'), done: current.pegs.confirmed },
  ];
  return (
    <Section title={t('work.line.title', { number: current.milestone, title: current.title })}>
      <Block>
        <View style={styles.spread}>
          <Text variant="body" style={styles.grow}>
            {pilot ? t('work.line.pilot') : null}
          </Text>
          <Money pesewas={current.amount} />
        </View>
        <MasonsLine
          pegs={pegs}
          pilot={pilot}
          accessibilityLabel={t('work.line.label', { number: current.milestone, done: pegs.filter((peg) => peg.done).length, total: pegs.length })}
        />
      </Block>
    </Section>
  );
}

const itemWords = {
  'not-started': 'work.items.notStarted',
  'in-progress': 'work.items.inProgress',
  submitted: 'work.items.submitted',
  'changes-asked': 'work.items.changesAsked',
  approved: 'work.items.approved',
  paid: 'work.items.paid',
} as const satisfies Record<ContractItem['state'], string>;

function Items({ items }: { items: ContractItem[] }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <Section title={t('work.items.heading')}>
      <Block>
        {items.map((item, index) => (
          <View key={item.id} style={[styles.workerRow, index > 0 && styles.rowLine]}>
            <View style={styles.grow}>
              <Text variant="body-strong">{t('work.items.title', { number: item.milestone, title: item.title })}</Text>
              <Text variant="caption" color="ink-secondary">
                {t(itemWords[item.state])}
              </Text>
            </View>
            <Money pesewas={item.amount} />
          </View>
        ))}
      </Block>
    </Section>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  // DESIGN.md, Layout: worker-facing rows are at least 64 high.
  workerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  grow: { flex: 1, gap: 2 },
  spread: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
  prompt: { gap: spacing.sm },
  answers: { flexDirection: 'row', gap: spacing.sm },
});
