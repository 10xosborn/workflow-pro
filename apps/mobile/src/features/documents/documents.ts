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
/** A company's own documents (combined slice 1): its registration, TIN, director's ID, insurance and licences. */
export type CompanyDocumentType = 'business_registration' | 'tin_certificate' | 'director_id' | 'insurance' | 'licence';
/** What a document row shows, whoever's document it is. */
export type ShownDocument = {
  id: string;
  type: WorkerDocumentType | CompanyDocumentType;
  label: string | null;
  status: DocumentStatus;
  rejectCode: RejectCode | null;
  rejectNote: string | null;
  expiresOn: string | null;
  filesDeleted: boolean;
};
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

/**
 * Which of the ID and the selfie can be added now: one is missing, wasn't accepted, or (an ID)
 * has expired, and none of its kind is waiting for review.
 */
export function addableOf(documents: readonly WorkerDocument[]): { id: boolean; selfie: boolean } {
  const { id, selfie } = idCheck(documents);
  const idOpen = id === null || id.status === 'rejected' || id.status === 'expired';
  const selfieOpen = selfie === null || selfie.status === 'rejected';
  return {
    id: idOpen && canAdd(documents, 'ghana_card') && canAdd(documents, 'passport'),
    selfie: selfieOpen && canAdd(documents, 'selfie'),
  };
}

/**
 * The first thing left to add towards "ID verified", which takes the screen's one orange button:
 * the ID, then the selfie (/design-review, FINDING-001).
 */
export function firstStepOf(documents: readonly WorkerDocument[]): 'id' | 'selfie' | null {
  const addable = addableOf(documents);
  return addable.id ? 'id' : addable.selfie ? 'selfie' : null;
}

// The add flow (step 5): what the worker is adding, what they've entered, and what's wrong with it.

/** What the add flow adds: the ID (a Ghana Card or a passport), the selfie, or a certificate. */
export type AddKind = 'id' | 'selfie' | 'certificate';

export type AddValues = {
  idType: IdType;
  certificateType: CertificateType;
  /** An "other" certificate's name. */
  label: string;
  /** The expiry month (1 to 12) and four-figure year, as typed; both empty when it has none. */
  month: string;
  year: string;
  photos: { front?: string; back?: string };
};

export const emptyAddValues: AddValues = { idType: 'ghana_card', certificateType: 'nvti_cert', label: '', month: '', year: '', photos: {} };

export type AddProblems = { photos?: true; label?: LabelProblem; expiry?: 'invalid' | 'passed' };

/** What the add flow sends once its values pass. */
export type NewDocument = { type: WorkerDocumentType; label: string | null; expiresOn: string | null; photos: { front: string; back?: string } };

/** The type a kind adds, from the worker's choice. */
export const typeOf = (kind: AddKind, values: AddValues): WorkerDocumentType =>
  kind === 'id' ? values.idType : kind === 'selfie' ? 'selfie' : values.certificateType;

/** A certificate's expiry from its typed month and year: none, its last valid day, or what's wrong. */
export function expiryOf(month: string, year: string, now: Date): { ok: true; day: string | null } | { ok: false; problem: 'invalid' | 'passed' } {
  if (month.trim() === '' && year.trim() === '') return { ok: true, day: null };
  if (!/^\d{1,2}$/.test(month.trim()) || !/^\d{4}$/.test(year.trim())) return { ok: false, problem: 'invalid' };
  const m = Number(month.trim());
  const y = Number(year.trim());
  if (m < 1 || m > 12 || y < 2000 || y > 2100) return { ok: false, problem: 'invalid' };
  if (expiryPassed(y, m, now)) return { ok: false, problem: 'passed' };
  return { ok: true, day: lastDayOf(y, m) };
}

/** Checks the add flow's values. Every problem is reported at once, so the screen can mark them all. */
export function checkNewDocument(kind: AddKind, values: AddValues, now: Date): { ok: true; document: NewDocument } | { ok: false; problems: AddProblems } {
  const type = typeOf(kind, values);
  const problems: AddProblems = {};
  if (sidesOf(type).some((side) => !values.photos[side])) problems.photos = true;
  const label = type === 'other_cert' ? checkLabel(values.label) : null;
  if (label) problems.label = label;
  const expiry = kind === 'certificate' ? expiryOf(values.month, values.year, now) : ({ ok: true, day: null } as const);
  if (!expiry.ok) problems.expiry = expiry.problem;
  if (Object.keys(problems).length > 0 || !expiry.ok || !values.photos.front) return { ok: false, problems };
  return {
    ok: true,
    document: {
      type,
      label: type === 'other_cert' ? values.label.trim() : null,
      expiresOn: expiry.day,
      photos: type === 'ghana_card' ? { front: values.photos.front, back: values.photos.back } : { front: values.photos.front },
    },
  };
}
