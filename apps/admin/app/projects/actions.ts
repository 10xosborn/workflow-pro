"use server";

import { isRefusalCode } from "@workflow-pro/shared";
import { refresh } from "next/cache";

import { isUuid, readCrewForm, readEndContractForm, type CrewField, type CrewFormValues, type EndContractField, type EndContractValues } from "@/lib/crew";
import { messages } from "@/lib/messages";
import { currentAccess } from "@/lib/session";

// The pilot pages' commands (P2 build sheet, step 5, and the P2 review's end_contract). Each one
// checks who's asking before it does anything (a server action can be posted to directly), then
// runs the database's own command with the admin's session, so the database decides again: admin
// claim, two factors, admin_users row.

export type ActionState = { error?: string; done?: string } | undefined;
/** `inviteId` names the record a `done` notice is about, so the page shows the notice only while that invite waits. */
export type CrewFormState = { error?: string; done?: string; inviteId?: string; problems?: CrewField[]; values?: CrewFormValues } | undefined;
export type EndContractState = { error?: string; problems?: EndContractField[]; values?: EndContractValues } | undefined;

type Refusals = typeof messages.project.refusals;

function refusalLine(error: { code?: unknown } | null): string {
  const code = error?.code;
  return isRefusalCode(code) && Object.hasOwn(messages.project.refusals, code) ? messages.project.refusals[code as keyof Refusals] : messages.project.failed;
}

async function adminSupabase() {
  const { access, supabase } = await currentAccess();
  return access === "admin" ? supabase : null;
}

/** Marks a project for the pilot, or takes the mark off while it has no crew records. */
export async function setPilotMark(_state: ActionState, form: FormData): Promise<ActionState> {
  const supabase = await adminSupabase();
  if (!supabase) return { error: messages.project.refusals.admin_required };
  const projectId = form.get("projectId");
  if (!isUuid(projectId)) return { error: messages.project.failed };
  const { error } = await supabase.rpc("set_project_pilot", { p_id: projectId, p_is_pilot: form.get("mark") === "on" });
  if (error) return { error: refusalLine(error) };
  refresh();
  return undefined;
}

/** Records one person on the crew, with the id the form was given, so a retried submit is a replay. */
export async function addCrewMember(_state: CrewFormState, form: FormData): Promise<CrewFormState> {
  const supabase = await adminSupabase();
  if (!supabase) return { error: messages.project.refusals.admin_required };
  const read = readCrewForm(form);
  if (!read.ok) return read.problems.length > 0 ? { problems: read.problems, values: read.values } : { error: messages.project.failed, values: read.values };
  const input = read.value;
  const { data, error } = await supabase.rpc("invite_crew_member", {
    p_id: input.id,
    p_project_id: input.projectId,
    p_phone_e164: input.phoneE164,
    p_name_given: input.name,
    p_trade_id: input.tradeId,
    p_pay_basis: input.payBasis,
    // Supabase's generated types make every argument non-null; the command takes null for the basis not used.
    p_daily_rate_pesewas: input.payBasis === "daily" ? input.pesewas : (null as unknown as number),
    p_weekly_wage_pesewas: input.payBasis === "weekly" ? input.pesewas : (null as unknown as number),
    p_working_days: input.workingDays,
    p_hours_start: input.hoursStart,
    p_hours_end: input.hoursEnd,
    p_start_date: input.startDate,
  });
  if (error) return { error: refusalLine(error), values: read.values };
  refresh();
  // A replayed id returns the record already stored, so the notice names whoever it holds.
  return { done: messages.project.add.added(data?.name_given ?? input.name), inviteId: input.id };
}

/** Sends an unanswered invite again: a fresh 14 days, and a push if the person has an account. */
export async function resendInvite(_state: ActionState, form: FormData): Promise<ActionState> {
  const supabase = await adminSupabase();
  if (!supabase) return { error: messages.project.refusals.admin_required };
  const inviteId = form.get("inviteId");
  if (!isUuid(inviteId)) return { error: messages.project.failed };
  const { error } = await supabase.rpc("resend_crew_invite", { p_id: inviteId });
  if (error) return { error: refusalLine(error) };
  refresh();
  return undefined;
}

/** Withdraws an invite nobody has answered. */
export async function withdrawInvite(_state: ActionState, form: FormData): Promise<ActionState> {
  const supabase = await adminSupabase();
  if (!supabase) return { error: messages.project.refusals.admin_required };
  const inviteId = form.get("inviteId");
  if (!isUuid(inviteId)) return { error: messages.project.failed };
  const { error } = await supabase.rpc("withdraw_crew_invite", { p_id: inviteId });
  if (error) return { error: refusalLine(error) };
  refresh();
  return undefined;
}

/**
 * Ends an active pilot contract (the owner's choice of 20 Nov 2026: there is always a way out
 * through WorkFlow Pro): the work is finished or it ended early, with a reason for the record. The
 * worker is told by the command. Ending it again returns the contract as it is.
 */
export async function endContract(_state: EndContractState, form: FormData): Promise<EndContractState> {
  const supabase = await adminSupabase();
  if (!supabase) return { error: messages.project.refusals.admin_required };
  const read = readEndContractForm(form);
  if (!read.ok) return read.problems.length > 0 ? { problems: read.problems, values: read.values } : { error: messages.project.failed, values: read.values };
  const { error } = await supabase.rpc("end_contract", { p_id: read.value.contractId, p_outcome: read.value.outcome, p_reason: read.value.reason });
  if (error) return { error: refusalLine(error), values: read.values };
  refresh();
  return undefined;
}
