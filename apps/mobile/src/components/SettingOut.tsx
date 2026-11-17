import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';

import { colors, typography } from '@/theme/tokens';

/** Where the phone is: metres from the site pin, the bearing from the pin in degrees, and the fix's accuracy. */
export type Fix = { metres: number; bearing: number; accuracy: number };

export type PinMark =
  | { kind: 'confirmed'; ringMetres: number }
  // A proposed pin and a pin placed by hand draw their ring dashed; by hand, the ring is wider.
  | { kind: 'proposed'; ringMetres: number; label: string }
  | { kind: 'by-hand'; ringMetres: number }
  | { kind: 'none' };

export type SettingOutProps = {
  pin: PinMark;
  /** No fix yet: the drawing shows the pin and its ring only. */
  fix?: Fix;
  /** The fix is good and counts: the dot settles into place. */
  settled: boolean;
  /** What a screen reader says, such as the sentence beside the plumb bob. */
  accessibilityLabel: string;
};

const settle = { damping: 18, stiffness: 160 };
const dotSize = 14;

/**
 * DESIGN.md's setting-out drawing for check-in: the site pin, the allowed ring, your dot and its
 * accuracy circle, drawn like pegs and string lines on a plot. No map tiles.
 */
export function SettingOut({ pin, fix, settled, accessibilityLabel }: SettingOutProps) {
  const reduceMotion = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const cx = width / 2;
  const cy = height / 2;
  const half = Math.min(width, height) / 2;

  // Metres to points: the ring fills about half the drawing, unless the phone is further out.
  // A ring of 0 m would leave nothing to scale the drawing by.
  const ringMetres = pin.kind === 'none' ? 50 : Math.max(pin.ringMetres, 1);
  const reach = fix ? fix.metres + fix.accuracy : 0;
  const scale = half > 0 ? Math.min((half * 0.56) / ringMetres, reach > 0 ? (half - 10) / reach : Infinity) : 0;
  const ringR = ringMetres * scale;

  const target = fix
    ? {
        x: cx + fix.metres * Math.sin((fix.bearing * Math.PI) / 180) * scale,
        y: cy - fix.metres * Math.cos((fix.bearing * Math.PI) / 180) * scale,
        r: Math.max(fix.accuracy * scale, dotSize / 2 + 2),
      }
    : { x: cx, y: cy, r: 0 };

  const x = useSharedValue(target.x);
  const y = useSharedValue(target.y);
  const r = useSharedValue(target.r);
  useEffect(() => {
    if (reduceMotion || !settled) {
      x.set(target.x);
      y.set(target.y);
      r.set(target.r);
    } else {
      x.set(withSpring(target.x, settle));
      y.set(withSpring(target.y, settle));
      r.set(withSpring(target.r, settle));
    }
  }, [r, reduceMotion, settled, target.r, target.x, target.y, x, y]);

  const accuracyCircle = useAnimatedStyle(() => ({
    width: r.get() * 2,
    height: r.get() * 2,
    borderRadius: r.get(),
    transform: [{ translateX: x.get() - r.get() }, { translateY: y.get() - r.get() }],
  }));
  const dot = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() - dotSize / 2 }, { translateY: y.get() - dotSize / 2 }],
  }));

  return (
    <View
      role="img"
      aria-label={accessibilityLabel}
      accessible
      style={styles.drawing}
      onLayout={(event) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {/* String lines through the pin, as on a set-out plot. */}
          <Line x1={0} y1={cy} x2={width} y2={cy} stroke={colors.line} strokeWidth={1} />
          <Line x1={cx} y1={0} x2={cx} y2={height} stroke={colors.line} strokeWidth={1} />
          {pin.kind === 'none' ? null : (
            <>
              <Circle
                cx={cx}
                cy={cy}
                r={ringR}
                fill="none"
                stroke={colors.blue}
                strokeWidth={2}
                strokeDasharray={pin.kind === 'confirmed' ? undefined : pin.kind === 'by-hand' ? '10 6' : '6 6'}
              />
              {/* The pin: a peg where the string lines cross. */}
              <Line x1={cx - 7} y1={cy - 7} x2={cx + 7} y2={cy + 7} stroke={colors.ink} strokeWidth={2.5} />
              <Line x1={cx - 7} y1={cy + 7} x2={cx + 7} y2={cy - 7} stroke={colors.ink} strokeWidth={2.5} />
              {pin.kind === 'proposed' ? (
                <SvgText
                  x={cx}
                  y={cy - ringR - 8}
                  textAnchor="middle"
                  fill={colors.blue}
                  fontFamily={typography.label.fontFamily}
                  fontWeight={typography.label.fontWeight}
                  fontSize={typography.label.fontSize}
                >
                  {pin.label}
                </SvgText>
              ) : null}
            </>
          )}
        </Svg>
      ) : null}
      {fix && width > 0 ? (
        <>
          <Animated.View style={[styles.accuracy, accuracyCircle]} />
          <Animated.View style={[styles.dot, dot]} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  drawing: { width: '100%', aspectRatio: 5 / 4, overflow: 'hidden' },
  accuracy: { position: 'absolute', left: 0, top: 0, backgroundColor: 'rgba(0, 78, 137, 0.12)', borderWidth: 1.5, borderColor: colors.blue },
  dot: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: dotSize,
    height: dotSize,
    borderRadius: dotSize / 2,
    backgroundColor: colors.blue,
    borderWidth: 2,
    borderColor: colors.white,
  },
});
