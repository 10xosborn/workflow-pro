import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import { failureKey } from '@/features/account/failures';
import { pickDocumentPhoto } from '@/features/documents/document-file';
import type { CompanyDocumentType } from '@/features/documents/documents';
import { CompanyAddDocumentScreen } from '@/features/employer/CompanyAddDocumentScreen';
import { checkCompanyDocument, emptyCompanyAddValues, isCompanyType, type CompanyAddProblems, type CompanyAddValues } from '@/features/employer/company-documents';
import { useAddCompanyDocument } from '@/features/employer/document-queries';
import { canEdit } from '@/features/employer/employer';
import { EmployerStateScreen } from '@/features/employer/EmployerStateScreen';
import { useMyEmployer } from '@/features/employer/queries';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function CompanyAddDocumentRoute() {
  const session = useSession();
  const { type } = useLocalSearchParams<{ type?: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  if (!isCompanyType(type)) return <Redirect href="/employer/documents" />;
  return <CompanyAdd userId={session.session.user.id} type={type} />;
}

function CompanyAdd({ userId, type }: { userId: string; type: CompanyDocumentType }) {
  const { t } = useTranslation();
  const router = useRouter();
  const employer = useMyEmployer(userId);
  if (employer.isPending || employer.isError) {
    return (
      <EmployerStateScreen
        status={employer.isPending ? 'loading' : 'error'}
        title={t(`employer.documents.add.${type}`)}
        onRetry={() => void employer.refetch()}
        onBack={() => goBack(router)}
      />
    );
  }
  // A company's own documents, added by its owner or an admin; the list sends anyone else on.
  if (employer.data === null || employer.data.org.type !== 'company' || !canEdit(employer.data.role)) return <Redirect href="/employer/documents" />;
  return <AddForm userId={userId} orgId={employer.data.org.id} type={type} />;
}

/** Adds one of the company's documents, then goes back to the list, where it waits for review. */
function AddForm({ userId, orgId, type }: { userId: string; orgId: string; type: CompanyDocumentType }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const add = useAddCompanyDocument(userId, orgId);
  const [values, setValues] = useState<CompanyAddValues>(emptyCompanyAddValues);
  const [problems, setProblems] = useState<CompanyAddProblems>({});
  const [photoProblem, setPhotoProblem] = useState<'denied' | 'failed' | undefined>();

  return (
    <CompanyAddDocumentScreen
      type={type}
      values={values}
      problems={problems}
      photoProblem={photoProblem}
      sending={add.isPending}
      offline={!online}
      error={add.error ? t(failureKey(add.error)) : undefined}
      onChange={(next) => {
        setValues(next);
        if (Object.keys(problems).length > 0) setProblems({});
      }}
      onPhoto={(side, from) => {
        setPhotoProblem(undefined);
        pickDocumentPhoto(from)
          .then((picked) => {
            if (picked.status === 'picked') setValues((current) => ({ ...current, photos: { ...current.photos, [side]: picked.uri } }));
            else if (picked.status === 'denied') setPhotoProblem('denied');
          })
          .catch(() => setPhotoProblem('failed'));
      }}
      onSend={() => {
        if (add.isPending) return;
        const checked = checkCompanyDocument(type, values, new Date());
        if (!checked.ok) {
          setProblems(checked.problems);
          return;
        }
        add.mutate(checked.document, { onSuccess: () => goBack(router) });
      }}
      onBack={() => goBack(router)}
      onOpenSettings={() => void Linking.openSettings().catch(() => {})}
    />
  );
}
