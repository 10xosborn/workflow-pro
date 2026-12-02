import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { DocumentsScreen, type DocumentsView } from '@/features/documents/DocumentsScreen';
import { useDocuments, useRemoveDocument, useUploadsOpen } from '@/features/documents/queries';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function DocumentsRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <Documents userId={session.session.user.id} />;
}

/** The worker's documents (slice 1.3, step 5), opened from the Profile tab. */
function Documents({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const open = useUploadsOpen();
  const documents = useDocuments(userId);
  const remove = useRemoveDocument(userId);

  let view: DocumentsView;
  if (open.data === false && documents.data?.length === 0) {
    view = { status: 'closed' };
  } else if (open.data !== undefined && documents.data) {
    // Closed after some were added, they show read-only (the /review of 2 Dec 2026).
    view = {
      status: 'ready',
      documents: documents.data,
      removingId: remove.isPending ? (remove.variables ?? null) : null,
      error: remove.error ? t(failureKey(remove.error)) : undefined,
      closed: !open.data,
    };
  } else if (open.isError || documents.isError) {
    view = { status: 'error' };
  } else {
    view = { status: 'loading' };
  }

  return (
    <DocumentsScreen
      view={view}
      offline={!online}
      onAdd={(kind) => router.push({ pathname: '/profile/documents/add', params: { kind } })}
      onRemove={(id) => remove.mutate(id)}
      onRetry={() => {
        void open.refetch();
        void documents.refetch();
      }}
      onBack={() => router.back()}
    />
  );
}
