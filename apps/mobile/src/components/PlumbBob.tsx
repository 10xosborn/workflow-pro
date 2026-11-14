import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';

import { colors } from '@/theme/tokens';

// DESIGN.md, Motion: the wait for one fact (a GPS fix, a payment confirming, an upload finishing).
// It swings 7 degrees each way, 650 ms a side, and settles only when the fact is true. With reduce
// motion on it hangs still. Nothing in the app spins.
const swing = 7;
const sideMs = 650;
const settle = { damping: 10, stiffness: 180 };

// The drawing is 72 wide and 88 tall and hangs from the top of its string.
const drawing = { width: 72, height: 88 };

const tones = {
  // Ink line on light surfaces, as the interface icons are drawn.
  light: { line: colors.ink, fill: colors['blue-100'] },
  // On orange the line stays ink and the weight is solid.
  'on-orange': { line: colors['on-orange'], fill: colors['on-orange'] },
  // On blue and on red, white over the darker colour.
  'on-blue': { line: colors.white, fill: colors['blue-900'] },
  'on-red': { line: colors.white, fill: colors['red-base'] },
} as const;

export type PlumbBobProps = {
  /** True once the fact has arrived: the bob comes to rest. */
  settled?: boolean;
  /** Height in points: 88 beside a sentence, 24 in a button. */
  size?: number;
  tone?: keyof typeof tones;
  /**
   * What a screen reader says while it waits, such as "Finding your location". Leave it out where
   * the control around it already says it's busy, as a loading button does.
   */
  accessibilityLabel?: string;
  testID?: string;
};

export function PlumbBob({ settled = false, size = drawing.height, tone = 'light', accessibilityLabel, testID }: PlumbBobProps) {
  const reduceMotion = useReducedMotion();
  const angle = useSharedValue(reduceMotion || settled ? 0 : -swing);

  useEffect(() => {
    if (reduceMotion) {
      angle.set(0);
    } else if (settled) {
      angle.set(withSpring(0, settle));
    } else {
      angle.set(-swing);
      angle.set(withRepeat(withTiming(swing, { duration: sideMs, easing: Easing.inOut(Easing.sin) }), -1, true));
    }
    return () => cancelAnimation(angle);
  }, [angle, reduceMotion, settled]);

  const hanging = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.get()}deg` }] }));
  const { line, fill } = tones[tone];
  const width = (size * drawing.width) / drawing.height;

  const spoken =
    accessibilityLabel === undefined
      ? ({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const)
      : ({ accessible: true, role: 'progressbar', 'aria-label': accessibilityLabel, 'aria-busy': !settled } as const);

  return (
    <View {...spoken} testID={testID} style={{ width, height: size }}>
      <Animated.View style={[styles.pivot, hanging]}>
        <Svg width={width} height={size} viewBox={`0 0 ${drawing.width} ${drawing.height}`}>
          <Path d="M36 0V30" stroke={line} strokeWidth={2.5} />
          <Rect x={30} y={28} width={12} height={6} rx={2} fill={line} />
          <Path d="M26 36H46V46L36 72L26 46Z" fill={fill} stroke={line} strokeWidth={2.5} strokeLinejoin="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // It swings from where the string is held: the middle of the top edge.
  pivot: { transformOrigin: 'top' },
});
