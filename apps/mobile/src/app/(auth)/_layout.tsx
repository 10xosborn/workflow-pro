import { Stack } from 'expo-router';

// The sign-in screens, in the order they open. A link straight to a later screen gets the welcome
// screen beneath it, so Back still leads somewhere.
export const unstable_settings = { anchor: 'welcome' };

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="phone" />
      <Stack.Screen name="code" />
      <Stack.Screen name="email" />
      <Stack.Screen name="email-code" />
      <Stack.Screen name="forgot-password" />
      <Stack.Screen name="reset-password" />
    </Stack>
  );
}
