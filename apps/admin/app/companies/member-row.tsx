"use client";

import { useEffect, useRef } from "react";

import { messages } from "@/lib/messages";

import type { MemberView } from "./companies-list";
import { MakeOwnerForm } from "./make-owner-form";

const words = messages.companies;

export type MemberRowProps = {
  orgId: string;
  company: string;
  member: MemberView;
  /** Whether this member's make-owner form is the one open on the page. */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDone: (line: string) => void;
};

/**
 * One member's row. "Make owner" opens the form in a full-width row under it, read as one with it;
 * keeping things as they are closes it, and the focus goes back to the button that opened it.
 */
export function MemberRow({ orgId, company, member, open, onOpen, onClose, onDone }: MemberRowProps) {
  const opener = useRef<HTMLButtonElement>(null);
  const backToOpener = useRef(false);
  const who = member.name ?? words.thisMember;

  useEffect(() => {
    if (open || !backToOpener.current) return;
    backToOpener.current = false;
    opener.current?.focus();
  }, [open]);

  return (
    <>
      <tr className={open ? "ending" : undefined}>
        <td className="nowrap">{member.name ?? <span className="muted">{words.noName}</span>}</td>
        <td>{member.role}</td>
        <td className="nowrap">{member.joined}</td>
        <td>
          {open ? null : (
            <button ref={opener} type="button" className="small" onClick={onOpen} aria-label={words.openFor(who)}>
              {words.open}
            </button>
          )}
        </td>
      </tr>
      {open ? (
        <tr className="end-row">
          <td colSpan={4}>
            <MakeOwnerForm
              orgId={orgId}
              profileId={member.id}
              who={who}
              company={company}
              onKeep={() => {
                backToOpener.current = true;
                onClose();
              }}
              onDone={onDone}
            />
          </td>
        </tr>
      ) : null}
    </>
  );
}
