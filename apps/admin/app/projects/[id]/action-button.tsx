"use client";

import { useActionState, useState } from "react";

import type { ActionState } from "@/app/projects/actions";

export type ActionButtonProps = {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  /** Hidden fields the action reads, such as the invite's id. */
  fields: Record<string, string>;
  label: string;
  kind?: "primary" | "secondary" | "small";
  disabled?: boolean;
  /**
   * For a change that can't be taken back: the first press asks, the second does it. `destructive`
   * gives the second press DESIGN.md's destructive face (red, white words, on its red base).
   */
  confirm?: { label: string; keep: string; destructive?: boolean };
};

/** One command as a button, with its refusal in words beside it. */
export function ActionButton({ action, fields, label, kind = "secondary", disabled = false, confirm }: ActionButtonProps) {
  const [state, run, pending] = useActionState(action, undefined);
  const [asking, setAsking] = useState(false);
  return (
    <form action={run} className="action">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {confirm && !asking ? (
        <button type="button" className={kind} disabled={disabled || pending} onClick={() => setAsking(true)}>
          {label}
        </button>
      ) : (
        <>
          <button type="submit" className={confirm?.destructive ? `${kind} destructive` : kind} disabled={disabled || pending}>
            {confirm ? confirm.label : label}
          </button>
          {confirm ? (
            <button type="button" className="link" disabled={pending} onClick={() => setAsking(false)}>
              {confirm.keep}
            </button>
          ) : null}
        </>
      )}
      {state?.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
