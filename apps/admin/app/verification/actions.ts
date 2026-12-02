"use server";

import { isRefusalCode } from "@workflow-pro/shared";
import { refresh } from "next/cache";

import { isUuid } from "@/lib/crew";
import { messages } from "@/lib/messages";
import { currentAccess } from "@/lib/session";
import { decisionOf, type RejectCode } from "@/lib/verification";

// The verification queue's command (slice 1.3, step 6). It checks who's asking first (a server
// action can be posted to directly), then runs review_document() with the admin's own session, so
// the database decides again. The form waits out its 10-second undo before it posts.

export type VerificationState = { error?: string; done?: boolean } | undefined;

type Refusals = typeof messages.project.refusals;

const refusalLine = (code: unknown) =>
  isRefusalCode(code) && Object.hasOwn(messages.project.refusals, code) ? messages.project.refusals[code as keyof Refusals] : messages.project.failed;

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** One document's decision, with the version the page showed. */
export async function reviewDocument(_state: VerificationState, form: FormData): Promise<VerificationState> {
  const { access, supabase } = await currentAccess();
  if (access !== "admin") return { error: messages.project.refusals.admin_required };
  const documentId = text(form, "documentId");
  const commandId = text(form, "commandId");
  const version = Number(text(form, "version"));
  if (!isUuid(documentId) || !isUuid(commandId) || !Number.isInteger(version)) return { error: messages.project.failed };
  const decision = decisionOf({ decision: text(form, "decision"), rejectCode: text(form, "rejectCode"), note: text(form, "note") });
  if (!decision.ok) return { error: messages.verification.problems[decision.problem] };
  const { error } = await supabase.rpc("review_document", {
    p_id: documentId,
    p_expected_version: version,
    p_command_id: commandId,
    p_decision: decision.value.decision,
    // The generated types can't mark a parameter nullable; review_document() takes null for an
    // approval's reason and note, and for a rejection with no note.
    p_reject_code: decision.value.rejectCode as RejectCode,
    p_note: decision.value.note as string,
  });
  if (error) return { error: refusalLine(error.code) };
  refresh();
  return { done: true };
}
