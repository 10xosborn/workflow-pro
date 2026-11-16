import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/tokens';

import { Text } from './Text';

export type ScreenTitleProps = {
  /** Where the screen sits, such as "Projects". */
  context?: string;
  title: string;
  /** One line about times on lists, such as "Times are Ghana time, 5 hours ahead of Detroit". */
  timeLine?: string;
};

/** DESIGN.md's title area: on the page colour, left-aligned, a context line above the title. */
export function ScreenTitle({ context, title, timeLine }: ScreenTitleProps) {
  return (
    <View style={styles.area}>
      {context ? (
        <Text variant="caption" color="ink-secondary">
          {context}
        </Text>
      ) : null}
      <Text variant="title" role="heading">
        {title}
      </Text>
      {timeLine ? (
        <Text variant="caption" color="ink-secondary">
          {timeLine}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm, gap: 2 },
});
