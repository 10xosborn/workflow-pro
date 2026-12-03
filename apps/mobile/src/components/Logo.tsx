import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { colors, rounded } from '@/theme/tokens';

import { Icon } from './Icon';

const sides = { row: 48, large: 96 } as const;

export type LogoProps = {
  /** The logo's public link (the logos bucket). Without one, a building stands in. */
  uri?: string;
  size?: keyof typeof sides;
};

/**
 * A company's logo, square and whole: logos are drawn to be seen entire, so it is contained, never
 * cropped, on white with a hairline. People are portraits instead (Portrait).
 */
export function Logo({ uri, size = 'row' }: LogoProps) {
  const side = { width: sides[size], height: sides[size] };
  // The company's name beside the logo already says whose it is.
  const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const;
  if (uri) {
    return (
      <View {...hidden} style={[styles.box, side]}>
        <Image source={{ uri }} style={styles.fill} contentFit="contain" />
      </View>
    );
  }
  return (
    <View {...hidden} style={[styles.box, styles.none, side]}>
      <Icon name="buildings" size={size === 'large' ? 26 : 24} tone="blue" />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: rounded.block, overflow: 'hidden', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  fill: { width: '100%', height: '100%' },
  none: { backgroundColor: colors['blue-50'], borderColor: colors['blue-50'], alignItems: 'center', justifyContent: 'center' },
});
