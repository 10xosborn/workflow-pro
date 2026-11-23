import { router, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import { spotCameraPhotos, spotCameraStates, type SpotCameraState } from '@/dev/fixtures/spot-camera';
import { SampleSitePhoto } from '@/dev/SampleSitePhoto';
import { SpotCameraScreen } from '@/features/work/SpotCameraScreen';

const isState = (value: unknown): value is SpotCameraState => typeof value === 'string' && Object.hasOwn(spotCameraStates, value);

// The spot camera in one state, at /__states/spot-camera?state=<id>. The live view is a sample site
// photo, as the plan says for the web build.
export default function SpotCameraPage() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();

  const state: SpotCameraState = isState(asked) ? asked : 'framing';
  const backToWork = () => (router.canGoBack() ? router.back() : router.push('/__states/worker-contract'));
  return (
    <SpotCameraScreen
      // The site lead's reference camera shares the screen, with nothing to line up with.
      mode={state.startsWith('reference') ? 'reference' : 'spot'}
      view={spotCameraStates[state]}
      viewfinder={<SampleSitePhoto {...spotCameraPhotos.view} />}
      reference={<SampleSitePhoto {...spotCameraPhotos.reference} />}
      still={<SampleSitePhoto {...spotCameraPhotos.view} />}
      onBack={backToWork}
      onTakePhoto={() => router.setParams({ state: state.startsWith('reference') ? 'reference-captured' : 'captured' })}
      onRetake={() => router.setParams({ state: state.startsWith('reference') ? 'reference' : 'framing' })}
      onUsePhoto={backToWork}
      onChangeCaption={() => router.setParams({ state: 'captured-caption' })}
      onOpenSettings={() => {
        Linking.openSettings().catch(() => {});
      }}
      onCheckIn={() => router.push({ pathname: '/__states/check-in', params: { state: 'improving' } })}
      onOpenConsent={() => router.push({ pathname: '/__states/sign-in', params: { state: 'consents-on' } })}
      onRetry={() => router.setParams({ state: 'framing' })}
    />
  );
}
