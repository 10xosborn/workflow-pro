// The admin panel's Companies page (the owner's answer of 3 Dec 2026): companies whose owner deleted
// their account with no admin to take over, each with the members who could be made its owner, and
// the make-owner form read as admin_make_org_owner checks it. Plain functions, so node:test checks
// them without Next.js.
import { hasControl } from "@workflow-pro/shared";

import { isUuid, type FormFields } from "./crew.ts";

/** One row of admin_ownerless_companies(): a company with no owner and one member who could be. */
export type OwnerlessRow = {
  org_id: string;
  org_name: string | null;
  member_id: string;
  member_name: string | null;
  member_role: string;
  joined_at: string;
};

export type OwnerlessMember = { id: string; name: string | null; role: string; joinedAt: string };
export type OwnerlessCompany = { id: string; name: string | null; members: OwnerlessMember[] };

/** The rows by company, in the database's order: company name, then who joined first. */
export function companiesOf(rows: readonly OwnerlessRow[]): OwnerlessCompany[] {
  const companies: OwnerlessCompany[] = [];
  for (const row of rows) {
    let company = companies.at(-1);
    if (company?.id !== row.org_id) {
      company = { id: row.org_id, name: row.org_name, members: [] };
      companies.push(company);
    }
    company.members.push({ id: row.member_id, name: row.member_name, role: row.member_role, joinedAt: row.joined_at });
  }
  return companies;
}

/** The reason's longest length, as private.reason_of takes it. */
export const ownerReasonMax = 500;

export type MakeOwnerField = "reason";
export type MakeOwnerValues = { reason: string };
export type MakeOwnerInput = { orgId: string; profileId: string; reason: string };

/**
 * The make-owner form: the company, the member and a reason for the record. The reason is trimmed,
 * 1 to 500 characters with no line breaks or other control characters, as the database checks it.
 */
export function readMakeOwnerForm(
  form: FormFields,
): { ok: true; value: MakeOwnerInput; values: MakeOwnerValues } | { ok: false; problems: MakeOwnerField[]; values: MakeOwnerValues } {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const values: MakeOwnerValues = { reason: text("reason") };
  const reason = values.reason.trim();
  const problems: MakeOwnerField[] = reason === "" || Array.from(reason).length > ownerReasonMax || hasControl(reason) ? ["reason"] : [];
  const orgId = form.get("orgId");
  const profileId = form.get("profileId");
  if (problems.length > 0 || !isUuid(orgId) || !isUuid(profileId)) return { ok: false, problems, values };
  return { ok: true, values, value: { orgId, profileId, reason } };
}
