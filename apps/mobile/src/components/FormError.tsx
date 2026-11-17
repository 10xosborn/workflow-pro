import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/tokens';

import { Icon } from './Icon';
import { Text } from './Text';

export type FormErrorProps = {
  /** What went wrong and what to do, in one sentence. */
  message: string;
  testID?: string;
};

/** An error under a field or a form: the warning icon and a red sentence, read out as soon as it appears. */
export function FormError({ message, testID }: FormErrorProps) {
  return (
    // One element, announced when it appears (a live region on Android, an alert on iOS).
    <View role="alert" accessible aria-live="polite" style={styles.error} testID={testID}>
      <Icon name="warning-circle" tone="red" />
      <Text variant="body" color="red" style={styles.words}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  error: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  words: { flex: 1 },
});
