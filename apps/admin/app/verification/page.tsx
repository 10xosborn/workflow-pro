import { formatGhanaDay, formatGhanaTime } from "@workflow-pro/shared";

import { AdminBar } from "@/app/admin-bar";
import { IdleSignOut } from "@/app/idle-sign-out";
import { reviewDocument } from "@/app/verification/actions";
import { VerificationForm } from "@/app/verification/decision-form";
import { messages } from "@/lib/messages";
import { requireAdmin } from "@/lib/session";
import { comparisonOf, historyOf, moreWaiting, pathsOf, queueLimit, type PersonDocument, type WaitingDocument } from "@/lib/verification";

// The verification queue (slice 1.3, step 6; PLAN.md section 14), read with the admin's own
// two-factor session: the documents waiting for a decision, oldest first, each with its photos,
// what it's checked against (an ID beside the person's selfie) and their earlier decisions. Photo
// links are signed in one batch, for 5 minutes. Built once here; slice 1.4 adds business documents.

const at = (iso: string) => `${formatGhanaDay(new Date(iso))} ${formatGhanaTime(new Date(iso))}`;
const typeName = (type: string, label: string | null) => (type === "other_cert" && label ? label : (messages.verification.type[type] ?? type));

/** "Jun 2027", from a certificate's last valid day. */
function monthOf(day: string): string {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

function Photo({ url, alt }: { url: string | undefined; alt: string }) {
  if (!url) return <p className="muted">{messages.verification.noPhoto}</p>;
  // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link, which Next's image optimiser can't fetch.
  return <img src={url} alt={alt} width={240} height={160} className="thumb" loading="lazy" />;
}

export default async function VerificationPage() {
  const { admin, supabase } = await requireAdmin();
  const waitingRead = admin
    ? await supabase
        .from("documents")
        .select("id, version, type, label, front_path, back_path, expires_on, created_at, owner_profile_id, owner:profiles!documents_owner_profile_id_fkey(full_name)")
        .eq("status", "pending")
        .not("owner_profile_id", "is", null)
        .order("created_at")
        .limit(queueLimit)
    : null;
  // How many are waiting in all, so the page says when it shows only the oldest.
  const countRead = admin
    ? await supabase.from("documents").select("id", { count: "exact", head: true }).eq("status", "pending").not("owner_profile_id", "is", null)
    : null;
  const waiting = (waitingRead?.data ?? []) as unknown as WaitingDocument[];
  const owners = [...new Set(waiting.map((document) => document.owner_profile_id))];
  const theirsRead =
    admin && owners.length > 0
      ? await supabase
          .from("documents")
          .select("id, type, label, status, reject_code, front_path, files_deleted_at, created_at, reviewed_at, owner_profile_id")
          .in("owner_profile_id", owners)
          .order("created_at", { ascending: false })
      : null;
  const theirs = (theirsRead?.data ?? []) as unknown as PersonDocument[];
  const rows = waiting.map((document) => {
    const own = theirs.filter((other) => other.owner_profile_id === document.owner_profile_id);
    return { document, comparison: comparisonOf(document, own), history: historyOf(document, own) };
  });
  const paths = pathsOf(waiting, rows.map((row) => row.comparison));
  const signed = admin && paths.length > 0 ? await supabase.storage.from("documents").createSignedUrls(paths, 300) : null;
  const urls = new Map<string, string>();
  for (const link of signed?.data ?? []) if (link.path && link.signedUrl) urls.set(link.path, link.signedUrl);
  const loadFailed = Boolean(waitingRead?.error || theirsRead?.error || signed?.error);

  return (
    <>
      <AdminBar admin={admin} current="verification" />
      <main className="page">
        {!admin ? (
          <p className="block">{messages.dashboard.notAdmin}</p>
        ) : (
          <>
            <h1>{messages.verification.heading}</h1>
            <p className="muted">{messages.verification.intro}</p>
            {loadFailed ? (
              <p className="error block" role="alert">
                {messages.verification.loadFailed}
              </p>
            ) : null}
            {rows.length === 0 && !loadFailed ? <p className="block">{messages.verification.empty}</p> : null}
            {moreWaiting(rows.length, countRead?.count ?? null) ? <p className="notice">{messages.verification.showing(rows.length, countRead?.count ?? 0)}</p> : null}
            {rows.map(({ document, comparison, history }) => {
              const name = typeName(document.type, document.label);
              return (
                <section key={document.id} className="block" aria-labelledby={`document-${document.id}`}>
                  <h2 id={`document-${document.id}`}>
                    {document.owner?.full_name ?? messages.verification.unnamed} · {name}
                  </h2>
                  <p className="muted">
                    {messages.verification.uploaded(at(document.created_at))}
                    {document.expires_on ? ` · ${messages.verification.expires(monthOf(document.expires_on))}` : ""}
                  </p>
                  <div className="thumbs">
                    {document.front_path ? <Photo url={urls.get(document.front_path)} alt={messages.verification.photoAlt(name, messages.verification.front)} /> : null}
                    {document.back_path ? <Photo url={urls.get(document.back_path)} alt={messages.verification.photoAlt(name, messages.verification.back)} /> : null}
                    {comparison?.front_path ? (
                      <figure>
                        <Photo url={urls.get(comparison.front_path)} alt={messages.verification.compareWith(typeName(comparison.type, comparison.label))} />
                        <figcaption className="muted">{messages.verification.compareWith(typeName(comparison.type, comparison.label))}</figcaption>
                      </figure>
                    ) : null}
                  </div>
                  <h3>{messages.verification.history}</h3>
                  {history.length === 0 ? (
                    <p className="muted">{messages.verification.noHistory}</p>
                  ) : (
                    <ul>
                      {history.map((past) => (
                        <li key={past.id}>
                          {[
                            typeName(past.type, past.label),
                            messages.verification.status[past.status] ?? past.status,
                            past.reject_code ? (messages.verification.reasons[past.reject_code] ?? past.reject_code) : null,
                            past.reviewed_at ? formatGhanaDay(new Date(past.reviewed_at)) : null,
                            past.files_deleted_at ? messages.verification.filesRemoved : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </li>
                      ))}
                    </ul>
                  )}
                  <VerificationForm action={reviewDocument} documentId={document.id} version={document.version} />
                </section>
              );
            })}
          </>
        )}
      </main>
      <IdleSignOut />
    </>
  );
}
