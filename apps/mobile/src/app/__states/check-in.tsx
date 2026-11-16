import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Linking } from 'react-native';

import { checkInStates, mapsUrl, type CheckInState } from '@/dev/fixtures/check-in';
import { CheckInScreen } from '@/features/work/CheckInScreen';

const isState = (value: unknown): value is CheckInState => typeof value === 'string' && Object.hasOwn(checkInStates, value);

// A dev-only page: check-in in one state, at /__states/check-in?state=<id>. From "improving" the
// demo settles to "checked-in" after a moment, to show the plumb bob and the dot coming to rest.
export default function CheckInStates() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const state: CheckInState = isState(asked) ? asked : 'improving';

  useEffect(() => {
    if (state !== 'improving') return undefined;
    const timer = setTimeout(() => router.setParams({ state: 'checked-in' }), 2400);
    return () => clearTimeout(timer);
  }, [state]);

  if (!__DEV__) return <Redirect href="/" />;
  const set = (next: CheckInState) => () => router.setParams({ state: next });
  const backToWork = () => (router.canGoBack() ? router.back() : router.push('/__states/worker-contract'));
  return (
    <CheckInScreen
      view={checkInStates[state]}
      onBack={backToWork}
      onCheckIn={set('checked-in')}
      onTryAgain={set('improving')}
      onCheckInAnyway={backToWork}
      onOpenMaps={() => {
        Linking.openURL(mapsUrl).catch(() => {});
      }}
    />
  );
}
