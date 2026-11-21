"use client";

import { startTransition, useActionState, type FormEvent } from "react";

import { reopenReviewItem } from "@/app/review/actions";
import { messages } from "@/lib/messages";

/** Reopens a decision, with why (section 5.9): its capture is held again. */
export function ReopenForm({ itemId, version }: { itemId: string; version: number }) {
  const [state, dispatch, pending] = useActionState(reopenReviewItem, undefined);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("commandId", crypto.randomUUID());
    startTransition(() => dispatch(form));
  }

  return (
    <form onSubmit={onSubmit} className="action">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="version" value={String(version)} />
      <label htmlFor={`reopen-${itemId}`} className="visually-hidden">
        {messages.review.recent.reopenReason}
      </label>
      <input id={`reopen-${itemId}`} name="reason" required maxLength={500} disabled={pending} />
      <button type="submit" className="small" disabled={pending}>
        {messages.review.recent.reopen}
      </button>
      {state?.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
