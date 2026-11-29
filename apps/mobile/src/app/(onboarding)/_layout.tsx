import { Stack } from 'expo-router';

// Setup, for a signed-in person who hasn't finished it (P1 sign-in).
export default function OnboardingLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="setup" />
    </Stack>
  );
}
