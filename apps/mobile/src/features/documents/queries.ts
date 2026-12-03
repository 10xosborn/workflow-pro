import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';

import { employerKey } from '@/features/employer/queries';
import { workerProfileKey } from '@/features/profile/queries';
import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

import { documentBytes } from './document-file';
import { certificateTypes, documentPath, idTypes, rejectCodes, sidesOf, type NewDocument, type RejectCode, type WorkerDocument, type WorkerDocumentType } from './documents';

// A worker's documents through the Data API (slice 1.3, step 5). The database checks every rule
// again; these only read and write what the worker may.

export const documentsKey = (userId: string | null) => ['documents', userId] as const;
export const uploadsOpenKey = ['id-uploads-open'] as const;

const workerTypes: readonly string[] = [...idTypes, 'selfie', ...certificateTypes];
const isWorkerType = (type: string): type is WorkerDocumentType => workerTypes.includes(type);
const isRejectCode = (code: string | null): code is RejectCode => code !== null && (rejectCodes as readonly string[]).includes(code);

const fail = (error: unknown) => {
  if (error) throw error;
};

/** Whether ID uploads are open: the owner turns them on once the data-protection steps are done. */
export async function fetchUploadsOpen(supabase: AppSupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc('public_settings');
  fail(error);
  return (data ?? []).some((row) => row.key === 'id_uploads_open' && row.value === true);
}

export function useUploadsOpen() {
  return useQuery({ queryKey: uploadsOpenKey, queryFn: () => fetchUploadsOpen(getSupabase()), staleTime: 5 * 60 * 1000, retry: 1 });
}

/** The worker's own documents, newest first. */
export async function fetchDocuments(supabase: AppSupabaseClient, userId: string): Promise<WorkerDocument[]> {
  const { data, error } = await supabase
    .from('documents')
    .select('id, type, label, status, reject_code, reject_note, expires_on, files_deleted_at, created_at')
    .eq('owner_profile_id', userId)
    .order('created_at', { ascending: false });
  fail(error);
  return (data ?? []).flatMap((row) =>
    isWorkerType(row.type)
      ? [
          {
            id: row.id,
            type: row.type,
            label: row.label,
            status: row.status,
            rejectCode: isRejectCode(row.reject_code) ? row.reject_code : null,
            rejectNote: row.reject_note,
            expiresOn: row.expires_on,
            filesDeleted: row.files_deleted_at !== null,
            createdAt: row.created_at,
          },
        ]
      : [],
  );
}

export function useDocuments(userId: string | null) {
  return useQuery({
    queryKey: documentsKey(userId),
    queryFn: () => fetchDocuments(getSupabase(), userId as string),
    enabled: userId !== null,
    retry: 1,
  });
}

/**
 * Adds a document: each photo goes up first, into the person's own folder under a new name, then the
 * row that names them. A photo that goes up without its row is cleaned up a day later
 * (documents_unused_cleanup). The list, the card and the employer (an individual employer's ID and
 * selfie verify them) are read again whether it worked or not.
 */
export function useAddDocument(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (document: NewDocument) => {
      const supabase = getSupabase();
      const paths: { front?: string; back?: string } = {};
      for (const side of sidesOf(document.type)) {
        const uri = document.photos[side];
        if (!uri) throw new Error(`No ${side} photo`);
        const path = documentPath(userId, randomUUID());
        const upload = await supabase.storage.from('documents').upload(path, await documentBytes(uri), { contentType: 'image/jpeg', upsert: false });
        fail(upload.error);
        paths[side] = path;
      }
      const insert = await supabase.from('documents').insert({
        owner_profile_id: userId,
        type: document.type,
        label: document.label,
        expires_on: document.expiresOn,
        front_path: paths.front ?? null,
        back_path: paths.back ?? null,
      });
      fail(insert.error);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: documentsKey(userId) }),
        queryClient.invalidateQueries({ queryKey: workerProfileKey(userId) }),
        queryClient.invalidateQueries({ queryKey: employerKey(userId) }),
      ]),
  });
}

/** Takes back a document still waiting for review; its photos are deleted by storage-sweep. */
export function useRemoveDocument(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => fail((await getSupabase().rpc('remove_document', { p_id: id })).error),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: documentsKey(userId) }),
        queryClient.invalidateQueries({ queryKey: employerKey(userId) }),
      ]),
  });
}
