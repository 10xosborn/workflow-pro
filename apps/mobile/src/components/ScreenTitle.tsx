import { Pressable, StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/tokens';

import { Icon } from './Icon';
import { Text } from './Text';

export type ScreenTitleProps = {
  /** Where the screen sits, such as "Projects". */
  context?: string;
  title: string;
  /** One line about times on lists, such as "Times are Ghana time, 5 hours ahead of Detroit". */
  timeLine?: string;
  /** A pushed screen has a way back, named for where it goes, such as "Back to House at Kasoa". */
  back?: { label: string; onPress: () => void };
};

/** DESIGN.md's title area: on the page colour, left-aligned, a context line above the title. */
export function ScreenTitle({ context, title, timeLine, back }: ScreenTitleProps) {
  return (
    <View style={styles.area}>
      {back ? (
        <Pressable role="button" aria-label={back.label} onPress={back.onPress} style={styles.back} hitSlop={8}>
          <Icon name="caret-left" />
        </Pressable>
      ) : null}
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
  // A full 48 touch target, its icon lined up with the title's left edge.
  back: { width: 48, height: 48, marginLeft: -12, justifyContent: 'center', alignItems: 'center' },
});
