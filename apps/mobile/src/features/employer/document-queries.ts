import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';

import { documentBytes } from '@/features/documents/document-file';
import { documentPath, rejectCodes, type RejectCode } from '@/features/documents/documents';
import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

import { isCompanyType, requiredTypes, type CompanyDocument, type NewCompanyDocument, type RequiredSlot } from './company-documents';
import { employerKey } from './queries';

// A company's documents through the Data API (combined slice 1, part 3). The database checks every
// rule again; these only read and write what the company's owner and admins may.

export const companyDocumentsKey = (orgId: string | null) => ['company-documents', orgId] as const;

const isRejectCode = (code: string | null): code is RejectCode => code !== null && (rejectCodes as readonly string[]).includes(code);
const isRequiredType = (type: string): type is RequiredSlot['type'] => (requiredTypes as readonly string[]).includes(type);

const fail = (error: unknown) => {
  if (error) throw error;
};

/**
 * The company's documents the person may read, newest first (never another person's director's ID),
 * and where each required one stands, as verification counts it. Neither read needs the other.
 */
export async function fetchCompanyDocuments(supabase: AppSupabaseClient, orgId: string): Promise<{ documents: CompanyDocument[]; slots: RequiredSlot[] }> {
  const [documents, slots] = await Promise.all([
    supabase
      .from('documents')
      .select('id, type, label, status, reject_code, reject_note, expires_on, files_deleted_at, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false }),
    supabase.rpc('org_required_documents', { p_org_id: orgId }),
  ]);
  fail(documents.error);
  fail(slots.error);
  return {
    documents: (documents.data ?? []).flatMap((row) =>
      isCompanyType(row.type)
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
    ),
    // An empty slot comes with no status and no document (the generated types don't say so).
    slots: (slots.data ?? []).flatMap((row) =>
      isRequiredType(row.type) ? [{ type: row.type, status: row.status ?? null, documentId: (row.document_id as string | null) ?? null }] : [],
    ),
  };
}

export function useCompanyDocuments(orgId: string | null) {
  return useQuery({
    queryKey: companyDocumentsKey(orgId),
    queryFn: () => fetchCompanyDocuments(getSupabase(), orgId as string),
    enabled: orgId !== null,
    retry: 1,
  });
}

/**
 * Adds one of the company's documents: each photo goes up first, into the person's own folder under a
 * new name, then the row that names them. A photo that goes up without its row is cleaned up a day
 * later (documents_unused_cleanup). The list and the employer (whose verification may change) are
 * read again whether it worked or not.
 */
export function useAddCompanyDocument(userId: string, orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (document: NewCompanyDocument) => {
      const supabase = getSupabase();
      const paths: { front?: string; back?: string } = {};
      // The check gave it the photos its type takes: the front, and a Ghana Card's back.
      for (const side of ['front', 'back'] as const) {
        const uri = document.photos[side];
        if (!uri) continue;
        const path = documentPath(userId, randomUUID());
        const upload = await supabase.storage.from('documents').upload(path, await documentBytes(uri), { contentType: 'image/jpeg', upsert: false });
        fail(upload.error);
        paths[side] = path;
      }
      const insert = await supabase.from('documents').insert({
        org_id: orgId,
        type: document.type,
        expires_on: document.expiresOn,
        front_path: paths.front ?? null,
        back_path: paths.back ?? null,
      });
      fail(insert.error);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: companyDocumentsKey(orgId) }),
        queryClient.invalidateQueries({ queryKey: employerKey(userId) }),
      ]),
  });
}

/** Takes back one of the company's documents still waiting for review; its photos are deleted by storage-sweep. */
export function useRemoveCompanyDocument(userId: string, orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => fail((await getSupabase().rpc('remove_document', { p_id: id })).error),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: companyDocumentsKey(orgId) }),
        queryClient.invalidateQueries({ queryKey: employerKey(userId) }),
      ]),
  });
}
