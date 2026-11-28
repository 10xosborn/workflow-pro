import { formatGhanaDay, formatGhanaTime } from '@workflow-pro/shared';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab } from '@/components/Slab';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { timeLine } from '@/lib/time-line';
import { colors, rounded, spacing } from '@/theme/tokens';

import { proofStrip } from './proof-strip';
import type { SpotDay, SpotDayPhoto, SpotSeriesView } from './spot-series';

const day = (iso: string) => formatGhanaDay(new Date(iso));
const time = (iso: string) => formatGhanaTime(new Date(iso));

export type SpotSeriesScreenProps = {
  view: SpotSeriesView;
  /** A day's photo of this spot, drawn to fill its frame. */
  renderPhoto: (photo: SpotDayPhoto, date: string) => ReactNode;
  /** The day to open on, as the series holds it, such as the day the project screen showed. */
  initialDate?: string;
  onBack?: () => void;
  onRetry?: () => void;
  /** Reads the days before the first one shown. */
  onEarlier?: () => void;
};

// The day the screen opens on: the one asked for, else the latest one with a photo, else the last.
function openingDay(days: SpotDay[], initialDate?: string): number {
  const asked = initialDate === undefined ? -1 : days.findIndex((entry) => entry.date === initialDate);
  if (asked >= 0) return asked;
  for (let index = days.length - 1; index >= 0; index -= 1) {
    if (days[index]?.kind !== 'none') return index;
  }
  return Math.max(days.length - 1, 0);
}

/**
 * One spot, day by day (DESIGN.md, SpotSeries; PLAN.md, section 14): the same angle every
 * scheduled day. Drag across the days to scrub, with a light tick from the phone per day;
 * "Previous day" and "Next day" do the same for screen readers. Days without a photo say so, and a
 * photo being checked or kept flagged in review says that, never why (DS-10). Earlier days come a
 * page at a time.
 */
