import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Linking } from 'react-native';

import { checkInStates, mapsUrl, type CheckInState } from '@/dev/fixtures/check-in';
import { CheckInScreen } from '@/features/work/CheckInScreen';

const isState = (value: unknown): value is CheckInState => typeof value === 'string' && Object.hasOwn(checkInStates, value);

// Check-in in one state, at /__states/check-in?state=<id>. From "improving" the demo settles to
// "checked-in" after a moment, to show the plumb bob and the dot coming to rest.
export default function CheckInPage() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const state: CheckInState = isState(asked) ? asked : 'improving';

  useEffect(() => {
    if (state !== 'improving') return undefined;
    const timer = setTimeout(() => router.setParams({ state: 'checked-in' }), 2400);
    return () => clearTimeout(timer);
  }, [state]);

  const set = (next: CheckInState) => () => router.setParams({ state: next });
  const backToWork = () => (router.canGoBack() ? router.back() : router.push('/__states/worker-contract'));
  return (
    <CheckInScreen
      view={checkInStates[state]}
      onBack={backToWork}
      onCheckIn={set('checked-in')}
      onTryAgain={set('improving')}
      onCheckInAnyway={backToWork}
      onRetry={state === 'error' ? set('improving') : undefined}
      onOpenMaps={() => {
        Linking.openURL(mapsUrl).catch(() => {});
      }}
      // The consent settings in their state; the phone's settings stand for coming back with it allowed.
      onOpenConsent={() => router.push({ pathname: '/__states/sign-in', params: { state: 'consents-location-off' } })}
      onOpenSettings={set('improving')}
    />
  );
}
