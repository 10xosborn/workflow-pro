import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { pinStates, type PinState } from '@/dev/fixtures/pin';
import { PinCaptureScreen } from '@/features/work/PinCaptureScreen';
import { ProposeSpotScreen } from '@/features/work/ProposeSpotScreen';

const isState = (value: unknown): value is PinState => typeof value === 'string' && Object.hasOwn(pinStates, value);

// The site lead's tools in one state, at /__states/pin?state=<id>: placing the pin, then proposing
// a spot, whose next step is the reference camera.
export default function PinPage() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const state: PinState = isState(asked) ? asked : 'looking';
  const entry: { pin?: Parameters<typeof PinCaptureScreen>[0]['view']; offline?: boolean; spot?: { name: string; taken?: boolean } } = pinStates[state];
  const back = () => (router.canGoBack() ? router.back() : router.push('/__states/worker-contract'));
  if (entry.spot) {
    return (
      <ProposeSpotScreen
        projectName="House at Kasoa"
        name={entry.spot.name}
        error={entry.spot.taken ? t('refusal.spotNameTaken') : undefined}
        onChangeName={() => router.setParams({ state: 'propose-spot-named' })}
        onContinue={() => router.push({ pathname: '/__states/spot-camera', params: { state: 'reference' } })}
        onBack={back}
      />
    );
  }
  return (
    <PinCaptureScreen
      view={entry.pin ?? pinStates.looking.pin}
      offline={entry.offline}
      onBack={back}
      onPropose={() => router.setParams({ state: 'sending' })}
      onTryAgain={() => router.setParams({ state: 'looking' })}
      onRetry={() => router.setParams({ state: 'looking' })}
    />
  );
}
