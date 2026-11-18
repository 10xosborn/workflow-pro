import { messages } from "@/lib/messages";

import { SignInForm } from "./sign-in-form";

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { idle } = await searchParams;
  return (
    <>
      <header className="bar">
        <strong>{messages.title}</strong>
      </header>
      <main className="page narrow">
        <h1>{messages.signIn.heading}</h1>
        {idle === "1" ? <p className="notice">{messages.idle}</p> : null}
        <p className="muted">{messages.signIn.intro}</p>
        <SignInForm />
      </main>
    </>
  );
}
