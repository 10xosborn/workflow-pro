import { router, useLocalSearchParams } from 'expo-router';

import { signInStates, type SignInState } from '@/dev/fixtures/sign-in';

const isState = (value: unknown): value is SignInState => typeof value === 'string' && Object.hasOwn(signInStates, value);

// The sign-in, setup and account screens in one state, at /__states/sign-in?state=<id>. Each
// control moves the demo on, so nothing on the page is dead.
export default function SignInPage() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const state: SignInState = isState(asked) ? asked : 'welcome-none';
  return signInStates[state]((next) => router.setParams({ state: next }));
}
