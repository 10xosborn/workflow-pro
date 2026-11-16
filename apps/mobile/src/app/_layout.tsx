import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Loads the app's strings before any screen asks for one.
import '@/i18n';
import { useAppFonts } from '@/theme/use-app-fonts';

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: false });

export default function RootLayout() {
  const [fontsLoaded, fontError] = useAppFonts();

  if (!fontsLoaded && !fontError) {
    return null;
  }

  // Gestures such as scrubbing through a spot's days need the gesture root around the app.
  return (
    <GestureHandlerRootView style={styles.root} onLayout={() => SplashScreen.hideAsync()}>
      <Stack screenOptions={{ headerShown: false }} />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
