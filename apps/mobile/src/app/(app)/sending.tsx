import { useRouter } from 'expo-router';

import { useOutbox } from '@/features/outbox/OutboxProvider';
import { sendingRowOf } from '@/features/outbox/sending';
import { SendingScreen } from '@/features/outbox/SendingScreen';
import { goBack } from '@/lib/back';
import { useOnline } from '@/lib/use-online';

// What's on this phone still to send, and what wasn't accepted (section 12; ENG-15).
export default function SendingRoute() {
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
