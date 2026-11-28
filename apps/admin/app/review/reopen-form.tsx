"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";

import { reopenReviewItem } from "@/app/review/actions";
import { messages } from "@/lib/messages";

/**
 * Reopens a decision, with why (section 5.9): its capture is held again. The row shows only
 * "Reopen"; pressing it asks why, with the field's label in view.
 */
export function ReopenForm({ itemId, version }: { itemId: string; version: number }) {
  const [state, dispatch, pending] = useActionState(reopenReviewItem, undefined);
  const [asking, setAsking] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("commandId", crypto.randomUUID());
    startTransition(() => dispatch(form));
  }

  if (!asking) {
    return (
      <button type="button" className="small" onClick={() => setAsking(true)}>
        {messages.review.recent.reopen}
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit} className="reopen">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="version" value={String(version)} />
      <div className="field">
        <label htmlFor={`reopen-${itemId}`}>{messages.review.recent.reopenReason}</label>
        <input id={`reopen-${itemId}`} name="reason" required maxLength={500} disabled={pending} autoFocus />
      </div>
      <div className="action">
        <button type="submit" className="small" disabled={pending}>
          {messages.review.recent.reopenSend}
        </button>
        <button type="button" className="small" disabled={pending} onClick={() => setAsking(false)}>
          {messages.review.recent.keep}
        </button>
      </div>
      {state?.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
