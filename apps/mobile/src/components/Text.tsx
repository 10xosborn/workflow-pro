import { Text as NativeText, StyleSheet, type TextProps as NativeTextProps } from 'react-native';

import { colors, typography } from '@/theme/tokens';

export type TextVariant = keyof typeof typography;
export type ColorToken = keyof typeof colors;

export type TextProps = NativeTextProps & {
  /** One of DESIGN.md's four sizes and two weights. Words are Onest; `figure` and `figure-row` are Barlow, for standalone figures only. */
  variant?: TextVariant;
  color?: ColorToken;
};

const variants = StyleSheet.create({
  figure: { ...typography.figure, fontVariant: [...typography.figure.fontVariant] },
  'figure-row': { ...typography['figure-row'], fontVariant: [...typography['figure-row'].fontVariant] },
  title: typography.title,
  body: typography.body,
  'body-strong': typography['body-strong'],
  label: typography.label,
  caption: typography.caption,
});

// Text follows the phone's font size up to 200%. The 40 figure stops at 1.5 times, so the one big
// amount on a screen still fits a narrow phone (DESIGN.md, Typography).
const largestScale: Partial<Record<TextVariant, number>> = { figure: 1.5 };

export function Text({ variant = 'body', color = 'ink', style, ...rest }: TextProps) {
  return (
    <NativeText
      maxFontSizeMultiplier={largestScale[variant] ?? 2}
      {...rest}
      style={[variants[variant], { color: colors[color] }, style]}
    />
  );
}