export function SpotSeriesScreen({ view, renderPhoto, initialDate, onBack, onRetry, onEarlier }: SpotSeriesScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const days = view.status === 'ready' ? view.series.days : [];
  // The day chosen is kept by its date, so earlier days arriving don't move it.
  const [asked, setAsked] = useState<string | null>(null);
  const askedIndex = asked === null ? -1 : days.findIndex((entry) => entry.date === asked);
  const selected = askedIndex >= 0 ? askedIndex : openingDay(days, initialDate);
  const selectedDate = days[selected]?.date;
  const [trackWidth, setTrackWidth] = useState(0);

  // A light tick from the phone each time the client moves to another day, as the finger crosses
  // it. The day the screen opens on, once the photos have loaded, is no move of theirs.
  const ticked = useRef(selectedDate);
  useEffect(() => {
    if (asked !== null && ticked.current !== selectedDate && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    ticked.current = selectedDate;
  }, [asked, selectedDate]);

  const choose = (index: number) => {
    const entry = days[Math.max(0, Math.min(days.length - 1, index))];
    if (entry) setAsked(entry.date);
  };
  const dayAt = (x: number) => (trackWidth > 0 ? Math.floor((x / trackWidth) * days.length) : selected);
  const scrub = usePanGesture({
    // The day only changes once per peg, so the callbacks run as plain JavaScript; nothing here
    // animates on the UI thread.
    runOnJS: true,
    disableReanimated: true,
    // Sideways drags scrub; up and down still scrolls the screen.
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onBegin: (event) => choose(dayAt(event.x)),
    onUpdate: (event) => choose(dayAt(event.x)),
  });

  const title = view.status === 'ready' ? view.series.spotName : view.spotName;
  const project = view.status === 'ready' ? view.series.projectName : view.projectName;
  const back = onBack ? { label: t('nav.backTo', { place: project }), onPress: onBack } : undefined;

  if (view.status !== 'ready') {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
          <ScreenTitle context={project} title={title} back={back} />
          <View style={styles.body}>
            {view.status === 'loading' ? (
              <RowSkeleton rows={3} accessibilityLabel={t('spot.loading')} />
            ) : (
              <EmptyState message={t('spot.loadFailed')} action={onRetry ? { label: t('state.retry'), onPress: onRetry } : undefined} />
            )}
          </View>
        </ScrollView>
      </View>
    );
  }

  const { series, offlineSince, earlierDays } = view;
  const current = series.days[selected];
  // Counted over the spot's whole run, so it doesn't change as earlier days are read.
  const held = series.totals.held;
  const now = new Date(series.now);
  // Past a page of days the pegs shrink, so each still has its own place on the track.
  const dense = series.days.length > 30;

  return (
    <View style={styles.screen}>
      <ScrollView ref={scroller} contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle
          context={series.position === null ? project : t('spot.context', { project, position: series.position, count: series.spotsCount })}
          title={title}
          timeLine={timeLine(t, series.viewerZone, now)}
          back={back}
        />
        <View style={styles.body}>
          {offlineSince ? <Banner message={t('state.offline', { time: time(offlineSince) })} /> : null}
          {held > 0 ? <Banner message={t('spot.held', { count: held })} /> : null}

          {current ? (
            <Block>
              <View style={styles.frame}>
                <Animated.View key={current.date} entering={FadeIn.duration(160)} style={StyleSheet.absoluteFill}>
                  <DayFrame entry={current} renderPhoto={renderPhoto} />
                </Animated.View>
              </View>
              {/* A photo's strip names its day, and so does a gap's frame. */}
              {current.kind === 'none' ? null : (
                <View style={styles.words}>
                  <Text variant="caption" color="ink-secondary">
                    {proofStrip(t, current.photo)}
                  </Text>
                  <DayStatus entry={current} />
                  {current.photo.late ? (
                    <StatusPill
                      tone="neutral"
                      icon="check-circle"
                      label={t('spot.lateReviewed', { taken: day(current.photo.takenAt), received: day(current.photo.late.receivedAt) })}
                    />
                  ) : null}
                </View>
              )}
              {/* The scrubber: one peg per day. Screen readers use the buttons below. */}
              <GestureDetector gesture={scrub}>
                <View
                  style={styles.track}
                  onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  aria-hidden
                >
                  <View style={styles.trackLine} />
                  {series.days.map((entry, index) => (
                    <View key={entry.date} style={styles.pegSlot}>
                      <Peg kind={entry.kind} dense={dense} selected={index === selected} />
                    </View>
                  ))}
                </View>
              </GestureDetector>
              <View style={styles.steps}>
                <Button size="small" label={t('spot.previous')} disabled={selected === 0} onPress={() => choose(selected - 1)} />
                <Button size="small" label={t('spot.next')} disabled={selected === series.days.length - 1} onPress={() => choose(selected + 1)} />
              </View>
            </Block>
          ) : (
            <EmptyState message={t('spot.none')} />
          )}

          {series.first && current ? (
            <Section title={t('spot.compare.heading')}>
              <Block>
                <View style={styles.pair}>
                  {[{ date: series.first.date, kind: 'photo' as const, photo: series.first.photo }, current].map((entry, index) => (
                    <View key={`${index}-${entry.date}`} style={styles.half}>
                      <View style={styles.frame}>
                        <DayFrame entry={entry} renderPhoto={renderPhoto} compact />
                      </View>
                      <Text variant="caption" color="ink-secondary">
                        {day(entry.date)}
                      </Text>
                    </View>
                  ))}
                </View>
                <Text variant="caption" color="ink-secondary" style={styles.note}>
                  {t('spot.compare.note')}
                </Text>
              </Block>
            </Section>
          ) : null}

          {series.days.length > 0 ? (
            <Section title={t('spot.days.heading')}>
              <Block>
                {[...series.days].reverse().map((entry, order) => {
                  const index = series.days.length - 1 - order;
                  return (
                    <DayRow
                      key={entry.date}
                      entry={entry}
                      first={order === 0}
                      onPress={() => {
                        choose(index);
                        // Back up to the photo, so the day picked is in view.
                        scroller.current?.scrollTo?.({ y: 0, animated: true });
                      }}
                    />
                  );
                })}
              </Block>
              {series.earlier && onEarlier ? (
                <View style={styles.earlier}>
                  {earlierDays === 'failed' ? (
                    <Text variant="caption" color="ink-secondary">
                      {t('spot.earlier.failed')}
                    </Text>
                  ) : null}
                  <Button
                    size="small"
                    label={earlierDays === 'failed' ? t('state.retry') : t('spot.earlier.show')}
                    loading={earlierDays === 'loading'}
                    onPress={onEarlier}
                  />
                </View>
              ) : null}
            </Section>
          ) : null}
        </View>
      </ScrollView>
      <Slab
        fact={
          series.totals.scheduled === 0
            ? t('spot.slab.noDays')
            : t('spot.slab.photographed', { photographed: series.totals.photographed, scheduled: series.totals.scheduled })
        }
      />
    </View>
  );
}

