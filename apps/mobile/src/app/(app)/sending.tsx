import { useRouter } from 'expo-router';

import { useOutbox } from '@/features/outbox/OutboxProvider';
import { sendingRowOf } from '@/features/outbox/sending';
import { SendingScreen } from '@/features/outbox/SendingScreen';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

// What's on this phone still to send, and what wasn't accepted (section 12; ENG-15).
export default function SendingRoute() {
  const session = useSession();
  // The outbox exists only with a session: signing out on this screen leaves it, not the app.
  if (session.status !== 'signed_in') return null;
  return <Sending />;
}

function Sending() {
  const router = useRouter();
  const online = useOnline();
  const outbox = useOutbox();
  return (
    <SendingScreen
      view={outbox.ready ? { status: 'ready', waiting: outbox.waiting.map(sendingRowOf), notAccepted: outbox.notAccepted.map(sendingRowOf) } : { status: 'loading' }}
      offline={!online}
      onBack={() => goBack(router)}
      onSendAgain={(id) => void outbox.sendAgain(id)}
      onDismiss={(id) => void outbox.dismiss(id)}
    />
  );
}
