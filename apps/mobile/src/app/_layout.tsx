import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import { Observe, ObserveRoot } from 'expo-observe';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Loads the app's strings before any screen asks for one.
import '@/i18n';
// Defines the outbox's background pass at start, as expo-task-manager needs (section 12).
import '@/features/outbox/background-task';
import { ScreenError } from '@/components/ScreenError';
import { routeGuards, setupStep } from '@/features/account/account';
import { useAccount } from '@/features/account/queries';
import { useSignInIntent } from '@/features/account/sign-in-intent';
import { fixturesMode } from '@/lib/app-env';
import { observeConfig } from '@/lib/observe';
import { queryClient, useAppStateFocus } from '@/lib/query-client';
import { readCacheOptions } from '@/lib/read-cache';
import { SessionProvider, useSession } from '@/lib/session';
import { colors } from '@/theme/tokens';
import { useAppFonts } from '@/theme/use-app-fonts';

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: false });

// Expo Observe's settings go in before any screen mounts, as its Expo Router integration needs
// (src/lib/observe.ts says what it sends).
Observe.configure(observeConfig);

// Every screen stands on DESIGN.md's page colour, behind and between screens too, where React
// Navigation would otherwise show its own grey (#F2F2F2) as screens move.
const navigationTheme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.page } };

// Observe's root wrapper measures the time to the first render at launch.
export default ObserveRoot.wrap(RootLayout);

function RootLayout() {
  const [fontsLoaded, fontError] = useAppFonts();
  useAppStateFocus();

  if (!fontsLoaded && !fontError) {
    return null;
  }

  // Gestures such as scrubbing through a spot's days need the gesture root around the app.
  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={navigationTheme}>
        {fixturesMode ? (
          <FixturesNavigator />
        ) : (
          // What was kept on the phone comes back first (section 12), so the app opens without signal.
          <PersistQueryClientProvider client={queryClient} persistOptions={readCacheOptions}>
            <SessionProvider>
              <AppNavigator />
            </SessionProvider>
          </PersistQueryClientProvider>
        )}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

// The splash goes on the first layout of the first real screen (DESIGN.md, Splash and Launch).
function Shown({ children, onShown }: { children: ReactNode; onShown?: () => void }) {
  return (
    <View
      style={styles.root}
      onLayout={() => {
        void SplashScreen.hideAsync();
        onShown?.();
      }}
    >
      {children}
    </View>
  );
}

// Who sees what (P1 sign-in, step 2). Signed out: the sign-in screens. Signed in with setup still
// to do: setup. Set up: the app. A screen whose guard turns false sends the person back to the
// start, which sends them on, and its history goes with it. At launch the splash stays up while
// the stored session, and then the account, load; after that, setup shows its own wait.
function AppNavigator() {
  const session = useSession();
  const userId = session.status === 'signed_in' ? session.session.user.id : null;
  const account = useAccount(userId);
  const resettingPassword = useSignInIntent((state) => state.resettingPassword);
  const [launched, setLaunched] = useState(false);

  if (!launched && (session.status === 'loading' || (userId !== null && account.isPending))) return null;

  const signedIn = userId !== null;
  const ready = signedIn && account.data !== undefined && setupStep(account.data) === 'done';
  const guards = routeGuards({ signedIn, ready, resettingPassword });
  return (
    <Shown onShown={() => setLaunched(true)}>
      <Stack screenOptions={{ headerShown: false }}>
        {/* The start (index.tsx) comes first and is open to all, so a guard that turns false lands here. */}
        <Stack.Screen name="index" />
        <Stack.Protected guard={guards.auth}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={guards.onboarding}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
        <Stack.Protected guard={guards.app}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={false}>
          <Stack.Screen name="__states" />
        </Stack.Protected>
        <Stack.Screen name="legal/[document]" />
      </Stack>
    </Shown>
  );
}

// `npm run web:fixtures` (PLAN.md section 2): the state pages, with demo data and no account.
function FixturesNavigator() {
  return (
    <Shown>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={false}>
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(onboarding)" />
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Screen name="__states" />
        <Stack.Screen name="legal/[document]" />
      </Stack>
    </Shown>
  );
}

// Any screen that throws while it draws shows ScreenError instead of a blank app. It lets the
// splash go too, which an error before the first layout would otherwise leave on screen. A caught
// error never reaches Observe's handler for unhandled ones, so it goes to Observe from here.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    Observe.reportError(error);
  }, [error]);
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
