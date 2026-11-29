import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/tokens';

import { Block } from './Block';
import { Button } from './Button';
import { Text } from './Text';

export type EmptyStateProps = {
  /** One plain sentence: what's missing and why. */
  message: string;
  /** One useful action, when there is one. Never a dead or "coming soon" button. */
  action?: { label: string; onPress: () => void };
  testID?: string;
};

/** DESIGN.md's empty state: a sentence and at most one action, with no illustration. */
export function EmptyState({ message, action, testID }: EmptyStateProps) {
  return (
    <Block testID={testID}>
      <View style={styles.inside}>
        <Text variant="body">{message}</Text>
        {action ? <Button size="small" label={action.label} onPress={action.onPress} /> : null}
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  inside: { gap: spacing.md },
});
