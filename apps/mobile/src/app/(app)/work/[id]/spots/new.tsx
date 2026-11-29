import { useLocalSearchParams } from 'expo-router';

import { SpotReferenceFlow } from '@/features/work/SpotReferenceFlow';
import { useSession } from '@/lib/session';

export default function ProposeSpotRoute() {
  const session = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in' || typeof id !== 'string') return null;
  return <SpotReferenceFlow contractId={id} />;
}
