import { formatGhs } from '@workflow-pro/shared';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, components } from '@/theme/tokens';

import { Icon } from './Icon';
import { Money } from './Money';
import { PlumbBob } from './PlumbBob';
import { Sink } from './Sink';
import { Text, type ColorToken } from './Text';

// DESIGN.md, Components: primary is orange with an ink label, and a screen has one, in the slab.
// Secondary is white with a 2 ink border. Destructive is red with a white label. Never a pill.
const kinds = {
  primary: { face: components['button-primary'], ink: 'on-orange', money: 'on-orange', bob: 'on-orange' },
  secondary: { face: components['button-secondary'], ink: 'ink', money: 'money', bob: 'light' },
  destructive: { face: components['button-destructive'], ink: 'white', money: 'on-red', bob: 'on-red' },
} as const satisfies Record<string, { face: { backgroundColor: string; baseColor: string; rounded: number; height: number }; ink: ColorToken; money: string; bob: string }>;

export type ButtonProps = {
  /** A verb naming the outcome: "Approve and pay Kofi", not "OK". */
  label: string;
  onPress: () => void;
  kind?: keyof typeof kinds;
  /** `large` is 56 high and as wide as its place; `small` is 48 high, for rows, and as wide as its label. */
  size?: 'large' | 'small';
  /** What stands on the right of a large button: the amount the press moves, or an arrow. */
  trailing?: { pesewas: number } | 'arrow' | 'none';
  disabled?: boolean;
  /** The label stays and a small plumb bob takes the right-hand place until the work is done. */
  loading?: boolean;
  /** What a screen reader says when the words alone don't say what the button acts on, such as
   * "Edit about you" for one of several "Edit" buttons. */
  accessibilityLabel?: string;
  testID?: string;
};

export function Button({ label, onPress, kind = 'secondary', size = 'large', trailing, disabled = false, loading = false, accessibilityLabel, testID }: ButtonProps) {
  const { face, ink, money, bob } = kinds[kind];
  const large = size === 'large';
  // A primary button points on to where it leads, unless it can't be pressed.
  const right = large ? (trailing ?? (kind === 'primary' && !disabled ? 'arrow' : 'none')) : 'none';
  const words: ColorToken = disabled ? 'ink-secondary' : ink;

  // Secondary has its 2 ink edge; any kind switched off has a 2 `line` edge (DESIGN.md, Components),
  // so its shape still shows on the page, whose colour its face shares.
  const edged = kind === 'secondary' || disabled;
  const faceStyle = [
    styles.face,
    large ? styles.large : styles.small,
    { backgroundColor: disabled ? colors.page : face.backgroundColor },
    edged && (large ? styles.borderedLarge : styles.borderedSmall),
    disabled && styles.switchedOff,
    (loading || right !== 'none') && large ? styles.spread : styles.centred,
  ];

  return (
    <Sink
      faceStyle={faceStyle}
      baseColor={disabled ? null : face.baseColor}
      radius={face.rounded}
      // Busy, the button stands on its base and takes no other press; switched off, it lies flat.
      // Either way it stays the same control, so focus doesn't jump.
      onPress={onPress}
      haptic={kind === 'primary'}
      role="button"
      // The words and the amount are separate texts; read them as one phrase.
      label={accessibilityLabel ?? (right !== 'arrow' && right !== 'none' ? `${label}, ${formatGhs(right.pesewas)}` : undefined)}
      disabled={disabled}
      busy={loading}
      testID={testID}
      style={large ? undefined : styles.hug}
    >
      <Text variant={large ? 'body-strong' : 'label'} color={words} style={styles.label}>
        {label}
      </Text>
      {loading ? (
        <PlumbBob size={large ? 28 : 24} tone={bob} />
      ) : right === 'arrow' ? (
        <Icon name="arrow-right" tone={words} />
      ) : right === 'none' ? null : (
        <Money pesewas={right.pesewas} tone={disabled ? 'muted' : money} />
      )}
    </Sink>
  );
}

export type TextLinkProps = {
  label: string;
  onPress: () => void;
  /** The name a screen reader hears, when the label needs its context, such as whose role it changes. */
  accessibilityLabel?: string;
  testID?: string;
};

/** The fourth kind: a blue, underlined link, for the quiet way out of a screen. */
export function TextLink({ label, onPress, accessibilityLabel, testID }: TextLinkProps) {
  return (
    <Pressable role="link" aria-label={accessibilityLabel} onPress={onPress} testID={testID} style={styles.link}>
      {({ pressed }) => (
        <View style={pressed && styles.pressedLink}>
          <Text variant="body-strong" color={pressed ? 'blue-900' : 'blue'} style={styles.underlined}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  large: { minHeight: 56, paddingVertical: 14, paddingHorizontal: 18 },
  small: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 14 },
  // The 2 ink border is drawn inside the face, so the padding gives it room.
  borderedLarge: { borderWidth: 2, borderColor: components['button-secondary'].borderColor, paddingVertical: 12, paddingHorizontal: 16 },
  borderedSmall: { borderWidth: 2, borderColor: components['button-secondary'].borderColor, paddingVertical: 8, paddingHorizontal: 12 },
  switchedOff: { borderColor: colors.line },
  spread: { justifyContent: 'space-between' },
  centred: { justifyContent: 'center' },
  hug: { alignSelf: 'flex-start' },
  // A long label wraps and the button grows; it is never cut short.
  label: { flexShrink: 1 },
  // At least 48 high, so the link is a full touch target.
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  pressedLink: { opacity: 0.8 },
  underlined: { textDecorationLine: 'underline' },
});
