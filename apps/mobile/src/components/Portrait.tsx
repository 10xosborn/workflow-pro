import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { colors, rounded } from '@/theme/tokens';

import { Icon } from './Icon';
import { Text } from './Text';

const sizes = { row: { width: 36, height: 48 }, large: { width: 96, height: 128 } } as const;

export type PortraitProps = {
  name: string;
  /** A real photo of the person. Without one, their initials show on blue-50. */
  photoUri?: string;
  size?: keyof typeof sizes;
};

// "Kofi Mensah" is "KM"; "Kofi" is "K".
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
}

/** People are shown as 3:4 portraits, like an ID card (DESIGN.md, Layout). Never a random colour. */
export function Portrait({ name, photoUri, size = 'row' }: PortraitProps) {
  const box = [styles.box, sizes[size]];
  // The name beside the portrait already says who it is.
  const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const;
  if (photoUri) {
    return <Image {...hidden} source={{ uri: photoUri }} style={box} contentFit="cover" />;
  }
  const initials = initialsOf(name);
  return (
    <View {...hidden} style={[box, styles.initials]}>
      {/* With no name yet there are no initials to show, so a person stands in, never made-up letters. */}
      {initials === '' ? (
        <Icon name="user-circle" tone="blue" />
      ) : (
        <Text variant={size === 'large' ? 'title' : 'label'} color="blue">
          {initials}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: rounded.block, overflow: 'hidden' },
  initials: { backgroundColor: colors['blue-50'], alignItems: 'center', justifyContent: 'center' },
});
