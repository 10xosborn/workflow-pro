"use client";

import { weekdays, type Weekday } from "@workflow-pro/shared";
import { useActionState, useEffect, useRef } from "react";

import { addCrewMember } from "@/app/projects/actions";
import type { CrewField } from "@/lib/crew";
import { messages } from "@/lib/messages";

export type CrewFormProps = {
  projectId: string;
  /** Made once per page render: a submit retried after a lost answer replays instead of adding twice. */
  formId: string;
  trades: { id: string; name: string }[];
  /** The project's own days and hours, which most of its crew share. */
  defaults: { days: Weekday[]; hoursStart: string; hoursEnd: string };
  /** The invites still waiting: the "added" notice shows only while the person it names is one of them. */
  liveIds: string[];
  /** The project's fact, which the sticky bar keeps beside "Add to the crew". */
  fact: string;
};

const words = messages.project.add;
const formElementId = "crew-form";

/** The control each problem's field starts with, which takes the focus after a refused add. */
const firstControl: Record<CrewField, string> = {
  name: "crew-name",
  phone: "crew-phone",
  trade: "crew-trade",
  amount: "crew-amount",
  days: `crew-day-${weekdays[0]}`,
  hours: "crew-hours-start",
  startDate: "crew-start-date",
};

/**
 * Records one person on the crew with the terms the client and they agreed (P2 build sheet, step
 * 5). Every field's problem shows at once, in the form; a refused form keeps what was typed. Once
 * the project is marked, "Add to the crew" is the sticky bar's one orange action (DESIGN.md: the
 * slab holds the screen's fact and its action), so this draws the bar too.
 */
export function CrewForm({ projectId, formId, trades, defaults, liveIds, fact }: CrewFormProps) {
  const [state, action, pending] = useActionState(addCrewMember, undefined);
  const message = useRef<HTMLParagraphElement>(null);
  const values = state?.values;
  const problem = (field: CrewField) => (state?.problems?.includes(field) ? words.problems[field] : undefined);
  const added = Boolean(state?.done && state.inviteId && liveIds.includes(state.inviteId));

  // The button sits in the bar, away from the fields: after a try, the first field with a problem
  // takes the focus, or the refusal or the notice comes into view.
  useEffect(() => {
    const first = state?.problems?.[0];
    if (first) document.getElementById(firstControl[first])?.focus();
    else message.current?.scrollIntoView({ block: "nearest" });
  }, [state]);

  return (
    <>
      <form id={formElementId} action={action} className="block" noValidate>
        <h2>{words.heading}</h2>
        <p className="muted">{words.intro}</p>
        <input type="hidden" name="id" value={formId} />
        <input type="hidden" name="projectId" value={projectId} />

        <div className="form-grid">
          <Field label={words.fields.name} error={problem("name")} id="crew-name">
            <input id="crew-name" name="name" autoComplete="off" defaultValue={values?.name ?? ""} {...invalid(problem("name"), "crew-name")} />
          </Field>
          <Field label={words.fields.phone} error={problem("phone")} id="crew-phone">
            <input id="crew-phone" name="phone" type="tel" autoComplete="off" defaultValue={values?.phone ?? ""} {...invalid(problem("phone"), "crew-phone")} />
          </Field>
          <Field label={words.fields.trade} error={problem("trade")} id="crew-trade">
            {/* React resets a form after its action but leaves a select's choice behind; the key remounts it with what was sent. */}
            <select key={values?.tradeId ?? ""} id="crew-trade" name="tradeId" defaultValue={values?.tradeId ?? ""} {...invalid(problem("trade"), "crew-trade")}>
              <option value="" disabled>
                {words.fields.tradeChoose}
              </option>
              {trades.map((trade) => (
                <option key={trade.id} value={trade.id}>
                  {trade.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="form-grid">
          <fieldset>
            <legend>{words.fields.pay}</legend>
            <div className="choices">
              <label>
                <input type="radio" name="payBasis" value="daily" defaultChecked={(values?.payBasis ?? "daily") === "daily"} />
                {words.fields.daily}
              </label>
              <label>
                <input type="radio" name="payBasis" value="weekly" defaultChecked={values?.payBasis === "weekly"} />
                {words.fields.weekly}
              </label>
            </div>
          </fieldset>
          <Field label={words.fields.amount} error={problem("amount")} id="crew-amount">
            <input id="crew-amount" name="amount" inputMode="decimal" autoComplete="off" defaultValue={values?.amount ?? ""} {...invalid(problem("amount"), "crew-amount")} />
          </Field>
        </div>

        <fieldset aria-describedby={problem("days") ? "crew-days-error" : undefined}>
          <legend>{words.fields.days}</legend>
          <div className="choices">
            {weekdays.map((day) => (
              <label key={day}>
                <input id={`crew-day-${day}`} type="checkbox" name="days" value={day} defaultChecked={(values?.days ?? defaults.days).includes(day)} />
                {messages.weekdays[day]}
              </label>
            ))}
          </div>
          {problem("days") ? (
            <p id="crew-days-error" className="field-error">
              {problem("days")}
            </p>
          ) : null}
        </fieldset>

        <div className="form-grid">
          <Field label={words.fields.hoursStart} error={problem("hours")} id="crew-hours-start">
            <input id="crew-hours-start" name="hoursStart" type="time" defaultValue={values?.hoursStart ?? defaults.hoursStart} {...invalid(problem("hours"), "crew-hours-start")} />
          </Field>
          <Field label={words.fields.hoursEnd} id="crew-hours-end">
            <input id="crew-hours-end" name="hoursEnd" type="time" defaultValue={values?.hoursEnd ?? defaults.hoursEnd} aria-invalid={problem("hours") ? true : undefined} />
          </Field>
          <Field label={words.fields.startDate} error={problem("startDate")} id="crew-start-date">
            <input id="crew-start-date" name="startDate" type="date" defaultValue={values?.startDate ?? ""} {...invalid(problem("startDate"), "crew-start-date")} />
          </Field>
        </div>

        {/* A state carries a refusal or a notice, never both. */}
        {state?.error ? (
          <p ref={message} className="error" role="alert">
            {state.error}
          </p>
        ) : null}
        {added ? (
          <p ref={message} className="notice" role="status">
            {state?.done}
          </p>
        ) : null}
      </form>

      {/* DESIGN.md: on a desktop detail page the slab becomes a sticky action bar, with one fact and at most one orange action. */}
      <div className="action-bar">
        <p>{fact}</p>
        {/* The label stays while it sends (DESIGN.md's loading state); the disabled face shows it's on its way. */}
        <button type="submit" form={formElementId} className="primary" disabled={pending} aria-busy={pending || undefined}>
          {words.submit}
        </button>
      </div>
    </>
  );
}

const invalid = (error: string | undefined, id: string) => (error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {});

function Field({ label, error, id, children }: { label: string; error?: string; id: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
