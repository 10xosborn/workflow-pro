import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { components } from '@/theme/tokens';

import { Sink } from './Sink';

const block = components.block;
const InsideBlock = createContext(false);

export type BlockProps = {
  children: ReactNode;
  /** With `onPress` the whole block is one control and presses in. */
  onPress?: () => void;
  /** What a screen reader says for a block that can be pressed. */
  accessibilityLabel?: string;
  /** Photos run edge to edge: pass `false` and pad the rest yourself. */
  padded?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** DESIGN.md's card: a white face on a hard base. Never nested, never with a coloured edge. */
export function Block({ children, onPress, accessibilityLabel, padded = true, testID, style }: BlockProps) {
  const nested = useContext(InsideBlock);
  if (__DEV__ && nested) {
    throw new Error('A Block is inside another Block. DESIGN.md: no block inside a block, ever.');
  }
  return (
    <Sink
      faceStyle={[styles.face, padded && styles.padded]}
      baseColor={block.baseColor}
      radius={block.rounded}
      onPress={onPress}
      label={accessibilityLabel}
      testID={testID}
      style={style}
    >
      <InsideBlock.Provider value>{children}</InsideBlock.Provider>
    </Sink>
  );
}

const styles = StyleSheet.create({
  face: { backgroundColor: block.backgroundColor, overflow: 'hidden' },
  padded: { padding: block.padding },
});
