import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/theme/tokens';

import { Text } from './Text';

export type DetailProps = {
  label: string;
  value: string;
  /** Rows after the first in a block get a 1 px line above them (DESIGN.md, Layout). */
  separated?: boolean;
  testID?: string;
};

/** One row of a details block: a caption label above its value, such as "Hours" and "07:00 to 16:00 Ghana time". */
export function Detail({ label, value, separated = false, testID }: DetailProps) {
  return (
    <View style={[styles.detail, separated && styles.separated]} testID={testID}>
      <Text variant="caption" color="ink-secondary">
        {label}
      </Text>
      <Text variant="body">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  detail: { gap: 2, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.line },
});
