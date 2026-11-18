"use client";

import { useActionState } from "react";

import { startEnrolment, verifyCode } from "@/app/actions";
import { messages } from "@/lib/messages";

export function CodeForm({ factorId }: { factorId: string }) {
  const [state, action, pending] = useActionState(verifyCode, undefined);
  const wrong = state?.error ? messages.secondFactor.wrong : null;
  return (
    <form action={action} className="block">
      <input type="hidden" name="factorId" value={factorId} />
      <label>
        {messages.secondFactor.code}
        <input
          name="code"
          className="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          aria-invalid={wrong ? true : undefined}
        />
      </label>
      {wrong ? (
        <p className="error" role="alert">
          {wrong}
        </p>
      ) : null}
      <button type="submit" className="primary" disabled={pending}>
        {messages.secondFactor.submit}
      </button>
    </form>
  );
}

// Setting up an authenticator: a press makes the factor and shows its QR code and key once; the
// code from the app then verifies it, which also makes this session two-factor.
export function Enrolment() {
  const [state, action, pending] = useActionState(startEnrolment, undefined);
  if (!state?.factorId || !state.qr || !state.secret) {
    return (
      <form action={action} className="block">
        {state?.error ? (
          <p className="error" role="alert">
            {messages.secondFactor.failed}
          </p>
        ) : null}
        <button type="submit" className="primary" disabled={pending}>
          {messages.secondFactor.setUpStart}
        </button>
      </form>
    );
  }
  return (
    <div className="block">
      {/* An SVG data URL from Auth, shown as an image, never as markup. */}
      <img className="qr" src={state.qr} alt={messages.secondFactor.setUpQr} />
      <p>
        {messages.secondFactor.setUpKey}: <span className="key">{state.secret}</span>
      </p>
      <CodeForm factorId={state.factorId} />
    </div>
  );
}
