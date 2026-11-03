import { StyleSheet, Text, View } from 'react-native';

import { colors, typography } from '@/theme/tokens';

export default function Index() {
  return (
    <View style={styles.screen}>
      <Text style={styles.name}>WorkFlow Pro</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  name: {
    ...typography.title,
    color: colors.ink,
  },
});
