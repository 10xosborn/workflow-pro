import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { colors } from '@/theme/tokens';

import { Text } from './Text';

export type Peg = { label: string; done: boolean };

export type MasonsLineProps = {
  /** The steps from start to finish, in order. */
  pegs: Peg[];
  /**
   * In pilot mode no money moves through the app, so done pegs are ink, never green. In the
   * normal mode a done peg is green with a check, because money moved (DESIGN.md, Stepper).
   */
  pilot: boolean;
  /** What a screen reader says, such as "Milestone 2: 2 of 5 steps done". */
  accessibilityLabel: string;
};

const lineHeight = 28;
const lineY = 12;
const pegRadius = 7;
const sag = 8;
const labelRow = 20;

/**
 * DESIGN.md's mason's line: a piece of work as one line of pegs. Done stretches are taut ink;
 * stretches still to come sag as dashes. Labels take turns below and above the line, so each
 * has room to sit under its own peg on a phone.
 */
export function MasonsLine({ pegs, pilot, accessibilityLabel }: MasonsLineProps) {
  const [width, setWidth] = useState(0);
  const column = pegs.length > 0 ? width / pegs.length : 0;
  const xOf = (index: number) => column * (index + 0.5);
  const doneColour = pilot ? colors.ink : colors.green;

  const label = (peg: Peg, index: number) => {
    const labelWidth = Math.min(column * 2, 140);
    const centred = xOf(index) - labelWidth / 2;
    const left = Math.min(Math.max(centred, 0), width - labelWidth);
    const align = left > centred ? 'left' : left < centred ? 'right' : 'center';
    return (
      <Text
        key={peg.label}
        variant="caption"
        color={peg.done ? 'ink' : 'ink-secondary'}
        numberOfLines={1}
        style={[styles.label, { left, width: labelWidth, textAlign: align }]}
      >
        {peg.label}
      </Text>
    );
  };

  return (
    <View role="img" aria-label={accessibilityLabel} accessible onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.labels}>{width > 0 ? pegs.map((peg, index) => (index % 2 === 1 ? label(peg, index) : null)) : null}</View>
      <View style={{ height: lineHeight }}>
        {width > 0 ? (
          <Svg width={width} height={lineHeight}>
            {pegs.slice(1).map((peg, index) => {
              const from = xOf(index);
              const to = xOf(index + 1);
              // A stretch is taut once the peg it reaches is done.
              return peg.done ? (
                <Path key={peg.label} d={`M${from} ${lineY}H${to}`} stroke={colors.ink} strokeWidth={3} />
              ) : (
                <Path
                  key={peg.label}
                  d={`M${from} ${lineY}Q${(from + to) / 2} ${lineY + sag * 2} ${to} ${lineY}`}
                  stroke={colors['ink-secondary']}
                  strokeWidth={2}
                  strokeDasharray="6 5"
                  fill="none"
                />
              );
            })}
            {pegs.map((peg, index) =>
              peg.done ? (
                <Circle key={peg.label} cx={xOf(index)} cy={lineY} r={pegRadius} fill={doneColour} />
              ) : (
                <Circle key={peg.label} cx={xOf(index)} cy={lineY} r={pegRadius - 1} fill={colors.white} stroke={colors['ink-secondary']} strokeWidth={2} />
              ),
            )}
            {/* Done pegs carry a check in the normal mode, where green means money moved. */}
            {pilot
              ? null
              : pegs.map((peg, index) =>
                  peg.done ? (
                    <Path
                      key={`check-${peg.label}`}
                      d={`M${xOf(index) - 3.5} ${lineY}l2.5 2.5l4.5-5`}
                      stroke={colors.white}
                      strokeWidth={2}
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null,
                )}
          </Svg>
        ) : null}
      </View>
      <View style={styles.labels}>{width > 0 ? pegs.map((peg, index) => (index % 2 === 0 ? label(peg, index) : null)) : null}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  labels: { height: labelRow },
  label: { position: 'absolute', top: 0 },
});
