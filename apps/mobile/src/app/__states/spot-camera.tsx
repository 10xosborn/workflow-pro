import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import { spotCameraPhotos, spotCameraStates, type SpotCameraState } from '@/dev/fixtures/spot-camera';
import { SampleSitePhoto } from '@/dev/SampleSitePhoto';
import { SpotCameraScreen } from '@/features/work/SpotCameraScreen';

const isState = (value: unknown): value is SpotCameraState => typeof value === 'string' && Object.hasOwn(spotCameraStates, value);

// A dev-only page: the spot camera in one state, at /__states/spot-camera?state=<id>. The live
// view is a sample site photo, as the plan says for the web build.
export default function SpotCameraStates() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return <Redirect href="/" />;

  const state: SpotCameraState = isState(asked) ? asked : 'framing';
  const backToWork = () => (router.canGoBack() ? router.back() : router.push('/__states/worker-contract'));
  return (
    <SpotCameraScreen
      view={spotCameraStates[state]}
      viewfinder={<SampleSitePhoto {...spotCameraPhotos.view} />}
      reference={<SampleSitePhoto {...spotCameraPhotos.reference} />}
      still={<SampleSitePhoto {...spotCameraPhotos.view} />}
      onBack={backToWork}
      onTakePhoto={() => router.setParams({ state: 'captured' })}
      onRetake={() => router.setParams({ state: 'framing' })}
      onUsePhoto={backToWork}
      onOpenSettings={() => {
        Linking.openSettings().catch(() => {});
      }}
    />
  );
}
