import { useLocalSearchParams } from 'expo-router';

import { SpotReferenceFlow } from '@/features/work/SpotReferenceFlow';
import { useSession } from '@/lib/session';

export default function SpotReferenceRoute() {
  const session = useSession();
  const { id, spotId } = useLocalSearchParams<{ id: string; spotId: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in' || typeof id !== 'string' || typeof spotId !== 'string') return null;
  return <SpotReferenceFlow key={spotId} contractId={id} spotId={spotId} />;
}