function DayFrame({ entry, renderPhoto, compact = false }: { entry: SpotDay; renderPhoto: SpotSeriesScreenProps['renderPhoto']; compact?: boolean }) {
  const { t } = useTranslation();
  if (entry.kind !== 'none') return <>{renderPhoto(entry.photo, entry.date)}</>;
  return (
    <View style={[StyleSheet.absoluteFill, styles.gap]}>
      <Icon name="info" />
      {compact ? null : <Text variant="body-strong">{t('spot.noPhoto', { day: day(entry.date) })}</Text>}
    </View>
  );
}

// A photo that doesn't count yet, or won't, says so in words, as on the project screen (DS-10).
function DayStatus({ entry }: { entry: SpotDay }) {
  const { t } = useTranslation();
  if (entry.kind === 'held') return <StatusPill tone="in-review" icon="hourglass" label={t('project.photos.beingChecked')} />;
  if (entry.kind === 'doesnt-count') return <StatusPill tone="neutral" icon="info" label={t('project.photos.doesntCount')} />;
  return null;
}

function DayRow({ entry, first, onPress }: { entry: SpotDay; first: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const label = entry.kind === 'none' ? t('spot.noPhoto', { day: day(entry.date) }) : day(entry.date);
  return (
    <Pressable role="button" onPress={onPress} style={[styles.row, !first && styles.rowLine]}>
      <View style={styles.rowWords}>
        <Text variant="body-strong">{label}</Text>
        {entry.kind === 'none' ? null : (
          <Text variant="caption" color="ink-secondary">
            {t('spot.days.photo', { time: time(entry.photo.takenAt), name: entry.photo.by, checkIn: time(entry.photo.checkInAt) })}
          </Text>
        )}
      </View>
      <DayStatus entry={entry} />
    </Pressable>
  );
}

// Colour is never the only signal (DESIGN.md, Colors): a photo that counts is a solid dot, one
// being checked or that doesn't count is a ring, and a day without a photo is only a tick on the
// line. The day picked says its state in words above the track.
function Peg({ kind, dense, selected }: { kind: SpotDay['kind']; dense: boolean; selected: boolean }) {
  if (kind === 'none') {
    const tick = <View style={[styles.tick, dense && styles.tickDense]} />;
    return selected ? <View style={[styles.pegSelected, styles.pegEmpty]}>{tick}</View> : tick;
  }
  return <View style={[styles.peg, dense && styles.pegDense, pegStyles[kind], selected && styles.pegSelected]} />;
}

const pegStyles = StyleSheet.create({
  photo: { backgroundColor: colors.blue },
  held: { backgroundColor: colors['blue-50'], borderWidth: 2, borderColor: colors.blue },
  'doesnt-count': { backgroundColor: colors.block, borderWidth: 2, borderColor: colors['ink-secondary'] },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  // DESIGN.md: photos run full width inside blocks, with 8 corners.
  frame: { width: '100%', aspectRatio: 4 / 3, borderRadius: rounded['photo-in-block'], overflow: 'hidden', backgroundColor: colors.page },
  gap: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md },
  words: { marginTop: spacing.md, gap: spacing.xs },
  track: { flexDirection: 'row', alignItems: 'center', height: 48, marginTop: spacing.sm },
  trackLine: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: colors.line },
  pegSlot: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 48 },
  peg: { width: 10, height: 10, borderRadius: 5 },
  pegDense: { width: 6, height: 6, borderRadius: 3 },
  pegSelected: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: colors.ink },
  pegEmpty: { backgroundColor: colors.block, alignItems: 'center', justifyContent: 'center' },
  tick: { width: 2, height: 12, borderRadius: 1, backgroundColor: colors['ink-secondary'] },
  tickDense: { height: 8 },
  steps: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1, gap: spacing.xs },
  note: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingVertical: spacing.sm },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowWords: { flex: 1, gap: 2 },
  earlier: { marginTop: spacing.md, gap: spacing.sm, alignItems: 'flex-start' },
});
