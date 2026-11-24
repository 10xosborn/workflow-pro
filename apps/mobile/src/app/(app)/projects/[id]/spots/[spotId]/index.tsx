import { useLocalSearchParams, useRouter } from 'expo-router';

import { useProjectOverview, useSpotDays } from '@/features/projects/queries';
import { spotSeriesOf, type SpotSeriesView } from '@/features/projects/spot-series';
import { SpotImage } from '@/features/projects/SpotImage';
import { SpotSeriesScreen } from '@/features/projects/SpotSeriesScreen';
import { goBack } from '@/lib/back';
import { phoneTimeZone } from '@/lib/phone-zone';
import { useOnline } from '@/lib/use-online';

// One spot, day by day (section 14; P3 build sheet, step 7), from a photo on the project screen,
// opening on the day that screen showed.
export default function SpotSeriesRoute() {
  const { id, spotId, day } = useLocalSearchParams<{ id: string; spotId: string; day?: string }>();
  const router = useRouter();
  const online = useOnline();
  const days = useSpotDays(spotId);
  const overview = useProjectOverview(id);

  let view: SpotSeriesView;
  if (days.data) {
    view = {
      status: 'ready',
      series: spotSeriesOf(days.data.pages, phoneTimeZone() ?? 'Africa/Accra', new Date()),
      offlineSince: online ? undefined : new Date(days.dataUpdatedAt).toISOString(),
      earlierDays: days.isFetchingNextPage ? 'loading' : days.isFetchNextPageError ? 'failed' : undefined,
    };
  } else {
    // While it loads, the title comes from the project screen's own read.
    const projectName = overview.data?.project.name ?? '';
    const spotName = overview.data?.spots.find((spot) => spot.spot_id === spotId)?.name ?? '';
    // Offline with nothing read yet, the read waits for signal: say so, rather than load forever.
    view = days.isError || !online ? { status: 'error', projectName, spotName } : { status: 'loading', projectName, spotName };
  }

  return (
    <SpotSeriesScreen
      view={view}
      renderPhoto={(photo) => <SpotImage path={photo.path} photoId={photo.photoId} />}
      initialDate={day ? `${day}T12:00:00Z` : undefined}
      onBack={() => goBack(router)}
      onRetry={() => void days.refetch()}
      onEarlier={() => void days.fetchNextPage()}
    />
  );
}
