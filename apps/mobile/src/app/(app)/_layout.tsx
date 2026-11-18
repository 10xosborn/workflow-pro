import { Stack } from 'expo-router';

// The app, once setup is done. In P1 it's the account screen; the project and contract screens
// join it in P2 and P3. A link straight to a later screen gets the account screen beneath it.
export const unstable_settings = { anchor: 'account' };

export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="account" />
      <Stack.Screen name="delete-account" />
    </Stack>
  );
}
