import { useLocalSearchParams } from 'expo-router';

import { CheckInFlow } from '@/features/work/CheckInFlow';
import { useSession } from '@/lib/session';

export default function CheckInRoute() {
  const session = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in' || typeof id !== 'string') return null;
  return <CheckInFlow userId={session.session.user.id} contractId={id} />;
}
