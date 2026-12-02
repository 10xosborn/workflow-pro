import { useRouter } from 'expo-router';

import { WelcomeScreen } from '@/features/account/WelcomeScreen';
import { useSignInIntent } from '@/features/account/sign-in-intent';
import { useMarkInteractive } from '@/lib/observe';
import { useOnline } from '@/lib/use-online';

export default function WelcomeRoute() {
  const router = useRouter();
  const online = useOnline();
  const { role, accountDeleted, choose, forget } = useSignInIntent();
  // Signed out, the app opens here, ready as soon as it shows.
  useMarkInteractive(true);
  return (
    <WelcomeScreen
      role={role}
      accountDeleted={accountDeleted}
      offline={!online}
      onChoose={choose}
      onContinue={() => router.push('/phone')}
      onSignIn={() => {
        // A returning person keeps the role their account already has.
        forget();
        router.push('/phone');
      }}
    />
  );
}
