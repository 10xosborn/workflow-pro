import { formatGhs } from '@workflow-pro/shared';
import type { StyleProp, TextStyle } from 'react-native';

import { Text, type ColorToken } from './Text';

// Every amount is green-text, except where the rules for text on a colour come first: ink on
// orange, white on blue and on red, and the grey of a control that is switched off (DESIGN.md).
const tones = {
  money: 'green-text',
  'on-orange': 'on-orange',
  'on-blue': 'white',
  'on-red': 'white',
  muted: 'ink-secondary',
} as const satisfies Record<string, ColorToken>;

export type MoneyProps = {
  /** A whole number of pesewas: 420000 shows as "GHS 4,200". */
  pesewas: number;
  /** `figure` is the one big amount on a screen (40); `row` is for rows, the slab and buttons (24). */
  size?: 'figure' | 'row';
  tone?: keyof typeof tones;
  testID?: string;
  style?: StyleProp<TextStyle>;
};

/** An amount in Barlow's tabular figures, written "GHS 4,200" or "GHS 4,410.50". It never wraps and is never cut short. */
export function Money({ pesewas, size = 'row', tone = 'money', testID, style }: MoneyProps) {
  // A no-break space keeps "GHS" and the figure on one line.
  const amount = formatGhs(pesewas).replace(' ', ' ');
  return (
    <Text variant={size === 'figure' ? 'figure' : 'figure-row'} color={tones[tone]} testID={testID} style={style}>
      {amount}
    </Text>
  );
}
