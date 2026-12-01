import { Stack } from 'expo-router';

import { OutboxProvider } from '@/features/outbox/OutboxProvider';
import { useSession } from '@/lib/session';

// The app, once setup is done: the account screen (P1), the employer's projects and the worker's
// My work (P2), the check-ins and photos saved on the phone until they send (P3), and the worker's
// profile, built a step at a time (slice 1.2).
export const unstable_settings = { anchor: 'account' };

export default function AppLayout() {
  const session = useSession();
  const stack = (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="account" />
      <Stack.Screen name="delete-account" />
      <Stack.Screen name="settings/consents" />
      <Stack.Screen name="sending" />
      <Stack.Screen name="projects/index" />
      <Stack.Screen name="projects/new" />
      <Stack.Screen name="projects/[id]/index" />
      <Stack.Screen name="projects/[id]/edit" />
      <Stack.Screen name="projects/[id]/site-lead" />
      <Stack.Screen name="projects/[id]/pin" />
      <Stack.Screen name="projects/[id]/spots/[spotId]/index" />
      <Stack.Screen name="projects/[id]/spots/[spotId]/review" />
      <Stack.Screen name="work/index" />
      <Stack.Screen name="work/[id]/index" />
      <Stack.Screen name="work/[id]/check-in" />
      <Stack.Screen name="work/[id]/camera/[spotId]" />
      <Stack.Screen name="work/[id]/pin" />
      <Stack.Screen name="work/[id]/spots/new" />
      <Stack.Screen name="work/[id]/spots/[spotId]/reference" />
      <Stack.Screen name="profile/index" />
      <Stack.Screen name="profile/build/[step]" />
    </Stack>
  );
  // The guard opens these screens only with a session; each account's commands send only under it.
  if (session.status !== 'signed_in') return stack;
  return (
    <OutboxProvider key={session.session.user.id} userId={session.session.user.id}>
      {stack}
    </OutboxProvider>
  );
}
