import { StyleSheet, View } from 'react-native';

import { colors, components, spacing } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Sink } from './Sink';
import { Text } from './Text';

export type ChoiceBlockProps = {
  title: string;
  /** One line on what the choice means. */
  detail?: string;
  icon?: IconName;
  selected: boolean;
  onPress: () => void;
  testID?: string;
};

/**
 * One choice of several, such as finding work or hiring: a block that presses in. The chosen one
 * gets a 2 blue edge and a filled check; orange stays for the screen's one action (DESIGN.md).
 * Put the choices in a view with role "radiogroup".
 */
export function ChoiceBlock({ title, detail, icon, selected, onPress, testID }: ChoiceBlockProps) {
  return (
    <Sink
      faceStyle={[styles.face, selected && styles.chosen]}
      baseColor={components.block.baseColor}
      radius={components.block.rounded}
      onPress={onPress}
      role="radio"
      checked={selected}
      testID={testID}
    >
      {icon ? <Icon name={icon} /> : null}
      <View style={styles.words}>
        <Text variant="body-strong">{title}</Text>
        {detail ? (
          <Text variant="body" color="ink-secondary">
            {detail}
          </Text>
        ) : null}
      </View>
      <Icon name={selected ? 'check-circle' : 'circle'} tone={selected ? 'blue' : 'ink-secondary'} />
    </Sink>
  );
}

const styles = StyleSheet.create({
  // Worker-facing rows are at least 64 high (DESIGN.md, Layout). The 2 edge is always drawn, white
  // when not chosen, so choosing doesn't shift the words.
  face: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: 14,
    borderWidth: 2,
    borderColor: components.block.backgroundColor,
    backgroundColor: components.block.backgroundColor,
  },
  chosen: { borderColor: colors.blue },
  words: { flex: 1, gap: 2 },
});
