import { router, useLocalSearchParams } from 'expo-router';

import { wayInStates, type WayInState } from '@/dev/fixtures/way-in';
import { WayInScreen } from '@/features/work/WayInScreen';

const isState = (value: unknown): value is WayInState => typeof value === 'string' && Object.hasOwn(wayInStates, value);

// The way in before the first check-in, at /__states/way-in?state=<id>. Each step's button moves on
// to the next, and the last one to the check-in, as the app does.
export default function WayInPage() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const state: WayInState = isState(asked) ? asked : 'consent';
  const backToWork = () => (router.canGoBack() ? router.back() : router.push('/__states/worker-contract'));
  return (
    <WayInScreen
      {...wayInStates[state]}
      projectName="House at Kasoa"
      onBack={backToWork}
      onAgree={() => router.setParams({ state: 'location' })}
      onContinue={() =>
        state === 'location' ? router.setParams({ state: 'camera' }) : router.push({ pathname: '/__states/check-in', params: { state: 'improving' } })
      }
      onOpenPrivacy={() => router.push({ pathname: '/__states/sign-in', params: { state: 'legal-privacy' } })}
    />
  );
}
