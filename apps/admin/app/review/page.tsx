import { formatGhanaDay, formatGhanaTime } from "@workflow-pro/shared";

import { AdminBar } from "@/app/admin-bar";
import { IdleSignOut } from "@/app/idle-sign-out";
import { decideReviewItem, decideReviewStretch } from "@/app/review/actions";
import { Marks } from "@/app/review/mark-chip";
import { QueueTable, type QueueGroup } from "@/app/review/queue-table";
import { ReopenForm } from "@/app/review/reopen-form";
import { messages } from "@/lib/messages";
import { canDecideTogether, photoPaths, shownReasons, stretchesOf, stretchPayload, type QueueItem, type Stretch } from "@/lib/review";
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
  /** The suggested geofence is the floor, the pilot geofence (FINDING-020): the readings sat closer. */
  distance_floor?: boolean;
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

/** A readout figure in whole metres, in Barlow's tabular figures; a missing one says so in words. */
function Metres({ value }: { value: number | null }) {
  return value === null ? <span className="muted">{messages.review.lenient.notMeasured}</span> : <span className="figure">{messages.review.lenient.metres(value)}</span>;
}

/** The queue's stretches as the table's groups and rows, in the words the page shows. */
function groupsOf(stretches: Stretch[], urls: Map<string, string>): QueueGroup[] {
  return stretches.map((stretch) => {
    const who = stretch.workerName ?? messages.review.unnamed;
    return {
      key: stretch.key,
      heading: stretch.items.length > 1 ? messages.review.stretch(who, stretch.projectName, stretch.items.length) : null,
      together: canDecideTogether(stretch)
        ? { fields: { items: JSON.stringify(stretchPayload(stretch)) }, label: messages.review.decideStretch(stretch.items.length) }
        : null,
      rows: stretch.items.map((item) => {
        const capture = item.capture;
        const photos = [
          ...(capture?.path ? [{ path: capture.path, spot: capture.spot_name ?? null }] : []),
          ...(capture?.photos ?? []).map((photo) => ({ path: photo.path, spot: photo.spot_name })),
        ];
        return {
          key: item.id,
          who,
          project: stretch.projectName,
          what: capture ? `${messages.review.subject[item.subject]} · ${at(capture.device_at)}` : messages.review.subject[item.subject],
          why: shownReasons(item.reasons).map((reason) => messages.review.reasons[reason] ?? reason).join(" · "),
          times: capture ? messages.review.times(at(capture.device_at), at(capture.received_at)) : null,
          facts: facts(item).length > 0 ? facts(item).join(" · ") : null,
          marks: marksOf(item).map((mark) => messages.review.marks[mark]),
          photos: photos.map((photo) => ({ url: urls.get(photo.path) ?? null, alt: messages.review.photoAlt(photo.spot) })),
          // A held check-in's photo carries its own flags, which its check-in's decision would settle unseen.
          photoFlags: (capture?.photos ?? [])
            .filter((photo) => (photo.flags ?? []).length > 0)
            .map((photo) => messages.review.photoFlags(photo.spot_name, (photo.flags ?? []).map(flagWord).join(" · "))),
          fields: { itemId: item.id, version: String(item.version) },
        };
      }),
    };
  });
}

export default async function ReviewPage() {
  const { admin, supabase } = await requireAdmin();
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const [queue, recent, marked, readout] = admin
    ? await Promise.all([
        supabase.rpc("review_queue"),
        supabase
          .from("review_items")
          // Who, which project and when it was taken, so the admin can tell the decisions apart.
          .select(
            "id, version, subject, status, decided_at, decision_note, project:projects!review_items_project_id_fkey(name), contract:contracts!review_items_contract_id_fkey(invite:crew_invites!contracts_crew_invite_id_fkey(name_given), worker:profiles!contracts_worker_id_fkey(full_name)), check_in:check_ins!review_items_check_in_id_fkey(device_at), photo:photos!review_items_photo_id_fkey(device_at)",
          )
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
              {stretches.length === 0 ? (
                <p>{messages.review.waiting.none}</p>
              ) : (
                <QueueTable groups={groupsOf(stretches, urls)} decideItem={decideReviewItem} decideStretch={decideReviewStretch} />
              )}
            </section>

            <section className="block" aria-labelledby="recent">
              <h2 id="recent">{messages.review.recent.heading}</h2>
              {!recent?.data?.length ? (
                <p>{messages.review.recent.none}</p>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{messages.review.columns.who}</th>
                        <th scope="col">{messages.review.columns.project}</th>
                        <th scope="col">{messages.review.columns.what}</th>
                        <th scope="col">{messages.review.recent.columns.decision}</th>
                        <th scope="col">{messages.review.recent.columns.reason}</th>
                        <th scope="col">
                          <span className="visually-hidden">{messages.review.recent.reopen}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.data.map((decision) => {
                        const taken = decision.check_in?.device_at ?? decision.photo?.device_at ?? null;
                        const subject = messages.review.subject[decision.subject];
                        return (
                          <tr key={decision.id}>
                            <td className="nowrap">{decision.contract?.invite?.name_given ?? decision.contract?.worker?.full_name ?? messages.review.unnamed}</td>
                            <td className="nowrap">{decision.project?.name}</td>
                            <td className="nowrap">{taken ? `${subject} · ${at(taken)}` : subject}</td>
                            <td className="nowrap">{messages.review.recent.decidedAt(messages.review.decided[decision.status], decision.decided_at ? at(decision.decided_at) : null)}</td>
                            <td>{decision.decision_note}</td>
                            <td className="queue-action">
                              <ReopenForm itemId={decision.id} version={decision.version} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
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
                        <td>
                          <Marks labels={check.marks.map((mark) => messages.review.marks[mark] ?? mark)} />
                        </td>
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
                      <th scope="col" className="num">
                        {messages.review.lenient.columns.checkIns}
                      </th>
                      <th scope="col" className="num">
                        {messages.review.lenient.columns.distance}
                      </th>
                      <th scope="col" className="num">
                        {messages.review.lenient.columns.distanceLimit}
                      </th>
                      <th scope="col" className="num">
                        {messages.review.lenient.columns.accuracy}
                      </th>
                      <th scope="col" className="num">
                        {messages.review.lenient.columns.accuracyLimit}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {[{ ...spread.overall, label: messages.review.lenient.overall }, ...spread.by_model.map((row) => ({ ...row, label: row.device_model ?? messages.review.lenient.noModel }))].map(
                      (row) => (
                        <tr key={row.label}>
                          <td>{row.label}</td>
                          <td className="num">
                            <span className="figure">{row.check_ins}</span>
                          </td>
                          <td className="num">
                            <Metres value={row.distance_p95_m} />
                          </td>
                          <td className="num">
                            <Metres value={row.distance_limit_m} />
                            {row.distance_floor ? <span className="muted">{messages.review.lenient.floor}</span> : null}
                          </td>
                          <td className="num">
                            <Metres value={row.accuracy_p95_m} />
                          </td>
                          <td className="num">
                            <Metres value={row.accuracy_limit_m} />
                          </td>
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
