"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";

import type { VerificationState } from "@/app/verification/actions";
import { decisionQueue } from "@/lib/decision-queue";
import { messages } from "@/lib/messages";
import { undoWindowMs } from "@/lib/review";
import { decisionOf, rejectCodes, type RejectCode } from "@/lib/verification";

type Action = (state: VerificationState, form: FormData) => Promise<VerificationState>;

// One queue for as long as the panel is open, as the review queue keeps: forms come and go as the
// page refreshes after each decision, and the decisions they made keep counting down here.
const decisions = decisionQueue<{ action: Action; form: FormData }, VerificationState>({
  send: ({ action, form }) => action(undefined, form),
  failed: () => ({ error: messages.project.failed }),
  undoMs: undoWindowMs,
});

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (decisions.waiting()) event.preventDefault();
  });
}

export type VerificationFormProps = {
  action: Action;
  documentId: string;
  version: number;
  /** The reasons offered; a company's document has no selfie to match. */
  codes?: readonly RejectCode[];
};

/**
 * A decision on one document (slice 1.3, step 6): Approve, or Reject with the reason the person
 * sees, and a note of the admin's own (needed for "Other"). Nothing is chosen for the admin. The
 * decision waits 10 seconds with Undo before it's sent, and each send has its own command id.
 */
export function VerificationForm({ action, documentId, version, codes = rejectCodes }: VerificationFormProps) {
  useSyncExternalStore(decisions.subscribe, decisions.version, decisions.version);
  const waiting = decisions.countdown(documentId);
  const pending = decisions.sending(documentId);
  const state = decisions.result(documentId);
  const [decision, setDecision] = useState("");
  const [rejectCode, setRejectCode] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = decisionOf({ decision, rejectCode, note });
    if (!checked.ok) {
      setProblem(messages.verification.problems[checked.problem]);
      return;
    }
    setProblem(null);
    const form = new FormData(event.currentTarget);
    form.set("commandId", crypto.randomUUID());
    decisions.queue(documentId, { action, form }, decision);
  }

  const busy = Boolean(waiting) || pending;
  const idPrefix = `verify-${documentId}`;
  return (
    <form onSubmit={onSubmit} className="decision">
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="version" value={String(version)} />
      <fieldset disabled={busy}>
        <legend>{messages.verification.decisionLabel}</legend>
        <div className="choices">
          {(["approved", "rejected"] as const).map((choice) => (
            <label key={choice}>
              <input type="radio" name="decision" value={choice} checked={decision === choice} onChange={() => setDecision(choice)} />
              {choice === "approved" ? messages.verification.approve : messages.verification.reject}
            </label>
          ))}
        </div>
        {decision === "rejected" ? (
          <>
            <label htmlFor={`${idPrefix}-reason`}>{messages.verification.reasonLabel}</label>
            <select id={`${idPrefix}-reason`} name="rejectCode" value={rejectCode} onChange={(event) => setRejectCode(event.target.value)}>
              <option value="" disabled>
                {messages.verification.reasonLabel}
              </option>
              {codes.map((code) => (
                <option key={code} value={code}>
                  {messages.verification.reasons[code]}
                </option>
              ))}
            </select>
            <label htmlFor={`${idPrefix}-note`}>{messages.verification.noteLabel}</label>
            <textarea id={`${idPrefix}-note`} name="note" value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} />
          </>
        ) : null}
        <button type="submit" className="primary">
          {messages.verification.decide}
        </button>
      </fieldset>
      {waiting ? (
        <span className="undo" role="status">
          <span>{messages.verification.sendingIn[waiting.decision]?.(waiting.left)}</span>{" "}
          <button type="button" className="small" onClick={() => decisions.undo(documentId)}>
            {messages.review.undo}
          </button>
        </span>
      ) : null}
      {problem ? (
        <p className="error" role="alert">
          {problem}
        </p>
      ) : null}
      {state?.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
