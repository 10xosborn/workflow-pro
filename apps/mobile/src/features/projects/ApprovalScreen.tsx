import { formatGhanaDay, formatGhanaTime, formatTimeIn, ghanaTimeAgainst } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Money } from '@/components/Money';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab, type SlabProps } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { Approval, ApprovalView } from './approval';
import { paymentFact } from './payment-fact';

export type ApprovalScreenProps = {
  view: ApprovalView;
  // Each control shows only when it has something to do.
  onBack?: () => void;
  onApprove?: () => void;
  onRecordPayment?: () => void;
  onRequestChanges?: () => void;
  onOpenRecord?: () => void;
  onRetry?: () => void;
};

// "Submitted by Kofi Mensah · Mon 26 Oct, 16:40 Ghana time, 12:40 in Detroit": a single event
// shows both times when the viewer's differs (PLAN.md, section 14, Times).
function submittedLine(t: TFunction, approval: Approval): string {
  const at = new Date(approval.submittedAt);
  const facts = { name: approval.fullName, day: formatGhanaDay(at), time: formatGhanaTime(at) };
  const { minutes, city, inGhana } = ghanaTimeAgainst(approval.viewerZone, at);
  if (inGhana || minutes === 0) return t('approval.submitted', facts);
  return t('approval.submittedBoth', { ...facts, local: formatTimeIn(approval.viewerZone, at), city });
}

function titleOf(t: TFunction, approval: Approval): string {
  return approval.item.kind === 'milestone'
    ? t('approval.titleMilestone', { number: approval.item.number, title: approval.item.title })
    : t('approval.titleWeek', { day: formatGhanaDay(new Date(approval.item.endsOn)), name: approval.name });
}

/**
 * The approval screen (PLAN.md, section 14): the worker's note, the evidence from their contract,
 * then the money, and only then the one action, in the slab. A pushed screen, so no tabs.
 */
export function ApprovalScreen(props: ApprovalScreenProps) {
  const { view, onBack, onRetry } = props;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const back = onBack ? { label: t('nav.backTo', { place: view.status === 'ready' ? view.approval.projectName : view.projectName }), onPress: onBack } : undefined;

  if (view.status !== 'ready') {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
          <ScreenTitle title={view.projectName} back={back} />
          <View style={styles.body}>
            {view.status === 'loading' ? (
              <RowSkeleton rows={4} accessibilityLabel={t('approval.loading')} />
            ) : (
              <EmptyState message={t('approval.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
            )}
          </View>
        </ScrollView>
      </View>
    );
  }

  const { approval, phase, offlineSince } = view;
  const offline = offlineSince !== undefined;
  const { evidence, name } = approval;
  const needsSignal = { label: t('state.needsSignal'), disabled: true };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={approval.projectName} title={titleOf(t, approval)} timeLine={submittedLine(t, approval)} back={back} />
        <View style={styles.body}>
          {offline ? <Banner message={t('state.offline', { time: formatGhanaTime(new Date(offlineSince)) })} /> : null}
          {approval.pilot ? <Banner message={t('approval.pilotNotice', { name })} /> : null}

          {approval.note ? (
            <Section title={t('approval.note.heading', { name })}>
              <Block>
                <Text variant="body">{approval.note}</Text>
              </Block>
            </Section>
          ) : null}

          <Section title={t('approval.evidence.heading', { name })}>
            <Block>
              {[
                [t('approval.evidence.days', { name }), evidence.daysCheckedIn],
                [t('approval.evidence.photos', { name, count: evidence.spots }), evidence.photos],
                [t('approval.evidence.issues'), evidence.openIssues],
                [t('approval.evidence.gaps'), evidence.gapDays],
                [t('approval.evidence.held'), evidence.held],
              ].map(([label, figure], index) => (
                // A fixed list in a fixed order, so each row's place is its key.
                <View key={index} style={[styles.row, index > 0 && styles.rowLine]}>
                  <Text variant="body" style={styles.rowWords}>
                    {label}
                  </Text>
                  <Text variant="figure-row">{String(figure)}</Text>
                </View>
              ))}
              {props.onOpenRecord ? <TextLink label={t('approval.evidence.open')} onPress={props.onOpenRecord} /> : null}
            </Block>
          </Section>

          <Section title={t('approval.payments.heading')}>
            <Block>
              <View style={styles.row}>
                <Text variant="body" style={styles.rowWords}>
                  {approval.item.kind === 'milestone' ? t('approval.payments.agreedMilestone') : t('approval.payments.agreedWeek')}
                </Text>
                <Money pesewas={approval.agreed} />
              </View>
              <Text variant="body" color="ink-secondary">
                {paymentFact(t, approval)}
              </Text>
              {props.onRecordPayment && !offline ? <TextLink label={t('project.payments.record')} onPress={props.onRecordPayment} /> : null}
            </Block>
          </Section>

          {phase === 'waiting' && props.onRequestChanges ? (
            <View style={styles.changes}>
              <Button
                label={offline ? needsSignal.label : t('approval.requestChanges')}
                disabled={offline}
                onPress={props.onRequestChanges}
              />
              <Text variant="caption" color="ink-secondary" style={styles.centred}>
                {t('approval.requestChangesNote')}
              </Text>
            </View>
          ) : null}
          {approval.pilot ? (
            <Text variant="caption" color="ink-secondary" style={styles.centred}>
              {t('approval.noAutoApproval')}
            </Text>
          ) : null}
        </View>
      </ScrollView>
      <Slab {...slabFor(t, approval, phase, offline, props)} />
    </View>
  );
}

function slabFor(t: TFunction, approval: Approval, phase: 'waiting' | 'approving' | 'approved', offline: boolean, props: ApprovalScreenProps): SlabProps {
  const offlineAction = (onPress: () => void) => ({ label: t('state.needsSignal'), onPress, disabled: true });
  if (phase === 'approved') {
    const onPress = props.onRecordPayment;
    return {
      fact: t('approval.slab.approved', { name: approval.name }),
      action: onPress ? (offline ? offlineAction(onPress) : { label: t('approval.slab.record'), onPress }) : undefined,
    };
  }
  const fact =
    approval.item.kind === 'milestone'
      ? t('approval.slab.agreedMilestone', { number: approval.item.number })
      : t('approval.slab.agreedWeek', { day: formatGhanaDay(new Date(approval.item.endsOn)) });
  const onPress = props.onApprove;
  return {
    fact,
    pesewas: approval.agreed,
    action: onPress
      ? offline
        ? offlineAction(onPress)
        : { label: t('approval.slab.approve'), onPress, loading: phase === 'approving' }
      : undefined,
  };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowWords: { flex: 1 },
  changes: { gap: spacing.sm },
  centred: { textAlign: 'center' },
});
