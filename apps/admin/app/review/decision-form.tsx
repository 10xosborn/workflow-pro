"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import type { ReviewState } from "@/app/review/actions";
import { messages } from "@/lib/messages";
import { undoWindowMs } from "@/lib/review";

export type DecisionFormProps = {
  action: (state: ReviewState, form: FormData) => Promise<ReviewState>;
  /** Hidden fields the action reads: the item and its version, or the stretch's items. */
  fields: Record<string, string>;
  /** Keeps each form's field ids apart on the page. */
  idPrefix: string;
  submitLabel: string;
};

/**
 * A decision on one item or a stretch (section 5.9): the decision, a reason from the templates or
 * the admin's own, then 10 seconds with Undo before it's sent, so nothing reaches the worker until
 * the undo has passed. Each send has its own command id.
 */
export function DecisionForm({ action, fields, idPrefix, submitLabel }: DecisionFormProps) {
  const [state, dispatch, pending] = useActionState(action, undefined);
  const [waiting, setWaiting] = useState<{ decision: string; left: number } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // The decision waiting out its undo, kept so that it's sent, not lost, if the form goes first.
  const queued = useRef<FormData | null>(null);
  const send = useRef(action);
  send.current = action;

  // Another decision on the page refreshes the queue, and a stretch that changes shape mounts its
  // forms again: a decision still waiting out its undo is sent then, rather than dropped unseen.
  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      const form = queued.current;
      queued.current = null;
      if (form) void send.current(undefined, form);
    },
    [],
  );

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("commandId", crypto.randomUUID());
    const decision = String(form.get("decision") ?? "");
    const deadline = Date.now() + undoWindowMs;
    queued.current = form;
    setWaiting({ decision, left: Math.ceil(undoWindowMs / 1000) });
    timer.current = setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      if (left > 0) {
        setWaiting((current) => (current ? { ...current, left } : current));
        return;
      }
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
      queued.current = null;
      setWaiting(null);
      startTransition(() => dispatch(form));
    }, 250);
  }

  function undo() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    queued.current = null;
    setWaiting(null);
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
              <input type="radio" name="decision" value={decision} required defaultChecked={decision === "accepted"} />
              {messages.review.decisions[decision]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor={`${idPrefix}-note`}>{messages.review.reasonLabel}</label>
        <input
          id={`${idPrefix}-note`}
          name="note"
          required
          maxLength={500}
          list={`${idPrefix}-reasons`}
          disabled={busy}
          aria-describedby={`${idPrefix}-hint`}
        />
        <datalist id={`${idPrefix}-reasons`}>
          {messages.review.reasonTemplates.map((reason) => (
            <option key={reason} value={reason} />
          ))}
        </datalist>
        <p id={`${idPrefix}-hint`} className="muted">
          {messages.review.reasonHint}
        </p>
      </div>
      {waiting ? (
        <p role="status" className="undo">
          <span>{messages.review.sendingIn[waiting.decision]?.(waiting.left)}</span>
          <button type="button" className="secondary" onClick={undo}>
            {messages.review.undo}
          </button>
        </p>
      ) : (
        <div>
          <button type="submit" className="primary" disabled={pending}>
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
