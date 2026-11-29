import { StyleSheet, View } from 'react-native';

import { components } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Text, type ColorToken } from './Text';

// DESIGN.md: in review is blue-50, paid is green-50 (kept for money), a problem is red-50, and
// everything else is the neutral chip on the page colour. There is no amber and no purple.
const tones = {
  'in-review': { face: components['status-in-review'], ink: 'blue' },
  paid: { face: components['status-paid'], ink: 'green-text' },
  error: { face: components['status-error'], ink: 'red' },
  neutral: { face: components['status-neutral'], ink: 'ink' },
} as const satisfies Record<string, { face: { backgroundColor: string; rounded: number }; ink: ColorToken }>;

export type StatusPillProps = {
  tone: keyof typeof tones;
  /** Colour is never the only signal: a status always has an icon and a word. */
  icon: IconName;
  label: string;
  testID?: string;
};

export function StatusPill({ tone, icon, label, testID }: StatusPillProps) {
  const { face, ink } = tones[tone];
  return (
    <View testID={testID} style={[styles.pill, { backgroundColor: face.backgroundColor, borderRadius: face.rounded }]}>
      <Icon name={icon} size={18} tone={ink} />
      <Text variant="label" color={ink} style={styles.word}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // 32 high; at large text sizes it grows rather than cutting the word.
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 12, paddingVertical: 6 },
  word: { flexShrink: 1 },
});
