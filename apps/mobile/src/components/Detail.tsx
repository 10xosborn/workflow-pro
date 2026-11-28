import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/theme/tokens';

import { Text } from './Text';

export type DetailProps = {
  label: string;
  /** The value in words, such as "07:00 to 16:00 Ghana time". */
  value?: string;
  /** A value that isn't only words, such as pay set as money; it takes the place of `value`. */
  children?: ReactNode;
  /** Rows after the first in a block get a 1 px line above them (DESIGN.md, Layout). */
  separated?: boolean;
  /** The value is a standalone figure, such as a distance or a code, so it's set in Barlow (DESIGN.md, Typography). */
  figure?: boolean;
  testID?: string;
};

/** One row of a details block: a caption label above its value, such as "Hours" and "07:00 to 16:00 Ghana time". */
export function Detail({ label, value, children, separated = false, figure = false, testID }: DetailProps) {
  return (
    <View style={[styles.detail, separated && styles.separated]} testID={testID}>
      <Text variant="caption" color="ink-secondary">
        {label}
      </Text>
      {children ?? <Text variant={figure ? 'figure-row' : 'body'}>{value}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  detail: { gap: 2, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.line },
});
