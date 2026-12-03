// A company's documents in the app (combined slice 1, part 3; PLAN.md section 4.1's documents and
// section 8): the three that verify it, any insurance and licences, and the rules the add flow checks
// before it uploads. The database checks the same rules again
// (supabase/migrations/20261203090200_org_documents.sql).
import { expiryOf, type CompanyDocumentType, type DocumentStatus, type IdType, type ShownDocument } from '@/features/documents/documents';

/** What verifies a company: its registration, its TIN certificate and a director's ID, all approved. */
export const requiredTypes = ['business_registration', 'tin_certificate', 'director_id'] as const satisfies readonly CompanyDocumentType[];
/** What a company adds if it has them. */
export const optionalTypes = ['insurance', 'licence'] as const satisfies readonly CompanyDocumentType[];
export type RequiredType = (typeof requiredTypes)[number];
export type OptionalType = (typeof optionalTypes)[number];

const companyTypes: readonly string[] = [...requiredTypes, ...optionalTypes];
export const isCompanyType = (value: unknown): value is CompanyDocumentType => typeof value === 'string' && companyTypes.includes(value);
export const isRequired = (type: CompanyDocumentType): type is RequiredType => (requiredTypes as readonly string[]).includes(type);

export type CompanyDocument = ShownDocument & { type: CompanyDocumentType; createdAt: string };

/**
 * A required document's slot, as verification counts it (org_required_documents): an approved one
 * before a waiting one before the newest. Its document comes only when the person may read it: a
 * director's ID is seen by whoever added it and Kraphtsmen's team alone.
 */
export type RequiredSlot = { type: RequiredType; status: DocumentStatus | null; documentId: string | null };

/** What a required slot shows: nothing yet, its document, or the status of a director's ID someone else added. */
export type SlotView = { kind: 'empty' } | { kind: 'shown'; document: CompanyDocument } | { kind: 'hidden'; status: DocumentStatus };

export function slotView(slot: RequiredSlot, documents: readonly CompanyDocument[]): SlotView {
  if (slot.status === null) return { kind: 'empty' };
  const document = slot.documentId === null ? undefined : documents.find((each) => each.id === slot.documentId);
  return document ? { kind: 'shown', document } : { kind: 'hidden', status: slot.status };
}

/**
 * A required document can be added while its slot is empty or its document wasn't accepted. One
 * waiting or approved fills it (one waits at a time, and an approved one doesn't run out).
 */
export const canAddRequired = (slot: RequiredSlot) => slot.status === null || slot.status === 'rejected';

/** Insurance or a licence can be added unless one of the same type is waiting for review. */
export const canAddOptional = (documents: readonly CompanyDocument[], type: OptionalType) =>
  !documents.some((document) => document.type === type && document.status === 'pending');

/** The first required document left to add, which takes the screen's one orange button. */
export const firstToAdd = (slots: readonly RequiredSlot[]): RequiredType | null => slots.find(canAddRequired)?.type ?? null;

/** Insurance and licences to list: each one once, newest first, so an expired one shows beside its replacement. */
export const optionalOf = (documents: readonly CompanyDocument[]) =>
  documents.filter((document) => !isRequired(document.type)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

// The add flow: what the person has entered for one document, and what's wrong with it.

export type CompanyAddValues = {
  /** A director's ID: a Ghana Card or a passport. */
  idType: IdType;
  /** Insurance's or a licence's expiry month (1 to 12) and four-figure year, as typed; both empty when it has none. */
  month: string;
  year: string;
  photos: { front?: string; back?: string };
};

export const emptyCompanyAddValues: CompanyAddValues = { idType: 'ghana_card', month: '', year: '', photos: {} };

/** A director's Ghana Card takes both sides; a passport its photo page; every other document one photo. */
export const sidesFor = (type: CompanyDocumentType, idType: IdType): readonly ('front' | 'back')[] =>
  type === 'director_id' && idType === 'ghana_card' ? ['front', 'back'] : ['front'];

/** Insurance and licences carry an expiry, as certificates do. */
export const takesExpiry = (type: CompanyDocumentType): type is OptionalType => type === 'insurance' || type === 'licence';

export type CompanyAddProblems = { photos?: true; expiry?: 'invalid' | 'passed' };

/** What the add flow sends once its values pass. */
export type NewCompanyDocument = { type: CompanyDocumentType; expiresOn: string | null; photos: { front: string; back?: string } };

/** Checks the add flow's values. Every problem is reported at once, so the screen can mark them all. */
export function checkCompanyDocument(
  type: CompanyDocumentType,
  values: CompanyAddValues,
  now: Date,
): { ok: true; document: NewCompanyDocument } | { ok: false; problems: CompanyAddProblems } {
  const sides = sidesFor(type, values.idType);
  const problems: CompanyAddProblems = {};
  if (sides.some((side) => !values.photos[side])) problems.photos = true;
  const expiry = takesExpiry(type) ? expiryOf(values.month, values.year, now) : ({ ok: true, day: null } as const);
  if (!expiry.ok) problems.expiry = expiry.problem;
  if (problems.photos || !expiry.ok || !values.photos.front) return { ok: false, problems };
  return {
    ok: true,
    document: {
      type,
      expiresOn: expiry.day,
      photos: sides.includes('back') ? { front: values.photos.front, back: values.photos.back } : { front: values.photos.front },
    },
  };
}
