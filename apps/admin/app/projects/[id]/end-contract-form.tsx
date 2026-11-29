"use client";

import { useActionState, useEffect, useRef } from "react";

import { endContract } from "@/app/projects/actions";
import type { EndContractField } from "@/lib/crew";
import { messages } from "@/lib/messages";

const words = messages.project.end;

export type EndContractFormProps = {
  contractId: string;
  /** How the admin knows the person; null once cleared. */
  name: string | null;
  /** Closes the form without ending anything. */
  onKeep: () => void;
};

/**
 * The second step of "End this contract": whether the work is finished or it ended early, and a
 * short reason for the record (end_contract's rules, every problem at once), then the destructive
 * confirm. A refused form keeps what was chosen and typed.
 */
export function EndContractForm({ contractId, name, onKeep }: EndContractFormProps) {
  const [state, action, pending] = useActionState(endContract, undefined);
  const firstChoice = useRef<HTMLInputElement>(null);
  const reasonBox = useRef<HTMLTextAreaElement>(null);
  const values = state?.values;
  const problem = (field: EndContractField) => (state?.problems?.includes(field) ? words.problems[field] : undefined);
  const id = (part: string) => `end-${contractId}-${part}`;

  // The form opens in place of the button that opened it, so the focus moves into it.
  useEffect(() => {
    firstChoice.current?.focus();
  }, []);

  // After a refused try, the first field with a problem takes the focus.
  useEffect(() => {
    const first = state?.problems?.[0];
    if (first === "outcome") firstChoice.current?.focus();
    else if (first === "reason") reasonBox.current?.focus();
  }, [state]);

  const reasonProblem = problem("reason");
  return (
    <form action={action} className="end-form" noValidate aria-labelledby={id("heading")}>
      <input type="hidden" name="contractId" value={contractId} />
      <p id={id("heading")} className="end-heading">
        {words.heading(name)}
      </p>

      <fieldset aria-describedby={problem("outcome") ? id("outcome-error") : undefined}>
        <legend>{words.outcome}</legend>
        <div className="choices">
          <label>
            <input ref={firstChoice} type="radio" name="outcome" value="completed" defaultChecked={values?.outcome === "completed"} />
            {words.completed}
          </label>
          <label>
            <input type="radio" name="outcome" value="terminated" defaultChecked={values?.outcome === "terminated"} />
            {words.terminated}
          </label>
        </div>
        {problem("outcome") ? (
          <p id={id("outcome-error")} className="field-error">
            {problem("outcome")}
          </p>
        ) : null}
      </fieldset>

      <div className="field">
        <label htmlFor={id("reason")}>{words.reason}</label>
        <p id={id("reason-hint")} className="hint">
          {words.reasonHint}
        </p>
        <textarea
          ref={reasonBox}
          id={id("reason")}
          name="reason"
          rows={3}
          defaultValue={values?.reason ?? ""}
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
        <button type="submit" className="destructive" disabled={pending}>
          {words.confirm}
        </button>
        <button type="button" className="link" disabled={pending} onClick={onKeep}>
          {words.keep}
        </button>
      </div>
    </form>
  );
}
