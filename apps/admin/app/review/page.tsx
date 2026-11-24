import { formatGhanaDay, formatGhanaTime } from "@workflow-pro/shared";

import { AdminBar } from "@/app/admin-bar";
import { IdleSignOut } from "@/app/idle-sign-out";
import { decideReviewItem, decideReviewStretch } from "@/app/review/actions";
import { DecisionForm } from "@/app/review/decision-form";
import { ReopenForm } from "@/app/review/reopen-form";
import { messages } from "@/lib/messages";
import { canDecideTogether, photoPaths, stretchesOf, stretchPayload, type QueueItem } from "@/lib/review";
import { requireAdmin } from "@/lib/session";

// The review queue (P3 build sheet, step 8; PLAN.md sections 5.9 and 14; DS-20), read with the
// admin's own two-factor session: the held captures by crew member and offline stretch, the
// decisions of the last 14 days with Reopen, the "Marked" check-ins, and the lenient first week's
// readout. Photo links are signed in one batch, for 10 minutes.

type Marked = { id: string; device_at: string; received_at: string; project_name: string; worker_name: string | null; marks: string[] };
type Spread = {
  device_model?: string | null;
  check_ins: number;
  distance_p95_m: number | null;
  distance_limit_m: number | null;
  accuracy_p95_m: number | null;
  accuracy_limit_m: number | null;
};
type Readout = { first_day: string | null; days: number; overall: Spread | null; by_model: Spread[] };

const at = (iso: string) => `${formatGhanaDay(new Date(iso))} ${formatGhanaTime(new Date(iso))}`;

function facts(item: QueueItem): string[] {
  const capture = item.capture;
  if (!capture) return [];
  const list: string[] = [];
  if (typeof capture.distance_m === "number") {
    list.push(capture.pin_status === "proposed" ? messages.review.facts.distanceProposed(Math.round(capture.distance_m)) : messages.review.facts.distance(Math.round(capture.distance_m)));
    if (capture.pin_method && capture.pin_method !== "gps") list.push(messages.review.facts.byHand);
  } else if (item.subject === "check_in") {
    list.push(messages.review.facts.noPin);
  }
  if (typeof capture.accuracy_m === "number") list.push(messages.review.facts.accuracy(Math.round(capture.accuracy_m)));
  if (typeof capture.clock_skew_s === "number" && Math.abs(capture.clock_skew_s) > 120) list.push(messages.review.facts.clock(Math.round(Math.abs(capture.clock_skew_s) / 60)));
  if (capture.spot_name) list.push(messages.review.facts.spot(capture.spot_name));
  return list;
}

const marksOf = (item: QueueItem) => (item.capture?.flags ?? []).filter((flag) => Object.hasOwn(messages.review.marks, flag));

/** A flag in the words the queue uses for reasons and marks. */
const flagWord = (flag: string) =>
  (messages.review.reasons as Record<string, string>)[flag] ?? (messages.review.marks as Record<string, string>)[flag] ?? flag;

function Photo({ url, spot }: { url: string | undefined; spot: string | null | undefined }) {
  // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link, which Next's image optimiser can't fetch.
  return url ? <img src={url} alt={messages.review.photoAlt(spot ?? null)} width={160} height={120} className="thumb" loading="lazy" /> : <p className="muted">{messages.review.photoMissing}</p>;
}

