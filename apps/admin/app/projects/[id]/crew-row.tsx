"use client";

import { useEffect, useRef, useState } from "react";

import { messages } from "@/lib/messages";

import { EndContractForm } from "./end-contract-form";

export type CrewRowProps = {
  /** The row's cells but the last, drawn on the server. */
  children: React.ReactNode;
  /** The last cell's other actions (resend and withdraw for a waiting invite), or nothing. */
  actions?: React.ReactNode;
  /** The person's active contract, for "End this contract"; null when there's none to end. */
  end: { contractId: string; name: string | null } | null;
  /** How many columns the table has, so the form's row spans them all. */
  columns: number;
};

/**
 * One crew record's row. For someone whose contract is active, its last cell offers "End this
 * contract" (the owner's choice of 20 Nov 2026): the first press opens the form in a full-width row
 * under the person's, with its own way to keep the contract; the form's button ends it.
 */
export function CrewRow({ children, actions, end, columns }: CrewRowProps) {
  const [ending, setEnding] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const backToOpener = useRef(false);

  // Keeping the contract closes the form, and the focus goes back to the button that opened it.
  useEffect(() => {
    if (ending || !backToOpener.current) return;
    backToOpener.current = false;
    opener.current?.focus();
  }, [ending]);

  // Once the contract has ended (or someone else ended it), there's nothing left to open.
  const open = ending && end !== null;
  return (
    <>
      <tr className={open ? "ending" : undefined}>
        {children}
        <td>
          {actions || (end && !open) ? (
            <div className="row-actions">
              {actions}
              {end && !open ? (
                <button ref={opener} type="button" className="small" onClick={() => setEnding(true)}>
                  {messages.project.end.open}
                </button>
              ) : null}
            </div>
          ) : null}
        </td>
      </tr>
      {open ? (
        <tr className="end-row">
          <td colSpan={columns}>
            <EndContractForm
              contractId={end.contractId}
              name={end.name}
              onKeep={() => {
                backToOpener.current = true;
                setEnding(false);
              }}
            />
          </td>
        </tr>
      ) : null}
    </>
  );
}
