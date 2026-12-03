import { Redirect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { DocumentsScreen, type DocumentsView } from '@/features/documents/DocumentsScreen';
import { useDocuments, useRemoveDocument, useUploadsOpen } from '@/features/documents/queries';
import { CompanyDocumentsScreen, type CompanyDocumentsView } from '@/features/employer/CompanyDocumentsScreen';
import { useCompanyDocuments, useRemoveCompanyDocument } from '@/features/employer/document-queries';
import { canEdit, type MyEmployer } from '@/features/employer/employer';
import { EmployerStateScreen } from '@/features/employer/EmployerStateScreen';
import { useMyEmployer } from '@/features/employer/queries';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function EmployerDocumentsRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <EmployerDocuments userId={session.session.user.id} />;
}

/**
 * The employer's documents (combined slice 1, part 3), opened from Account by the owner or an admin:
 * a company's own documents, or an individual's ID and selfie, which verify them.
 */
function EmployerDocuments({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const employer = useMyEmployer(userId);
  if (employer.isPending || employer.isError) {
    return (
      <EmployerStateScreen
        status={employer.isPending ? 'loading' : 'error'}
        title={t('employer.documents.title')}
        onRetry={() => void employer.refetch()}
        onBack={() => goBack(router)}
      />
    );
  }
  // No organisation yet: the first step comes first. Only the owner and admins add documents.
  if (employer.data === null) return <Redirect href="/employer/setup" />;
  if (!canEdit(employer.data.role)) return <Redirect href="/account" />;
  return employer.data.org.type === 'company' ? <CompanyDocuments userId={userId} employer={employer.data} /> : <IndividualDocuments userId={userId} />;
}

function CompanyDocuments({ userId, employer }: { userId: string; employer: MyEmployer }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const open = useUploadsOpen();
  const documents = useCompanyDocuments(employer.org.id);
  const remove = useRemoveCompanyDocument(userId, employer.org.id);

  let view: CompanyDocumentsView;
  if (open.data === false && documents.data?.documents.length === 0 && documents.data.slots.every((slot) => slot.status === null)) {
    view = { status: 'closed' };
  } else if (open.data !== undefined && documents.data) {
    // Closed after some were added, they show read-only.
    view = {
      status: 'ready',
      verification: employer.org.verification,
      documents: documents.data.documents,
      slots: documents.data.slots,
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
    <CompanyDocumentsScreen
      view={view}
      offline={!online}
      onAdd={(type) => router.push({ pathname: '/employer/documents/add', params: { type } })}
      onRemove={(id) => remove.mutate(id)}
      onRetry={() => {
        void open.refetch();
        void documents.refetch();
      }}
      onBack={() => goBack(router)}
    />
  );
}

/** An individual employer's own ID and selfie: the worker's documents list, without certificates. */
function IndividualDocuments({ userId }: { userId: string }) {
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
      forEmployer
      view={view}
      offline={!online}
      onAdd={(kind) => router.push({ pathname: '/profile/documents/add', params: { kind } })}
      onRemove={(id) => remove.mutate(id)}
      onRetry={() => {
        void open.refetch();
        void documents.refetch();
      }}
      onBack={() => goBack(router)}
    />
  );
}
