import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import { failureKey } from '@/features/account/failures';
import { AddDocumentScreen } from '@/features/documents/AddDocumentScreen';
import { pickDocumentPhoto } from '@/features/documents/document-file';
import { checkNewDocument, emptyAddValues, type AddKind, type AddProblems, type AddValues } from '@/features/documents/documents';
import { useAddDocument } from '@/features/documents/queries';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

const isAddKind = (value: unknown): value is AddKind => value === 'id' || value === 'selfie' || value === 'certificate';

export default function AddDocumentRoute() {
  const session = useSession();
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  if (!isAddKind(kind)) return <Redirect href="/profile/documents" />;
  return <AddDocument userId={session.session.user.id} kind={kind} />;
}

/** Adds one document (slice 1.3, step 5), then goes back to the list, where it waits for review. */
function AddDocument({ userId, kind }: { userId: string; kind: AddKind }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const add = useAddDocument(userId);
  const [values, setValues] = useState<AddValues>(emptyAddValues);
  const [problems, setProblems] = useState<AddProblems>({});
  const [photoProblem, setPhotoProblem] = useState<'denied' | 'failed' | undefined>();

  return (
    <AddDocumentScreen
      kind={kind}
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
        const checked = checkNewDocument(kind, values, new Date());
        if (!checked.ok) {
          setProblems(checked.problems);
          return;
        }
        add.mutate(checked.document, { onSuccess: () => router.back() });
      }}
      onBack={() => router.back()}
      onOpenSettings={() => void Linking.openSettings().catch(() => {})}
    />
  );
}
