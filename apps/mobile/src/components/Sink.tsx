import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type NativeSyntheticEvent,
  type Role,
  type StyleProp,
  type TargetedEvent,
  type ViewStyle,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors, components } from '@/theme/tokens';

// DESIGN.md, Elevation and Motion: a face stands on a hard base. Pressing sinks the face onto the
// base in 70 ms and it springs back; on web, hovering lifts it 2 to show more base. With reduce
// motion on, nothing moves: the face dims and returns in 120 ms.
const base = components.block.baseHeight;
const lift = 2;
const pressMs = 70;
const hoverMs = 120;
const fadeMs = 120;
const springBack = { damping: 15, stiffness: 420, mass: 0.6 };
const dimmed = 0.7;

export type SinkProps = {
  /** The face: its colour, border, size and padding. */
  faceStyle: StyleProp<ViewStyle>;
  /** The colour of the hard base. `null` is a face with no base: it lies flat and can't be pressed. */
  baseColor: string | null;
  radius: number;
  /** Without `onPress` the face is still and isn't a control. */
  onPress?: () => void;
  /** A light tap from the phone as the face goes down (primary actions only). */
  haptic?: boolean;
  role?: Role;
  /** What a screen reader says, when the words on the face aren't enough. */
  label?: string;
  /** Switched off, or busy with the last press: read out as such. */
  disabled?: boolean;
  busy?: boolean;
  /** For a choice (role "radio" or "checkbox"): whether it's the chosen one. */
  checked?: boolean;
  testID?: string;
  /** Layout of the whole control, base included. */
  style?: StyleProp<ViewStyle>;
  /**
   * Space added above the face and below its base, so a small face still has a full touch target
   * (a 32-high chip in a 48 target). The base stays right under the face.
   */
  targetPadding?: number;
  children: ReactNode;
};

// The control's own padding and its base's place for a given target padding: the base stands `base`
// lower than the face, however much space surrounds them.
function padded(targetPadding: number | undefined) {
  const pad = targetPadding ?? 0;
  return pad > 0
    ? { root: { paddingTop: pad, paddingBottom: base + pad }, base: { top: base + pad, bottom: pad } }
    : { root: undefined, base: undefined };
}

/**
 * A face on its base. With `onPress` it is a control and presses in. Switched off or busy, it
 * stays the same control, so keyboard and screen-reader focus stay on it, but it takes no press.
 * Without `onPress` it stands still.
 */
export function Sink(props: SinkProps) {
  const { onPress } = props;
  if (onPress === undefined) return <Still {...props} />;
  return <Pressing {...props} onPress={onPress} />;
}

function Still({ faceStyle, baseColor, radius, role, label, disabled, busy, checked, testID, style, targetPadding, children }: SinkProps) {
  const shape = { borderRadius: radius };
  const pad = padded(targetPadding);
  return (
    <View
      // A control that is switched off or busy is still read out, with its state.
      accessible={role !== undefined}
      role={role}
      aria-label={label}
      aria-disabled={disabled}
      aria-busy={busy}
      aria-checked={checked}
      testID={testID}
      style={[styles.root, pad.root, style]}
    >
      {baseColor === null ? null : <View style={[styles.base, shape, { backgroundColor: baseColor }, pad.base]} />}
      <View style={[faceStyle, shape, baseColor === null && styles.flat]}>{children}</View>
    </View>
  );
}

// True when the browser would draw its own focus ring: focus that came from the keyboard.
function cameFromKeyboard(event: NativeSyntheticEvent<TargetedEvent>): boolean {
  if (Platform.OS !== 'web') return false;
  const target = event.nativeEvent.target as unknown as { matches?: (selector: string) => boolean };
  return target.matches?.(':focus-visible') ?? true;
}

function Pressing({
  faceStyle,
  baseColor,
  radius,
  onPress,
  haptic = false,
  role = 'button',
  label,
  disabled = false,
  busy = false,
  checked,
  testID,
  style,
  targetPadding,
  children,
}: SinkProps & { onPress: () => void }) {
  const reduceMotion = useReducedMotion();
  const sunk = useSharedValue(0);
  const lifted = useSharedValue(0);
  const [focusRing, setFocusRing] = useState(false);

  const face = useAnimatedStyle(() => {
    if (reduceMotion) return { opacity: 1 - (1 - dimmed) * sunk.get() };
    const up = lift * lifted.get();
    return { transform: [{ translateY: sunk.get() * (base + up) - up }] };
  });

  const goDown = () => {
    if (busy) return;
    if (haptic && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    sunk.set(withTiming(1, { duration: reduceMotion ? fadeMs : pressMs, reduceMotion: ReduceMotion.Never }));
  };
  const comeUp = () => {
    sunk.set(
      reduceMotion
        ? withTiming(0, { duration: fadeMs, reduceMotion: ReduceMotion.Never })
        : withSpring(0, springBack),
    );
  };

  const shape = { borderRadius: radius };
  const pad = padded(targetPadding);
  return (
    <Pressable
      role={role}
      aria-label={label}
      aria-busy={busy}
      aria-checked={checked}
      // Switched off: no press, and read out as off. Busy: read out as busy, and no second press.
      disabled={disabled}
      testID={testID}
      onPress={busy ? undefined : onPress}
      onPressIn={goDown}
      onPressOut={comeUp}
      onHoverIn={() => {
        if (!disabled && !busy) lifted.set(withTiming(1, { duration: hoverMs }));
      }}
      onHoverOut={() => lifted.set(withTiming(0, { duration: hoverMs }))}
      onFocus={(event) => setFocusRing(cameFromKeyboard(event))}
      onBlur={() => setFocusRing(false)}
      style={[styles.root, pad.root, shape, focusRing ? styles.focusRing : styles.noRing, style]}
    >
      {baseColor === null ? null : <View style={[styles.base, shape, { backgroundColor: baseColor }, pad.base]} />}
      <Animated.View style={[faceStyle, shape, baseColor === null ? styles.flat : face]}>{children}</Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The space under the face is the base's.
  root: { paddingBottom: base },
  // The base is the face's own shape, standing `base` lower.
  base: { position: 'absolute', left: 0, right: 0, top: base, bottom: 0 },
  // A face with no base lies where a pressed one would.
  flat: { transform: [{ translateY: base }] },
  focusRing: { outlineWidth: 3, outlineStyle: 'solid', outlineColor: colors.blue, outlineOffset: 3 },
  noRing: { outlineWidth: 0 },
});
