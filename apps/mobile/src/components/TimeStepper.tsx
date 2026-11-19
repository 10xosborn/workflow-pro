import { StyleSheet, View } from 'react-native';

import { colors, components, spacing } from '@/theme/tokens';

import { Icon } from './Icon';
import { Sink } from './Sink';
import { Text } from './Text';

export type TimeStepperProps = {
  /** Sits beside the time, such as "Starts". */
  label: string;
  /** "07:00". */
  value: string;
  onEarlier: () => void;
  onLater: () => void;
  /** What the two controls say to a screen reader, such as "Start earlier" and "Start later". */
  earlierLabel: string;
  laterLabel: string;
  disabled?: boolean;
  testID?: string;
};

/**
 * A time of day changed in half-hour steps (P2's working hours): two 48 controls either side of
 * the time in Barlow figures. No native picker is needed, and it works the same on every phone.
 */
export function TimeStepper({ label, value, onEarlier, onLater, earlierLabel, laterLabel, disabled, testID }: TimeStepperProps) {
  return (
    <View style={styles.row} testID={testID}>
      <Text variant="body" style={styles.label}>
        {label}
      </Text>
      <Step icon="minus" label={earlierLabel} onPress={onEarlier} disabled={disabled} testID={testID && `${testID}-earlier`} />
      <Text variant="figure-row" style={styles.value} aria-live="polite">
        {value}
      </Text>
      <Step icon="plus" label={laterLabel} onPress={onLater} disabled={disabled} testID={testID && `${testID}-later`} />
    </View>
  );
}

function Step({ icon, label, onPress, disabled, testID }: { icon: 'minus' | 'plus'; label: string; onPress: () => void; disabled?: boolean; testID?: string }) {
  return (
    <Sink
      faceStyle={styles.step}
      baseColor={disabled ? null : colors['block-base']}
      radius={components['button-secondary'].rounded}
      onPress={onPress}
      role="button"
      label={label}
      disabled={disabled}
      testID={testID}
    >
      <Icon name={icon} size={24} />
    </Sink>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56 },
  label: { flex: 1 },
  value: { minWidth: 64, textAlign: 'center' },
  step: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors['block-base'],
  },
});
