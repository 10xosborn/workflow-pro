import { Stack } from 'expo-router';

// The app, once setup is done: the account screen (P1), the employer's projects and the worker's
// My work (P2). A link straight to a later screen gets the account screen beneath it.
export const unstable_settings = { anchor: 'account' };

export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="account" />
      <Stack.Screen name="delete-account" />
      <Stack.Screen name="projects/index" />
      <Stack.Screen name="projects/new" />
      <Stack.Screen name="projects/[id]/index" />
      <Stack.Screen name="projects/[id]/edit" />
      <Stack.Screen name="work/index" />
      <Stack.Screen name="work/[id]" />
    </Stack>
  );
}
