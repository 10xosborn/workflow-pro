import { Pressable, StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/tokens';

import { TextLink } from './Button';
import { Icon } from './Icon';
import { Text } from './Text';

export type CheckRowProps = {
  /** The whole statement the person agrees to, such as "I'm 18 or older". */
  label: string;
  checked: boolean;
  onPress: () => void;
  /** Where to read what they agree to, such as the terms of use. */
  link?: { label: string; onPress: () => void };
  /** The name a screen reader hears, when the statement leans on the row above it. */
  accessibilityLabel?: string;
  testID?: string;
};

/** A tick box with its statement, at least 64 high, for agreeing to something; any link sits under the statement. */
export function CheckRow({ label, checked, onPress, link, accessibilityLabel, testID }: CheckRowProps) {
  return (
    <View style={styles.row}>
      <Pressable role="checkbox" aria-checked={checked} aria-label={accessibilityLabel ?? label} onPress={onPress} testID={testID} style={styles.tick}>
        <Icon name={checked ? 'check-square' : 'square'} tone={checked ? 'blue' : 'ink'} />
        <Text variant="body" style={styles.words}>
          {label}
        </Text>
      </Pressable>
      {link ? (
        <View style={styles.link}>
          <TextLink label={link.label} onPress={link.onPress} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.xs },
  tick: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
  // Lines the link up with the statement, past the 24 box and its gap.
  link: { paddingLeft: 24 + spacing.md },
});
