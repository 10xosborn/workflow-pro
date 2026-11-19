"use client";

import { useRef, useState } from "react";

import { messages } from "@/lib/messages";

/** An invite text to send by WhatsApp: shown in full, selectable, with a button that copies it. */
export function CopyText({ id, name, text }: { id: string; name: string; text: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setOutcome("copied");
    } catch {
      // No clipboard (an old browser, or a page not served over https): the text is selected instead.
      area.current?.select();
      setOutcome("failed");
    }
  }

  return (
    <div className="copy">
      <label htmlFor={`invite-${id}`}>{name}</label>
      <textarea id={`invite-${id}`} ref={area} readOnly rows={3} value={text} />
      <div className="row-actions">
        <button type="button" className="small" onClick={copy}>
          {messages.project.invite.copy(name)}
        </button>
        <p role="status" className={outcome === "failed" ? "error" : "muted"}>
          {outcome === "copied" ? messages.project.invite.copied : outcome === "failed" ? messages.project.invite.copyFailed : ""}
        </p>
      </div>
    </div>
  );
}
