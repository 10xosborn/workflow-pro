import { useLocalSearchParams } from 'expo-router';

import { SpotCameraFlow } from '@/features/work/SpotCameraFlow';
import { useSession } from '@/lib/session';

export default function SpotCameraRoute() {
  const session = useSession();
  const { id, spotId } = useLocalSearchParams<{ id: string; spotId: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in' || typeof id !== 'string' || typeof spotId !== 'string') return null;
  // A new camera for each spot, so nothing from the last one carries over.
  return <SpotCameraFlow key={spotId} contractId={id} spotId={spotId} />;
}
