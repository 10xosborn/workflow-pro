"use server";

import { isRefusalCode } from "@workflow-pro/shared";

import { readMakeOwnerForm, type MakeOwnerField, type MakeOwnerValues } from "@/lib/companies";
import { messages } from "@/lib/messages";
import { currentAccess } from "@/lib/session";

// The Companies page's command (the owner's answer of 3 Dec 2026). It checks who's asking first (a
// server action can be posted to directly), then runs admin_make_org_owner() with the admin's own
// session, so the database decides again: admin claim, two factors, admin_users row. The page reads
// the list again itself once it has said what happened, so the notice outlives the company's row.

export type MakeOwnerState = { error?: string; problems?: MakeOwnerField[]; values?: MakeOwnerValues; done?: boolean } | undefined;

type Refusals = typeof messages.project.refusals;

const refusalLine = (code: unknown) =>
  isRefusalCode(code) && Object.hasOwn(messages.project.refusals, code) ? messages.project.refusals[code as keyof Refusals] : messages.project.failed;

/** Makes a member the owner of a company that has none, with the reason for the record. */
export async function makeOwner(_state: MakeOwnerState, form: FormData): Promise<MakeOwnerState> {
  const { access, supabase } = await currentAccess();
  if (access !== "admin") return { error: messages.project.refusals.admin_required };
  const read = readMakeOwnerForm(form);
  if (!read.ok) return read.problems.length > 0 ? { problems: read.problems, values: read.values } : { error: messages.project.failed, values: read.values };
  const { error } = await supabase.rpc("admin_make_org_owner", { p_org_id: read.value.orgId, p_profile_id: read.value.profileId, p_reason: read.value.reason });
  if (error) return { error: refusalLine(error.code), values: read.values };
  return { done: true };
}
