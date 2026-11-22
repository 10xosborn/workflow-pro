import { router, useLocalSearchParams } from 'expo-router';

import { sendingStates, type SendingState } from '@/dev/fixtures/sending';
import { SendingScreen } from '@/features/outbox/SendingScreen';

const isState = (value: unknown): value is SendingState => typeof value === 'string' && Object.hasOwn(sendingStates, value);

// The sending list in one state, at /__states/sending?state=<id>. "Send again" and "Dismiss" both
// leave the list with what waits.
export default function SendingPage() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const state: SendingState = isState(asked) ? asked : 'mixed';
  const { view, offline } = { offline: false, ...sendingStates[state] };
  return (
    <SendingScreen
      view={view}
      offline={offline}
      onBack={() => (router.canGoBack() ? router.back() : router.push('/__states'))}
      onSendAgain={() => router.setParams({ state: 'waiting' })}
      onDismiss={() => router.setParams({ state: 'waiting' })}
    />
  );
}
