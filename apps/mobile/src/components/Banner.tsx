import { StyleSheet, View } from 'react-native';

import { components } from '@/theme/tokens';

import { Icon } from './Icon';
import { Sink } from './Sink';
import { Text } from './Text';

const banner = components['banner-info'];

export type BannerProps = {
  /** One plain sentence: a pilot notice, an offline notice or an explanation. */
  message: string;
  testID?: string;
};

/** DESIGN.md's info block: a blue-50 face on a blue-100 base, with the info icon and a sentence. */
export function Banner({ message, testID }: BannerProps) {
  return (
    <Sink faceStyle={styles.face} baseColor={banner.baseColor} radius={components.block.rounded} testID={testID}>
      <Icon name="info" />
      <View style={styles.words}>
        <Text variant="body">{message}</Text>
      </View>
    </Sink>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: 'row', gap: 12, padding: 14, backgroundColor: banner.backgroundColor },
  words: { flex: 1 },
});
