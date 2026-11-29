import { Stack } from 'expo-router';

// The state pages, with the picker first, so fixtures mode opens on it (PLAN.md section 2).
export const unstable_settings = { anchor: 'index' };

export default function StatesLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
