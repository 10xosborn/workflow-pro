"use client";

import { Fragment, useState } from "react";

import type { ReviewState } from "@/app/review/actions";
import { DecisionForm, useQueuedDecision } from "@/app/review/decision-form";
import { Marks } from "@/app/review/mark-chip";
import { messages } from "@/lib/messages";

type Action = (state: ReviewState, form: FormData) => Promise<ReviewState>;

/** One held capture as a row of the queue, with what its decision shows once the row is open. */
export type QueueRow = {
  key: string;
  who: string;
  project: string;
  /** "Check-in · Sat 28 Nov 23:12": what it is and when it was taken. */
  what: string;
  /** Why it's held, in the words the admin decides on. */
  why: string;
  /** "Taken … · received …". */
  times: string | null;
  facts: string | null;
  marks: string[];
  photos: { url: string | null; alt: string }[];
  photoFlags: string[];
  fields: Record<string, string>;
};

/** A crew member's stretch: its rows, with one decision for all when its clock checks passed. */
export type QueueGroup = {
  key: string;
  /** Shown for a stretch of two or more: "Kofi Mensah · House at Kasoa · 3 items". */
  heading: string | null;
  rows: QueueRow[];
  together: { fields: Record<string, string>; label: string } | null;
};

/**
 * The review queue as DESIGN.md sets admin queues: a table with 48-high rows, longest waiting
 * first, grouped by crew member and stretch. A row's secondary Decide opens its facts and its
 * decision in place, one at a time, so the page has one orange action (the open decision's).
 */
export function QueueTable({ groups, decideItem, decideStretch }: { groups: QueueGroup[]; decideItem: Action; decideStretch: Action }) {
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="table-scroll">
      <table className="queue">
        <thead>
          <tr>
            <th scope="col">{messages.review.columns.who}</th>
            <th scope="col">{messages.review.columns.project}</th>
            <th scope="col">{messages.review.columns.what}</th>
            <th scope="col">{messages.review.columns.why}</th>
            <th scope="col">
              <span className="visually-hidden">{messages.review.decisionLabel}</span>
            </th>
          </tr>
        </thead>
        {groups.map((group) => {
          const stretchKey = `stretch-${group.key}`;
          return (
            <tbody key={group.key}>
              {group.heading ? (
                <tr className={open === stretchKey ? "queue-group deciding" : "queue-group"}>
                  <th scope="rowgroup" colSpan={4}>
                    {group.heading}
                  </th>
                  <td className="queue-action">
                    {group.together ? (
                      <RowAction
                        queueKey={`stretch-${group.rows.map((row) => row.key).join(",")}`}
                        label={group.together.label}
                        open={open === stretchKey}
                        onOpen={() => setOpen(stretchKey)}
                        onClose={close}
                      />
                    ) : null}
                  </td>
                </tr>
              ) : null}
              {group.together && open === stretchKey ? (
                <tr className="decide-row">
                  <td colSpan={5}>
                    <DecisionForm
                      action={decideStretch}
                      fields={group.together.fields}
                      queueKey={`stretch-${group.rows.map((row) => row.key).join(",")}`}
                      idPrefix={stretchKey}
                      submitLabel={group.together.label}
                    />
                  </td>
                </tr>
              ) : null}
              {group.rows.map((row) => (
                <Fragment key={row.key}>
                  <tr className={open === row.key ? "deciding" : undefined}>
                    <td className="nowrap">{row.who}</td>
                    <td className="nowrap">{row.project}</td>
                    <td className="nowrap">{row.what}</td>
                    <td>{row.why}</td>
                    <td className="queue-action">
                      <RowAction queueKey={`item-${row.key}`} label={messages.review.send} open={open === row.key} onOpen={() => setOpen(row.key)} onClose={close} />
                    </td>
                  </tr>
                  {open === row.key ? (
                    <tr className="decide-row">
                      <td colSpan={5}>
                        <ItemDetail row={row} />
                        <DecisionForm action={decideItem} fields={row.fields} queueKey={`item-${row.key}`} idPrefix={`item-${row.key}`} submitLabel={messages.review.send} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

/** A row's own control: Decide or Close, or, while its decision counts down with the row closed, its Undo. */
function RowAction({ queueKey, label, open, onOpen, onClose }: { queueKey: string; label: string; open: boolean; onOpen: () => void; onClose: () => void }) {
  const { waiting, pending, undo } = useQueuedDecision(queueKey);
  if (waiting && !open) {
    return (
      <span className="undo" role="status">
        <span>{messages.review.sendingIn[waiting.decision]?.(waiting.left)}</span>
        <button type="button" className="small" onClick={undo}>
          {messages.review.undo}
        </button>
      </span>
    );
  }
  if (pending && !open) return <span className="muted">{messages.review.sending}</span>;
  if (open) {
    // The open form shows its own countdown; Close waits until it's done.
    return waiting || pending ? null : (
      <button type="button" className="small" onClick={onClose} aria-expanded="true">
        {messages.review.close}
      </button>
    );
  }
  return (
    <button type="button" className="small" onClick={onOpen} aria-expanded="false">
      {label}
    </button>
  );
}

/** What the admin reads before deciding: when, the facts, the marks and the photos. */
function ItemDetail({ row }: { row: QueueRow }) {
  return (
    <div className="item-detail">
      {row.times ? <p>{row.times}</p> : null}
      {row.facts ? <p className="muted">{row.facts}</p> : null}
      {row.marks.length > 0 ? <Marks labels={row.marks} /> : null}
      {row.photos.length > 0 ? (
        <div className="thumbs">
          {row.photos.map((photo, index) =>
            photo.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link, which Next's image optimiser can't fetch.
              <img key={index} src={photo.url} alt={photo.alt} width={160} height={120} className="thumb" loading="lazy" />
            ) : (
              <p key={index} className="muted">
                {messages.review.photoMissing}
              </p>
            ),
          )}
        </div>
      ) : null}
      {row.photoFlags.map((line) => (
        <p key={line} className="muted">
          {line}
        </p>
      ))}
    </div>
  );
}
