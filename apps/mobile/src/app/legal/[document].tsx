import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { isDocumentKind } from '@/features/account/legal';
import { LegalScreen } from '@/features/account/LegalScreen';
import { goBack } from '@/lib/back';

// The terms of use and the privacy notice, open to everyone, signed in or not.
export default function LegalRoute() {
  const router = useRouter();
  const { document } = useLocalSearchParams<{ document?: string }>();
  if (!isDocumentKind(document)) return <Redirect href="/" />;
  return <LegalScreen kind={document} onBack={() => goBack(router)} />;
}
