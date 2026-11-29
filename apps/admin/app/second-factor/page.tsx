import { redirect } from "next/navigation";

import { signOut } from "@/app/actions";
import { IdleSignOut } from "@/app/idle-sign-out";
import { messages } from "@/lib/messages";
import { currentAccess } from "@/lib/session";

import { CodeForm, Enrolment } from "./second-factor-forms";

// The second step of an admin sign-in (PLAN.md section 13): the code from an authenticator app,
// after setting one up the first time. Until it's in, the session is one-factor and no admin data
// loads, here or in the database.
export default async function SecondFactorPage() {
  const { access, supabase } = await currentAccess();
  if (access === "sign-in") redirect("/sign-in");
  if (access === "admin" || access === "not-admin") redirect("/");

  const { data } = await supabase.auth.mfa.listFactors();
  const factor = data?.totp.find((candidate) => candidate.status === "verified");
  return (
    <>
      <header className="bar">
        <strong>{messages.title}</strong>
        <form action={signOut}>
          <button type="submit" className="on-blue">
            {messages.signOut}
          </button>
        </form>
      </header>
      <main className="page narrow">
        {factor ? (
          <>
            <h1>{messages.secondFactor.heading}</h1>
            <p className="muted">{messages.secondFactor.intro}</p>
            <CodeForm factorId={factor.id} />
          </>
        ) : (
          <>
            <h1>{messages.secondFactor.setUpHeading}</h1>
            <p className="muted">{messages.secondFactor.setUpIntro}</p>
            <Enrolment />
            <p className="notice">{messages.secondFactor.backupNote}</p>
          </>
        )}
      </main>
      <IdleSignOut />
    </>
  );
}
