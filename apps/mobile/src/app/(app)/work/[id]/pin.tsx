import { useLocalSearchParams } from 'expo-router';

import { PinCaptureFlow } from '@/features/work/PinCaptureFlow';
import { useSession } from '@/lib/session';

export default function PinCaptureRoute() {
  const session = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in' || typeof id !== 'string') return null;
  return <PinCaptureFlow contractId={id} />;
}
