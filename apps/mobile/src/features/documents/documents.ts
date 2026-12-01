import { ghanaDate, hasControl } from '@workflow-pro/shared';

// A worker's documents in the app (slice 1.3, step 5; PLAN.md section 4.1): what the database holds,
// as the screens use it, and the rules the add flow checks before it uploads. The database checks
// the same rules again (supabase/migrations/20261201090000_documents.sql).

/** The ID a worker shows: a Ghana Card, or a passport when they have no Ghana Card. */
export const idTypes = ['ghana_card', 'passport'] as const;
/** The certificates a worker adds; business documents come with employer setup (1.4). */
export const certificateTypes = ['nvti_cert', 'site_safety_card', 'other_cert'] as const;
export type IdType = (typeof idTypes)[number];
export type CertificateType = (typeof certificateTypes)[number];
export type WorkerDocumentType = IdType | 'selfie' | CertificateType;
export type DocumentStatus = 'pending' | 'approved' | 'rejected' | 'expired';
/** The admin's reasons for not accepting a document, in the panel's order. */
export const rejectCodes = ['blurred', 'cut_off', 'glare', 'selfie_mismatch', 'expired_document', 'wrong_document', 'name_mismatch', 'other'] as const;
export type RejectCode = (typeof rejectCodes)[number];

export type WorkerDocument = {
  id: string;
  type: WorkerDocumentType;
  /** An "other" certificate's name. */
  label: string | null;
  status: DocumentStatus;
  rejectCode: RejectCode | null;
  rejectNote: string | null;
  /** A certificate's last valid day, as YYYY-MM-DD. */
  expiresOn: string | null;
  /** The images went after the retention period or the expiry; the result of the check stays. */
  filesDeleted: boolean;
  createdAt: string;
};

export const isCertificate = (type: WorkerDocumentType): type is CertificateType => (certificateTypes as readonly string[]).includes(type);

/** The photos each type takes: a Ghana Card's two sides; one photo otherwise, a passport's being its photo page. */
export const sidesOf = (type: WorkerDocumentType): readonly ('front' | 'back')[] => (type === 'ghana_card' ? ['front', 'back'] : ['front']);

/** Where a photo lives in the documents bucket: the worker's own folder, under a new name each time. */
export const documentPath = (userId: string, fileId: string) => `${userId}/${fileId}.jpg`;

export const labelMin = 2;
export const labelMax = 60;
export type LabelProblem = 'required' | 'tooShort' | 'tooLong' | 'invalid';

/** An "other" certificate's name, as the database takes it: 2 to 60 characters once trimmed, no control characters. */
export function checkLabel(value: string): LabelProblem | null {
  const label = value.trim();
  if (label === '') return 'required';
  if (hasControl(label)) return 'invalid';
  if ([...label].length < labelMin) return 'tooShort';
  if ([...label].length > labelMax) return 'tooLong';
  return null;
}

/** A certificate's expiry, chosen as a month (1 to 12) and a year: its last valid day, as YYYY-MM-DD. */
export function lastDayOf(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

/** Whether a certificate valid to the end of this month has already expired in Ghana. */
export const expiryPassed = (year: number, month: number, now: Date) => lastDayOf(year, month) < ghanaDate(now);

/** The newest document of a type, which is the one the screens speak for; older ones are history. */
export function newestOf(documents: readonly WorkerDocument[], types: readonly WorkerDocumentType[]): WorkerDocument | null {
  return documents.filter((document) => types.includes(document.type)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

/**
 * Where the worker's ID check stands: their newest ID and newest selfie, and whether both are
 * approved, which is what the card's "ID verified" badge needs.
 */
export function idCheck(documents: readonly WorkerDocument[]): { id: WorkerDocument | null; selfie: WorkerDocument | null; verified: boolean } {
  const id = newestOf(documents, idTypes);
  const selfie = newestOf(documents, ['selfie']);
  return { id, selfie, verified: id?.status === 'approved' && selfie?.status === 'approved' };
}

/** The certificates to list: each one once, newest first, so an expired or rejected one shows beside its replacement. */
export const certificatesOf = (documents: readonly WorkerDocument[]) =>
  documents.filter((document) => isCertificate(document.type)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** A document of this type can be added unless one of the same type is waiting for review (the database allows one). */
export const canAdd = (documents: readonly WorkerDocument[], type: WorkerDocumentType) =>
  !documents.some((document) => document.type === type && document.status === 'pending');