export default async function ReviewPage() {
  const { admin, supabase } = await requireAdmin();
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const [queue, recent, marked, readout] = admin
    ? await Promise.all([
        supabase.rpc("review_queue"),
        supabase
          .from("review_items")
          .select("id, version, subject, reasons, status, decided_at, decision_note")
          .neq("status", "open")
          .gte("decided_at", since)
          .order("decided_at", { ascending: false })
          .limit(50),
        supabase.rpc("marked_check_ins", { p_since: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString() }),
        supabase.rpc("lenient_week_readout"),
      ])
    : [null, null, null, null];

  const items = (queue?.data ?? []) as unknown as QueueItem[];
  const stretches = stretchesOf(items);
  const paths = photoPaths(items);
  const signed = admin && paths.length > 0 ? await supabase.storage.from("site-photos").createSignedUrls(paths, 600) : null;
  const urls = new Map<string, string>();
  for (const link of signed?.data ?? []) if (link.path && link.signedUrl) urls.set(link.path, link.signedUrl);
  const markedList = (marked?.data ?? []) as unknown as Marked[];
  const spread = (readout?.data ?? null) as unknown as Readout | null;
  const loadFailed = Boolean(queue?.error || recent?.error || marked?.error || readout?.error);

  return (
    <>
      <AdminBar admin={admin} current="review" />
      <main className="page">
        {!admin ? (
          <p className="block">{messages.dashboard.notAdmin}</p>
        ) : (
          <>
            <h1>{messages.review.heading}</h1>
            <p className="muted">{messages.review.intro}</p>
            {loadFailed ? (
              <p className="error block" role="alert">
                {messages.review.loadFailed}
              </p>
            ) : null}

            <section className="block" aria-labelledby="waiting">
              <h2 id="waiting">{messages.review.waiting.heading}</h2>
              {stretches.length === 0 ? <p>{messages.review.waiting.none}</p> : null}
              {stretches.map((stretch) => (
                <article key={stretch.key} className="stretch">
                  <h3>{messages.review.stretch(stretch.workerName ?? messages.review.unnamed, stretch.projectName, stretch.items.length)}</h3>
                  {stretch.items.map((item) => (
                    <div key={item.id} className="review-item">
                      <p>
                        <strong>{messages.review.subject[item.subject]}</strong>{" "}
                        {item.capture ? messages.review.times(at(item.capture.device_at), at(item.capture.received_at)) : null}
                      </p>
                      <ul className="reasons">
                        {item.reasons.map((reason) => (
                          <li key={reason}>{messages.review.reasons[reason] ?? reason}</li>
                        ))}
                      </ul>
                      {facts(item).length > 0 ? <p className="muted">{facts(item).join(" · ")}</p> : null}
                      {marksOf(item).length > 0 ? <p>{marksOf(item).map((mark) => messages.review.marks[mark]).join(" · ")}</p> : null}
                      <div className="thumbs">
                        {item.capture?.path ? <Photo url={urls.get(item.capture.path)} spot={item.capture.spot_name} /> : null}
                        {(item.capture?.photos ?? []).map((photo) => (
                          <Photo key={photo.id} url={urls.get(photo.path)} spot={photo.spot_name} />
                        ))}
                      </div>
                      {/* A held check-in's photo carries its own flags, which its check-in's decision would settle unseen. */}
                      {(item.capture?.photos ?? [])
                        .filter((photo) => (photo.flags ?? []).length > 0)
                        .map((photo) => (
                          <p key={`flags-${photo.id}`} className="muted">
                            {messages.review.photoFlags(photo.spot_name, (photo.flags ?? []).map(flagWord).join(" · "))}
                          </p>
                        ))}
                      <DecisionForm
                        action={decideReviewItem}
                        fields={{ itemId: item.id, version: String(item.version) }}
                        queueKey={`item-${item.id}`}
                        idPrefix={`item-${item.id}`}
                        submitLabel={messages.review.send}
                      />
                    </div>
                  ))}
                  {canDecideTogether(stretch) ? (
                    <DecisionForm
                      action={decideReviewStretch}
                      fields={{ items: JSON.stringify(stretchPayload(stretch)) }}
                      queueKey={`stretch-${stretch.items.map((item) => item.id).join(",")}`}
                      idPrefix={`stretch-${stretch.key}`}
                      submitLabel={messages.review.decideStretch(stretch.items.length)}
                    />
                  ) : null}
                </article>
              ))}
            </section>

            <section className="block" aria-labelledby="recent">
              <h2 id="recent">{messages.review.recent.heading}</h2>
              {!recent?.data?.length ? (
                <p>{messages.review.recent.none}</p>
              ) : (
                <table>
                  <tbody>
                    {recent.data.map((decision) => (
                      <tr key={decision.id}>
                        <td>{messages.review.subject[decision.subject]}</td>
                        <td>{messages.review.decided[decision.status]}</td>
                        <td>{decision.decided_at ? at(decision.decided_at) : null}</td>
                        <td>{decision.decision_note}</td>
                        <td>
                          <ReopenForm itemId={decision.id} version={decision.version} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="block" aria-labelledby="marked">
              <h2 id="marked">{messages.review.marked.heading}</h2>
              <p className="muted">{messages.review.marked.intro}</p>
              {markedList.length === 0 ? (
                <p>{messages.review.marked.none}</p>
              ) : (
                <table>
                  <tbody>
                    {markedList.map((check) => (
                      <tr key={check.id}>
                        <td>{check.worker_name ?? messages.review.unnamed}</td>
                        <td>{check.project_name}</td>
                        <td>{messages.review.times(at(check.device_at), at(check.received_at))}</td>
                        <td>{check.marks.map((mark) => messages.review.marks[mark] ?? mark).join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="block" aria-labelledby="lenient">
              <h2 id="lenient">{messages.review.lenient.heading}</h2>
              <p className="muted">{messages.review.lenient.intro}</p>
              {!spread?.overall || spread.overall.check_ins === 0 ? (
                <p>{messages.review.lenient.none}</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{messages.review.lenient.columns.phone}</th>
                      <th scope="col">{messages.review.lenient.columns.checkIns}</th>
                      <th scope="col">{messages.review.lenient.columns.distance}</th>
                      <th scope="col">{messages.review.lenient.columns.distanceLimit}</th>
                      <th scope="col">{messages.review.lenient.columns.accuracy}</th>
                      <th scope="col">{messages.review.lenient.columns.accuracyLimit}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[{ ...spread.overall, label: messages.review.lenient.overall }, ...spread.by_model.map((row) => ({ ...row, label: row.device_model ?? messages.review.lenient.noModel }))].map(
                      (row) => (
                        <tr key={row.label}>
                          <td>{row.label}</td>
                          <td>{row.check_ins}</td>
                          <td>{messages.review.lenient.metres(row.distance_p95_m)}</td>
                          <td>{messages.review.lenient.metres(row.distance_limit_m)}</td>
                          <td>{messages.review.lenient.metres(row.accuracy_p95_m)}</td>
                          <td>{messages.review.lenient.metres(row.accuracy_limit_m)}</td>
                        </tr>
                      ),
                    )}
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
