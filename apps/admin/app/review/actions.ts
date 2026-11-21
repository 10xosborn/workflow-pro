"use server";

import { isRefusalCode } from "@workflow-pro/shared";
import { refresh } from "next/cache";

import { isUuid } from "@/lib/crew";
import { messages } from "@/lib/messages";
import { currentAccess } from "@/lib/session";

// The review queue's commands (P3 build sheet, step 8). Each checks who's asking first (a server
// action can be posted to directly), then runs the database's own command with the admin's
// session, so the database decides again. The page waits out the 10-second undo before it posts.

export type ReviewState = { error?: string; done?: boolean } | undefined;

type Refusals = typeof messages.project.refusals;
type RefusalError = { code?: unknown; details?: unknown } | null;

const decisions = new Set(["accepted", "kept_flagged", "rejected"]);

function refusalLine(error: RefusalError): string {
  const code = error?.code;
  if (code === "stretch_changed") {
    // The database says how many changed, among its parameters (wfp_refuse).
    try {
      const params = JSON.parse(String(error?.details)).params as { changed?: number; total?: number };
      if (typeof params.changed === "number" && typeof params.total === "number") return messages.review.stretchChanged(params.changed, params.total);
    } catch {
      // Fall through to the plain line.
    }
  }
  return isRefusalCode(code) && Object.hasOwn(messages.project.refusals, code) ? messages.project.refusals[code as keyof Refusals] : messages.project.failed;
}

async function adminSupabase() {
  const { access, supabase } = await currentAccess();
  return access === "admin" ? supabase : null;
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** One item's decision, with the version the page showed. */
export async function decideReviewItem(_state: ReviewState, form: FormData): Promise<ReviewState> {
  const supabase = await adminSupabase();
  if (!supabase) return { error: messages.project.refusals.admin_required };
  const itemId = text(form, "itemId");
  const commandId = text(form, "commandId");
  const decision = text(form, "decision");
  const version = Number(text(form, "version"));
  if (!isUuid(itemId) || !isUuid(commandId) || !decisions.has(decision) || !Number.isInteger(version)) return { error: messages.project.failed };
  const { error } = await supabase.rpc("decide_review_item", {
    p_id: itemId,
    p_expected_version: version,
    p_command_id: commandId,
    p_decision: decision as "accepted" | "kept_flagged" | "rejected",
    p_note: text(form, "note"),
  });
  if (error) return { error: refusalLine(error) };
  refresh();
  return { done: true };
}

/** A stretch's decision: the ids and versions the page showed, all or nothing. */
export async function decideReviewStretch(_state: ReviewState, form: FormData): Promise<ReviewState> {
  const supabase = await adminSupabase();
  if (!supabase) return { error: messages.project.refusals.admin_required };
  const commandId = text(form, "commandId");
  const decision = text(form, "decision");
  let items: unknown;
  try {
    items = JSON.parse(text(form, "items"));
  } catch {
    return { error: messages.project.failed };
  }
  if (!isUuid(commandId) || !decisions.has(decision) || !Array.isArray(items)) return { error: messages.project.failed };
  const { error } = await supabase.rpc("decide_review_stretch", {
    p_command_id: commandId,
    p_items: items,
    p_decision: decision as "accepted" | "kept_flagged" | "rejected",
    p_note: text(form, "note"),
  });
  if (error) return { error: refusalLine(error) };
  refresh();
  return { done: true };
}

/** Reopens a decision, with why, once its undo has passed. */
export async function reopenReviewItem(_state: ReviewState, form: FormData): Promise<ReviewState> {
  const supabase = await adminSupabase();
  if (!supabase) return { error: messages.project.refusals.admin_required };
  const itemId = text(form, "itemId");
  const commandId = text(form, "commandId");
  const version = Number(text(form, "version"));
  if (!isUuid(itemId) || !isUuid(commandId) || !Number.isInteger(version)) return { error: messages.project.failed };
  const { error } = await supabase.rpc("reopen_review_item", {
    p_id: itemId,
    p_expected_version: version,
    p_command_id: commandId,
    p_reason: text(form, "reason"),
  });
  if (error) return { error: refusalLine(error) };
  refresh();
  return { done: true };
}
