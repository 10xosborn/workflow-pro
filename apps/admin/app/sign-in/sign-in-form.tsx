"use client";

import { useActionState } from "react";

import { signIn } from "@/app/actions";
import { messages } from "@/lib/messages";

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, undefined);
  const error = state?.error === "unavailable" ? messages.signIn.unavailable : state?.error ? messages.signIn.failed : null;
  return (
    <form action={action} className="block">
      <label>
        {messages.signIn.email}
        <input name="email" type="email" autoComplete="username" required aria-invalid={error ? true : undefined} />
      </label>
      <label>
        {messages.signIn.password}
        <input name="password" type="password" autoComplete="current-password" required aria-invalid={error ? true : undefined} />
      </label>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="primary" disabled={pending}>
        {messages.signIn.submit}
      </button>
    </form>
  );
}
