// The verification queue (slice 1.3, step 6; PLAN.md section 14): the documents waiting for a
// decision, each with what it's checked against and the person's earlier decisions, and the rules
// a decision follows before review_document() checks them again.

export const rejectCodes = ["blurred", "cut_off", "glare", "selfie_mismatch", "expired_document", "wrong_document", "name_mismatch", "other"] as const;
export type RejectCode = (typeof rejectCodes)[number];
export const isRejectCode = (value: unknown): value is RejectCode => typeof value === "string" && (rejectCodes as readonly string[]).includes(value);

const idTypes = ["ghana_card", "passport"];

/** A document waiting for a decision, as the page reads it with the admin's session. */
export type WaitingDocument = {
  id: string;
  version: number;
  type: string;
  label: string | null;
  front_path: string | null;
  back_path: string | null;
  expires_on: string | null;
  created_at: string;
  owner_profile_id: string;
  owner: { full_name: string | null } | null;
};

/** One of the person's documents, decided or waiting, for the history and the comparison. */
export type PersonDocument = {
  id: string;
  type: string;
  label: string | null;
  status: "pending" | "approved" | "rejected" | "expired";
  reject_code: string | null;
  front_path: string | null;
  files_deleted_at: string | null;
  created_at: string;
  reviewed_at: string | null;
  owner_profile_id: string;
};

/**
 * What a document is checked against: an ID beside the person's newest selfie, a selfie beside their
 * newest ID, waiting or approved, while its photo is still kept. A certificate stands alone.
 */
export function comparisonOf(document: WaitingDocument, theirs: PersonDocument[]): PersonDocument | null {
  const wanted = idTypes.includes(document.type) ? ["selfie"] : document.type === "selfie" ? idTypes : [];
  return (
    theirs
      .filter((other) => other.id !== document.id && wanted.includes(other.type) && (other.status === "pending" || other.status === "approved") && other.front_path)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
  );
}

/** The person's earlier decisions, newest first, to show beside a waiting document. */
export const historyOf = (document: WaitingDocument, theirs: PersonDocument[]) =>
  theirs.filter((other) => other.id !== document.id && other.status !== "pending").sort((a, b) => b.created_at.localeCompare(a.created_at));

// A company's documents (combined slice 1, part 3): its registration, TIN certificate, a director's
// ID, insurance and licences, each checked against what the company entered in its profile.

/** A company's document waiting for a decision, with the company as it entered itself and who added it. */
export type WaitingCompanyDocument = {
  id: string;
  version: number;
  type: string;
  label: string | null;
  front_path: string | null;
  back_path: string | null;
  expires_on: string | null;
  created_at: string;
  org_id: string;
  org: { name: string | null; registration_number: string | null; tin: string | null } | null;
  uploader: { full_name: string | null } | null;
};

/** One of a company's documents, decided or waiting, for its history. */
export type CompanyDocument = {
  id: string;
  type: string;
  status: "pending" | "approved" | "rejected" | "expired";
  reject_code: string | null;
  files_deleted_at: string | null;
  created_at: string;
  reviewed_at: string | null;
  org_id: string;
};

/** The company's earlier decisions, newest first, to show beside a waiting document. */
export const companyHistoryOf = (document: WaitingCompanyDocument, theirs: CompanyDocument[]) =>
  theirs.filter((other) => other.id !== document.id && other.org_id === document.org_id && other.status !== "pending").sort((a, b) => b.created_at.localeCompare(a.created_at));

/**
 * What the company entered that a document is checked against: its name always, and the
 * registration number or TIN for the certificate that carries it. Blank ones are left out.
 */
export function enteredFor(document: WaitingCompanyDocument): { field: "name" | "registration" | "tin"; value: string }[] {
  const org = document.org;
  const entered: { field: "name" | "registration" | "tin"; value: string | null | undefined }[] = [{ field: "name", value: org?.name }];
  if (document.type === "business_registration") entered.push({ field: "registration", value: org?.registration_number });
  if (document.type === "tin_certificate") entered.push({ field: "tin", value: org?.tin });
  return entered.flatMap((fact) => (fact.value ? [{ field: fact.field, value: fact.value }] : []));
}

/** The reasons a company's document can be refused with: a company has no selfie to match. */
export const companyRejectCodes: readonly RejectCode[] = rejectCodes.filter((code) => code !== "selfie_mismatch");

/** Every photo the page shows, once, for one batch of signed links. */
export function pathsOf(waiting: Pick<WaitingDocument, "front_path" | "back_path">[], comparisons: (PersonDocument | null)[]): string[] {
  const paths = new Set<string>();
  for (const document of waiting) {
    if (document.front_path) paths.add(document.front_path);
    if (document.back_path) paths.add(document.back_path);
  }
  for (const other of comparisons) if (other?.front_path) paths.add(other.front_path);
  return [...paths];
}

export type Decision = { decision: "approved"; rejectCode: null; note: null } | { decision: "rejected"; rejectCode: RejectCode; note: string | null };

/**
 * The decision a form sends: an approval carries no reason; a rejection takes a reason from the
 * templates, and "other" takes a note of its own, as review_document() asks.
 */
export function decisionOf(fields: { decision: string; rejectCode: string; note: string }): { ok: true; value: Decision } | { ok: false; problem: "decision" | "reason" | "note" } {
  const note = fields.note.trim();
  if (fields.decision === "approved") return { ok: true, value: { decision: "approved", rejectCode: null, note: null } };
  if (fields.decision !== "rejected") return { ok: false, problem: "decision" };
  if (!isRejectCode(fields.rejectCode)) return { ok: false, problem: "reason" };
  if (fields.rejectCode === "other" && note === "") return { ok: false, problem: "note" };
  if (note.length > 500) return { ok: false, problem: "note" };
  return { ok: true, value: { decision: "rejected", rejectCode: fields.rejectCode, note: note === "" ? null : note } };
}

/** The queue reads the oldest documents waiting, at most this many at once. */
export const queueLimit = 50;

/** Whether more documents are waiting than the queue shows, so the page can say so (the /review of 2 Dec 2026). */
export const moreWaiting = (shown: number, total: number | null) => total !== null && total > shown;
