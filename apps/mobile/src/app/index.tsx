import { StyleSheet, Text, View } from 'react-native';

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
    backgroundColor: '#FFFFFF',
  },
  name: {
    color: '#111111',
    fontSize: 28,
    fontWeight: '700',
  },
});
