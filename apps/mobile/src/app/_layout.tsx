import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Loads the app's strings before any screen asks for one.
import '@/i18n';
import { ScreenError } from '@/components/ScreenError';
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

// Any screen that throws while it draws shows ScreenError instead of a blank app. It lets the
// splash go too, which an error before the first layout would otherwise leave on screen.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.root} onLayout={() => SplashScreen.hideAsync()}>
      <ScreenError onRetry={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
