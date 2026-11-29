"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";

import type { ReviewState } from "@/app/review/actions";
import { decisionQueue } from "@/lib/decision-queue";
import { messages } from "@/lib/messages";
import { undoWindowMs } from "@/lib/review";

type Action = (state: ReviewState, form: FormData) => Promise<ReviewState>;

// One queue for as long as the panel is open in the browser: forms come and go as the queue
// refreshes after each decision, and the decisions they made keep counting down here.
const decisions = decisionQueue<{ action: Action; form: FormData }, ReviewState>({
  send: ({ action, form }) => action(undefined, form),
  failed: () => ({ error: messages.project.failed }),
  undoMs: undoWindowMs,
});

// Closing or reloading the tab would drop a decision still waiting out its undo: the browser asks first.
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (decisions.waiting()) event.preventDefault();
  });
}

/**
 * A decision's countdown and send, for the queue's row: when the admin opens another row, the one
 * still counting down keeps its Undo in its own row.
 */
export function useQueuedDecision(queueKey: string) {
  useSyncExternalStore(decisions.subscribe, decisions.version, decisions.version);
  return { waiting: decisions.countdown(queueKey), pending: decisions.sending(queueKey), undo: () => decisions.undo(queueKey) };
}

export type DecisionFormProps = {
  action: Action;
  /** Hidden fields the action reads: the item and its version, or the stretch's items. */
  fields: Record<string, string>;
  /** Names the decision in the panel's queue: the item, or the stretch by its items. */
  queueKey: string;
  /** Keeps each form's field ids apart on the page. */
  idPrefix: string;
  submitLabel: string;
};

/**
 * A decision on one item or a stretch (section 5.9): the decision, a reason from the templates or
 * the admin's own, then 10 seconds with Undo before it's sent, so nothing reaches the worker until
 * the undo has passed. Each send has its own command id. The countdown and the answer live in the
 * panel's queue, so a form that mounts again shows its own.
 */
export function DecisionForm({ action, fields, queueKey, idPrefix, submitLabel }: DecisionFormProps) {
  useSyncExternalStore(decisions.subscribe, decisions.version, decisions.version);
  const waiting = decisions.countdown(queueKey);
  const pending = decisions.sending(queueKey);
  const state = decisions.result(queueKey);
  // Nothing is chosen for the admin: a review mustn't lean one way, so Decide waits for a choice.
  const [choice, setChoice] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // A picked reason that doesn't fit the new decision goes; the admin's own words stay.
  const choose = (decision: string) => {
    setChoice(decision);
    const picked = Object.values(messages.review.reasonTemplates).flat();
    if (picked.includes(note) && !(messages.review.reasonTemplates[decision] ?? []).includes(note)) setNote("");
  };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("commandId", crypto.randomUUID());
    decisions.queue(queueKey, { action, form }, String(form.get("decision") ?? ""));
  }

  const busy = waiting !== null || pending;
  return (
    <form onSubmit={onSubmit} className="decision">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <fieldset disabled={busy}>
        <legend>{messages.review.decisionLabel}</legend>
        <div className="choices">
          {(["accepted", "kept_flagged", "rejected"] as const).map((decision) => (
            <label key={decision}>
              <input type="radio" name="decision" value={decision} required checked={choice === decision} onChange={() => choose(decision)} />
              {messages.review.decisions[decision]}
            </label>
          ))}
        </div>
      </fieldset>
      {/* The chosen decision's reasons, to pick and edit; typing your own works too. */}
      {choice ? (
        <div className="chips" role="group" aria-label={messages.review.reasonTemplatesLabel}>
          {(messages.review.reasonTemplates[choice] ?? []).map((reason) => (
            <button key={reason} type="button" className="chip" aria-pressed={note === reason} disabled={busy} onClick={() => setNote(reason)}>
              {reason}
            </button>
          ))}
        </div>
      ) : null}
      <div className="field">
        <label htmlFor={`${idPrefix}-note`}>{messages.review.reasonLabel}</label>
        <input
          id={`${idPrefix}-note`}
          name="note"
          required
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={busy}
          aria-describedby={`${idPrefix}-hint`}
        />
        <p id={`${idPrefix}-hint`} className="muted">
          {messages.review.reasonHint}
        </p>
      </div>
      {waiting ? (
        <p role="status" className="undo">
          <span>{messages.review.sendingIn[waiting.decision]?.(waiting.left)}</span>
          <button type="button" className="secondary" onClick={() => decisions.undo(queueKey)}>
            {messages.review.undo}
          </button>
        </p>
      ) : (
        <div>
          <button type="submit" className="primary" disabled={pending || choice === null}>
            {submitLabel}
          </button>
        </div>
      )}
      {state?.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
