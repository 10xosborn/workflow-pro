import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/theme/tokens';

import { Block } from './Block';

export type RowSkeletonProps = {
  /** How many rows the block will hold once loaded. */
  rows?: number;
  /** Leave room for a portrait at the start of each row. */
  portrait?: boolean;
  /** What a screen reader says while it loads, such as "Loading the project". */
  accessibilityLabel: string;
};

/** Rows that haven't loaded yet: quiet blocks in the shape of the rows, with no shimmer (DESIGN.md, States). */
export function RowSkeleton({ rows = 3, portrait = false, accessibilityLabel }: RowSkeletonProps) {
  return (
    <View role="progressbar" aria-label={accessibilityLabel} aria-busy accessible>
      <Block>
        {Array.from({ length: rows }, (_, index) => (
          <View key={index} style={[styles.row, index > 0 && styles.separated]}>
            {portrait ? <View style={styles.portrait} /> : null}
            <View style={styles.lines}>
              <View style={[styles.bar, styles.long]} />
              <View style={[styles.bar, styles.short]} />
            </View>
          </View>
        ))}
      </Block>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  separated: { marginTop: spacing.md },
  portrait: { width: 36, height: 48, borderRadius: 12, backgroundColor: colors.page },
  lines: { flex: 1, gap: spacing.sm },
  bar: { height: 12, borderRadius: 6, backgroundColor: colors.page },
  long: { width: '70%' },
  short: { width: '45%' },
});
