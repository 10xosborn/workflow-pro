import { signOut } from "@/app/actions";
import { IdleSignOut } from "@/app/idle-sign-out";
import { messages } from "@/lib/messages";
import { requireAdmin } from "@/lib/session";

// The admin panel's first page (P1 sign-in, step 5): the open ops issues. It reads them with the
// admin's own session, so the database's policies decide what shows: nothing without the admin
// claim on a two-factor session and a row in admin_users.
export default async function DashboardPage() {
  const { admin, supabase } = await requireAdmin();
  const issues = admin
    ? await supabase
        .from("ops_issues")
        .select("id, created_at, source, code, message, ref")
        .is("resolved_at", null)
        .order("created_at", { ascending: false })
        .limit(100)
    : null;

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
      <main className="page">
        {!admin ? (
          <p className="block">{messages.dashboard.notAdmin}</p>
        ) : (
          <>
            <h1>{messages.dashboard.heading}</h1>
            <p className="muted">{messages.dashboard.intro}</p>
            <section className="block">
              {issues?.error ? (
                <p className="error" role="alert">
                  {messages.dashboard.loadFailed}
                </p>
              ) : !issues?.data?.length ? (
                <p>{messages.dashboard.none}</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{messages.dashboard.columns.when}</th>
                      <th scope="col">{messages.dashboard.columns.source}</th>
                      <th scope="col">{messages.dashboard.columns.code}</th>
                      <th scope="col">{messages.dashboard.columns.detail}</th>
                      <th scope="col">{messages.dashboard.columns.ref}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {issues.data.map((issue) => (
                      <tr key={issue.id}>
                        <td>{new Date(issue.created_at).toLocaleString("en-GB", { timeZone: "Africa/Accra" })}</td>
                        <td>{issue.source}</td>
                        <td>{issue.code}</td>
                        <td>{issue.message ?? ""}</td>
                        <td>{issue.ref ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </main>
      <IdleSignOut />
    </>
  );
}
