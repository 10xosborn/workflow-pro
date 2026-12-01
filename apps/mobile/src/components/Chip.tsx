import { StyleSheet } from 'react-native';

import { colors, components, spacing } from '@/theme/tokens';

import { Sink } from './Sink';
import { Text } from './Text';

export type ChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** What a screen reader says, when the word on the chip is short, such as "Monday" for "Mon". */
  accessibilityLabel?: string;
  disabled?: boolean;
  testID?: string;
};

const face = components['chip-filter'];
const chosen = components['chip-filter-selected'];

/**
 * A filter chip (DESIGN.md, Components): 32 high inside a 48 target. Unselected it's a white face
 * with a block-base edge; chosen, it's orange with ink words. It reads out as a checkbox, so colour
 * is never the only signal.
 */
export function Chip({ label, selected, onPress, accessibilityLabel, disabled, testID }: ChipProps) {
  // Switched off, a chip looks it (DESIGN.md, Components): a page-coloured face with a line edge and
  // secondary words. A chosen chip keeps its orange, so what's chosen still shows.
  const off = disabled === true && !selected;
  return (
    <Sink
      faceStyle={[styles.face, selected ? styles.chosen : off ? styles.off : styles.plain]}
      baseColor={disabled ? null : selected ? chosen.baseColor : colors['block-base']}
      radius={face.rounded}
      onPress={onPress}
      role="checkbox"
      checked={selected}
      label={accessibilityLabel}
      disabled={disabled}
      testID={testID}
      style={styles.target}
    >
      <Text variant="label" color={off ? 'ink-secondary' : 'ink'}>
        {label}
      </Text>
    </Sink>
  );
}

const styles = StyleSheet.create({
  // The face is 32 high; the control around it makes the touch target 48 (DESIGN.md, Layout).
  target: { paddingVertical: (48 - face.height - components.block.baseHeight) / 2 },
  face: { height: face.height, justifyContent: 'center', paddingHorizontal: spacing.md, borderWidth: 2 },
  plain: { backgroundColor: face.backgroundColor, borderColor: face.borderColor },
  chosen: { backgroundColor: chosen.backgroundColor, borderColor: chosen.backgroundColor },
  off: { backgroundColor: colors.page, borderColor: colors.line },
});
