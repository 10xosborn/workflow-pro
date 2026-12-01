import { formatGhanaDay } from '@workflow-pro/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, rounded, spacing } from '@/theme/tokens';

import { Icon } from './Icon';
import { Text } from './Text';

export type DayChooserProps = {
  label: string;
  /** The chosen day, as YYYY-MM-DD (a Ghana date), or none yet. */
  value: string | null;
  /** The first and last days that may be chosen. */
  first: string;
  last: string;
  onChange: (day: string) => void;
  testID?: string;
};

const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const dayOf = (year: number, month: number, date: number) => new Date(Date.UTC(year, month, date, 12)).toISOString().slice(0, 10);
const monthIndex = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
const weekdayKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/**
 * A month of days to choose one from (DESIGN.md's chips: white, orange with ink text once chosen),
 * a month at a time between the first and last day allowed. Built from the app's own blocks, so it
 * needs no native date picker; each day is a full touch target, named like "Tue 2 Dec".
 */
export function DayChooser({ label, value, first, last, onChange, testID }: DayChooserProps) {
  const { t, i18n } = useTranslation();
  const [shown, setShown] = useState(() => monthIndex(value ?? first));
  const year = Math.floor(shown / 12);
  const month = shown % 12;
  const daysIn = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  // Monday first, as the working days are.
  const lead = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => dayOf(year, month, i + 1))];
  while (cells.length % 7 !== 0) cells.push(null);
  const title = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month, 15)));
  const canGoBack = shown > monthIndex(first);
  const canGoOn = shown < monthIndex(last);

  return (
    <View style={styles.chooser} testID={testID}>
      <Text variant="label">{label}</Text>
      <View style={styles.header}>
        <Pressable
          role="button"
          aria-label={t('day.previousMonth')}
          aria-disabled={!canGoBack}
          disabled={!canGoBack}
          onPress={() => setShown(shown - 1)}
          style={[styles.step, !canGoBack && styles.hidden]}
          testID={testID && `${testID}-previous`}
        >
          <Icon name="caret-left" />
        </Pressable>
        <Text variant="body-strong" role="heading">
          {title}
        </Text>
        <Pressable
          role="button"
          aria-label={t('day.nextMonth')}
          aria-disabled={!canGoOn}
          disabled={!canGoOn}
          onPress={() => setShown(shown + 1)}
          style={[styles.step, !canGoOn && styles.hidden]}
          testID={testID && `${testID}-next`}
        >
          <Icon name="caret-right" />
        </Pressable>
      </View>
      <View style={styles.row} aria-hidden>
        {weekdayKeys.map((key) => (
          <Text key={key} variant="caption" color="ink-secondary" style={styles.weekday}>
            {t(`weekday.short.${key}`)}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, week) => (
        <View key={week} style={styles.row}>
          {cells.slice(week * 7, week * 7 + 7).map((day, index) => {
            if (day === null) return <View key={`blank-${index}`} style={styles.cell} />;
            const allowed = day >= first && day <= last;
            const chosen = day === value;
            return (
              <Pressable
                key={day}
                role="button"
                aria-label={formatGhanaDay(noon(day))}
                aria-selected={chosen}
                aria-disabled={!allowed}
                disabled={!allowed}
                onPress={() => onChange(day)}
                style={({ pressed }) => [styles.cell, styles.day, chosen && styles.chosen, pressed && allowed && styles.pressed]}
                testID={testID && `${testID}-${day}`}
              >
                <Text variant={chosen ? 'label' : 'caption'} color={allowed ? 'ink' : 'ink-secondary'} style={!allowed && styles.out}>
                  {String(Number(day.slice(8)))}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chooser: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  // The grid reaches 8 into its block's 16 padding, so seven days are 48 wide on a 390 phone and
  // still 44 on a 360 one (DESIGN.md, Layout: targets of at least 48; /design-review, FINDING-011).
  row: { flexDirection: 'row', marginHorizontal: -spacing.sm },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  day: { borderRadius: rounded.chip },
  chosen: { backgroundColor: colors.orange },
  pressed: { backgroundColor: colors['blue-50'] },
  out: { textDecorationLine: 'line-through' },
});
