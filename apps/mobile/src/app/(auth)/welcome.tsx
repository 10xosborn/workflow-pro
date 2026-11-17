import { useRouter } from 'expo-router';

import { WelcomeScreen } from '@/features/account/WelcomeScreen';
import { useSignInIntent } from '@/features/account/sign-in-intent';
import { useOnline } from '@/lib/use-online';

export default function WelcomeRoute() {
  const router = useRouter();
  const online = useOnline();
  const { role, accountDeleted, choose, forget } = useSignInIntent();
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
