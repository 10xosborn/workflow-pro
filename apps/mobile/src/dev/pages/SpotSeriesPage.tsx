import { router, useLocalSearchParams } from 'expo-router';

import { samplePhotoFor, spotSeriesStates, type SpotSeriesState } from '@/dev/fixtures/spot-series';
import { SampleSitePhoto } from '@/dev/SampleSitePhoto';
import { SpotSeriesScreen } from '@/features/projects/SpotSeriesScreen';

const isState = (value: unknown): value is SpotSeriesState => typeof value === 'string' && Object.hasOwn(spotSeriesStates, value);

// One spot, day by day, at /__states/spot-series?spot=<id>&state=<id>.
export default function SpotSeriesPage() {
  const { state: asked, spot: askedSpot } = useLocalSearchParams<{ state?: string; spot?: string }>();

  const state: SpotSeriesState = isState(asked) ? asked : 'ready';
  const spot = askedSpot ?? 'front';
  return (
    <SpotSeriesScreen
      view={spotSeriesStates[state](spot)}
      renderPhoto={(_photo, date) => {
        const sample = samplePhotoFor(spot, date);
        return sample ? <SampleSitePhoto {...sample} /> : null;
      }}
      onBack={() => (router.canGoBack() ? router.back() : router.push('/__states/client-project'))}
      onRetry={state === 'error' ? () => router.setParams({ state: 'ready' }) : undefined}
      // Asking for earlier days shows them on their way; the demo has none to add.
      onEarlier={() => router.setParams({ state: 'earlier-loading' })}
    />
  );
}
