"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";

import { makeOwner, type MakeOwnerState } from "@/app/companies/actions";
import { ownerReasonMax } from "@/lib/companies";
import { messages } from "@/lib/messages";

const words = messages.companies.form;

export type MakeOwnerFormProps = {
  orgId: string;
  profileId: string;
  /** The member's name, or "this member" when they gave none. */
  who: string;
  company: string;
  /** Closes the form without changing anything. */
  onKeep: () => void;
  /** Called once the member is the owner, with the line the page shows. */
  onDone: (line: string) => void;
};

/**
 * The second step of "Make owner": what the owner can do, a reason for the record (who asked and how
 * they were checked), then the confirm. A refused form keeps what was typed and says why; once it's
 * done, the page shows the notice and reads the list again.
 */
export function MakeOwnerForm({ orgId, profileId, who, company, onKeep, onDone }: MakeOwnerFormProps) {
  const [state, action, pending] = useActionState<MakeOwnerState, FormData>(makeOwner, undefined);
  const router = useRouter();
  const reasonBox = useRef<HTMLInputElement>(null);
  const handled = useRef<MakeOwnerState>(undefined);
  const id = (part: string) => `owner-${orgId}-${profileId}-${part}`;

  // The form opens in place of the button that opened it, so the focus moves into it, and comes back
  // to the reason after a refused try.
  useEffect(() => {
    if (!state?.done) reasonBox.current?.focus();
  }, [state]);

  // Once, for each answer that says it's done.
  useEffect(() => {
    if (!state?.done || handled.current === state) return;
    handled.current = state;
    onDone(words.done(who, company));
    router.refresh();
  }, [state, onDone, router, who, company]);

  const reasonProblem = state?.problems?.includes("reason") ? words.problems.reason : undefined;
  return (
    <form action={action} className="end-form" noValidate aria-labelledby={id("heading")}>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="profileId" value={profileId} />
      <p id={id("heading")} className="end-heading">
        {words.heading(who, company)}
      </p>
      <p className="hint">{words.what}</p>

      <div className="field">
        <label htmlFor={id("reason")}>{words.reason}</label>
        <p id={id("reason-hint")} className="hint">
          {words.reasonHint}
        </p>
        <input
          ref={reasonBox}
          id={id("reason")}
          name="reason"
          autoComplete="off"
          maxLength={ownerReasonMax}
          defaultValue={state?.values?.reason ?? ""}
          aria-invalid={reasonProblem ? true : undefined}
          aria-describedby={reasonProblem ? `${id("reason-hint")} ${id("reason-error")}` : id("reason-hint")}
        />
        {reasonProblem ? (
          <p id={id("reason-error")} className="field-error">
            {reasonProblem}
          </p>
        ) : null}
      </div>

      {state?.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="row-actions">
        <button type="submit" className="primary" disabled={pending}>
          {words.confirm(who)}
        </button>
        <button type="button" className="link" disabled={pending} onClick={onKeep}>
          {words.keep}
        </button>
      </div>
    </form>
  );
}
