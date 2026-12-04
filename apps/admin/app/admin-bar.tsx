import Link from "next/link";

import { signOut } from "@/app/actions";
import { messages } from "@/lib/messages";

/** The panel's blue bar: its name, the sections an admin can open, and signing out. */
export function AdminBar({ admin, current }: { admin: boolean; current?: "issues" | "projects" | "review" | "verification" | "companies" }) {
  return (
    <header className="bar">
      <strong>{messages.title}</strong>
      {admin ? (
        <nav aria-label={messages.nav.label} className="nav">
          <Link href="/" aria-current={current === "issues" ? "page" : undefined}>
            {messages.nav.issues}
          </Link>
          <Link href="/projects" aria-current={current === "projects" ? "page" : undefined}>
            {messages.nav.projects}
          </Link>
          <Link href="/review" aria-current={current === "review" ? "page" : undefined}>
            {messages.nav.review}
          </Link>
          <Link href="/verification" aria-current={current === "verification" ? "page" : undefined}>
            {messages.nav.verification}
          </Link>
          <Link href="/companies" aria-current={current === "companies" ? "page" : undefined}>
            {messages.nav.companies}
          </Link>
        </nav>
      ) : null}
      <form action={signOut}>
        <button type="submit" className="on-blue">
          {messages.signOut}
        </button>
      </form>
    </header>
  );
}
