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

import { photographedDays, type SpotDay, type SpotSeriesView } from './spot-series';

const day = (iso: string) => formatGhanaDay(new Date(iso));
const time = (iso: string) => formatGhanaTime(new Date(iso));

export type SpotSeriesScreenProps = {
  view: SpotSeriesView;
  /** The day's photo of this spot, drawn to fill its frame. */
  renderPhoto: (date: string) => ReactNode;
  onBack?: () => void;
  onRetry?: () => void;
};

// The day the screen opens on: the latest one with a photo that counts.
function latestPhoto(days: SpotDay[]): number {
  for (let index = days.length - 1; index >= 0; index -= 1) {
    if (days[index]?.kind === 'photo') return index;
  }
  return Math.max(days.length - 1, 0);
}

/**
 * One spot, day by day (DESIGN.md, SpotSeries; PLAN.md, section 14): the same angle every
 * scheduled day. Drag across the days to scrub, with a light tick from the phone per day;
 * "Previous day" and "Next day" do the same for screen readers. Days without a photo say so.
 */
export function SpotSeriesScreen({ view, renderPhoto, onBack, onRetry }: SpotSeriesScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const days = view.status === 'ready' ? view.series.days : [];
  const [asked, setAsked] = useState<number | null>(null);
  const selected = Math.min(asked ?? latestPhoto(days), Math.max(days.length - 1, 0));
  const [trackWidth, setTrackWidth] = useState(0);

  // A light tick from the phone each time the client moves to another day, as the finger crosses
  // it. The day the screen opens on, once the photos have loaded, is no move of theirs.
  const ticked = useRef(selected);
  useEffect(() => {
    if (asked !== null && ticked.current !== selected && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    ticked.current = selected;
  }, [asked, selected]);

  const choose = (index: number) => setAsked(Math.max(0, Math.min(days.length - 1, index)));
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

  const { series, offlineSince } = view;
  const current = series.days[selected];
  const first = series.days.find((entry) => entry.kind === 'photo');
  const held = series.days.filter((entry) => entry.kind === 'held').length;
  const now = new Date(series.now);

  return (
    <View style={styles.screen}>
      <ScrollView ref={scroller} contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle
          context={t('spot.context', { project, position: series.position, count: series.spotsCount })}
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
              <View style={styles.words}>
                {/* A photo's strip names its day, and so does a gap's frame; a held day needs saying. */}
                {current.kind === 'held' ? <Text variant="body-strong">{day(current.date)}</Text> : null}
                {current.kind === 'photo' ? (
                  <>
                    <Text variant="caption" color="ink-secondary">
                      {t('project.photos.strip', {
                        day: day(current.takenAt),
                        time: time(current.takenAt),
                        name: current.by,
                        checkIn: time(current.checkInAt),
                        metres: current.metres,
                        accuracy: current.accuracy,
                      })}
                    </Text>
                    {current.late ? (
                      <StatusPill
                        tone="neutral"
                        icon="check-circle"
                        label={t('spot.lateReviewed', { taken: day(current.takenAt), received: day(current.late.receivedAt) })}
                      />
                    ) : null}
                  </>
                ) : null}
              </View>
              {/* The scrubber: one peg per scheduled day. Screen readers use the buttons below. */}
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
                      <View style={[styles.peg, pegStyles[entry.kind], index === selected && styles.pegSelected]} />
                    </View>
                  ))}
                </View>
              </GestureDetector>
              <View style={styles.steps}>
                <Button size="small" label={t('spot.previous')} disabled={selected === 0} onPress={() => choose(selected - 1)} />
                <Button size="small" label={t('spot.next')} disabled={selected === series.days.length - 1} onPress={() => choose(selected + 1)} />
              </View>
            </Block>
          ) : null}

          {first && current ? (
            <Section title={t('spot.compare.heading')}>
              <Block>
                <View style={styles.pair}>
                  {[first, current].map((entry, index) => (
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
          </Section>
        </View>
      </ScrollView>
      <Slab fact={t('spot.slab.photographed', { photographed: photographedDays(series.days), scheduled: series.days.length })} />
    </View>
  );
}

function DayFrame({ entry, renderPhoto, compact = false }: { entry: SpotDay; renderPhoto: (date: string) => ReactNode; compact?: boolean }) {
  const { t } = useTranslation();
  if (entry.kind === 'photo') return <>{renderPhoto(entry.date)}</>;
  return (
    <View style={[StyleSheet.absoluteFill, styles.gap]}>
      {entry.kind === 'held' ? (
        <StatusPill tone="in-review" icon="hourglass" label={t('spot.held')} />
      ) : compact ? (
        <Icon name="info" />
      ) : (
        <>
          <Icon name="info" />
          <Text variant="body-strong">{t('spot.noPhoto', { day: day(entry.date) })}</Text>
        </>
      )}
    </View>
  );
}

function DayRow({ entry, first, onPress }: { entry: SpotDay; first: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const label = entry.kind === 'none' ? t('spot.noPhoto', { day: day(entry.date) }) : day(entry.date);
  return (
    <Pressable role="button" onPress={onPress} style={[styles.row, !first && styles.rowLine]}>
      <View style={styles.rowWords}>
        <Text variant="body-strong">{label}</Text>
        {entry.kind === 'photo' ? (
          <Text variant="caption" color="ink-secondary">
            {t('spot.days.photo', { time: time(entry.takenAt), name: entry.by, checkIn: time(entry.checkInAt) })}
          </Text>
        ) : null}
      </View>
      {entry.kind === 'held' ? <StatusPill tone="in-review" icon="hourglass" label={t('spot.held')} /> : null}
    </Pressable>
  );
}

const pegStyles = StyleSheet.create({
  photo: { backgroundColor: colors.blue },
  held: { backgroundColor: colors['blue-50'], borderWidth: 2, borderColor: colors.blue },
  none: { backgroundColor: colors['block-base'] },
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
  pegSelected: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: colors.ink },
  steps: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1, gap: spacing.xs },
  note: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingVertical: spacing.sm },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowWords: { flex: 1, gap: 2 },
});
