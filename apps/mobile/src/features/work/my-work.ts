// What a crew member sees in P2 (build sheet, step 4): the terms WorkFlow Pro's admin recorded for
// them, to confirm, and the work they've confirmed. Dates are Ghana dates ("2026-11-23"), times are
// "07:00" in Ghana time, and amounts are whole pesewas.
import { weekdays, workingDaysFrom, type Weekday } from '@workflow-pro/shared';

import type { TradeKey } from '@/features/projects/client-project';

import type { WorkerContract, WorkerSlab } from './worker-contract';

export type WorkTerms = {
  projectName: string;
  area: { place: string; region: string } | null;
  /** The client as their crew knows them: the company's name, or the owner's own. None once the client deletes their account. */
  clientName: string | null;
  trade: TradeKey;
  pay: { basis: 'daily' | 'weekly'; pesewas: number };
  days: Weekday[];
  start: string;
  end: string;
  /** The first day of work. */
  startDate: string | null;
};

/** The admin's record of this person on a client's crew, waiting for them to confirm it. */
export type CrewInvite = WorkTerms & { id: string };

/** Work the person confirmed: an active contract, in pilot mode in P2. */
export type Engagement = WorkTerms & { contractId: string; projectId: string; pilot: boolean };

/** The columns `my_crew_invites()` and `my_work()` share. The generated types call them all non-null; these can be null. */
export type TermsRow = {
  project_name: string;
  place_name: string | null;
  region: string | null;
  client_name: string | null;
  trade_key: string;
  pay_basis: string;
  daily_rate_pesewas: number | null;
  weekly_wage_pesewas: number | null;
  working_days: number;
  hours_start: string;
  hours_end: string;
  start_date: string | null;
};

export function termsFrom(row: TermsRow): WorkTerms {
  return {
    projectName: row.project_name,
    area: row.place_name && row.region ? { place: row.place_name, region: row.region } : null,
    clientName: row.client_name,
    trade: row.trade_key as TradeKey,
    // P2 records a day rate or a weekly wage; the database ties each basis to its amount.
    pay: row.pay_basis === 'weekly' ? { basis: 'weekly', pesewas: row.weekly_wage_pesewas ?? 0 } : { basis: 'daily', pesewas: row.daily_rate_pesewas ?? 0 },
    days: workingDaysFrom(row.working_days),
    start: row.hours_start.slice(0, 5),
    end: row.hours_end.slice(0, 5),
    startDate: row.start_date,
  };
}

/** A Ghana date as noon that day, so showing it as a Ghana day can't slip to the day before or after. */
export const ghanaNoon = (date: string) => `${date}T12:00:00Z`;

// Ghana keeps GMT all year, so its date, clock and weekday are UTC's.
const ghanaDate = (at: Date) => at.toISOString().slice(0, 10);
const ghanaClock = (at: Date) => at.toISOString().slice(11, 16);
const weekdayOf = (at: Date): Weekday => weekdays[(at.getUTCDay() + 6) % 7];
const dayMs = 24 * 60 * 60 * 1000;

/** The facts a contract's slab can show before check-ins exist. */
export type PlannedSlab = Extract<WorkerSlab, { kind: 'starts' | 'today' | 'next-day' }>;

/**
 * The slab's fact on a contract before its first check-in, while check-ins don't exist yet (P2):
 * the first day of work while it's ahead, today's hours on a working day until they end, or else
 * the next working day.
 */
export function workSlab(terms: Pick<WorkTerms, 'days' | 'start' | 'end' | 'startDate'>, now: Date): PlannedSlab {
  const today = ghanaDate(now);
  if (terms.startDate !== null && terms.startDate > today) return { kind: 'starts', on: ghanaNoon(terms.startDate) };
  if (terms.days.includes(weekdayOf(now)) && ghanaClock(now) < terms.end) return { kind: 'today', start: terms.start, end: terms.end };
  const next = [1, 2, 3, 4, 5, 6, 7].map((ahead) => new Date(now.getTime() + ahead * dayMs)).find((day) => terms.days.includes(weekdayOf(day)));
  // The database holds at least one working day, so a next one is always found within the week.
  return { kind: 'next-day', on: ghanaNoon(ghanaDate(next ?? now)) };
}

/** A confirmed engagement as the contract screen shows it before the first check-in. */
export function engagementContract(engagement: Engagement, now: Date): WorkerContract {
  return {
    projectName: engagement.projectName,
    clientName: engagement.clientName,
    trade: engagement.trade,
    pilot: engagement.pilot,
    now: now.toISOString(),
    slab: workSlab(engagement, now),
    spotsLeft: [],
    prompts: [],
    items: [],
    issues: [],
    terms: engagement,
  };
}

export const reasonLimit = 500;

export type ReasonProblem = 'empty' | 'long';

/** The database's rule for a note about the terms (`decline_crew_invite`): something to say, in at most 500 characters. */
export function checkReason(reason: string): ReasonProblem | undefined {
  const text = reason.trim();
  if (text === '') return 'empty';
  // Counted by character, as Postgres's char_length counts them.
  if (Array.from(text).length > reasonLimit) return 'long';
  return undefined;
}

export type MyWorkView =
  | { status: 'loading' }
  | { status: 'error' }
  /** `offlineSince` is when the saved copy was taken, while the phone has no signal. */
  | { status: 'ready'; engagements: Engagement[]; now: string; offlineSince?: string };

export type ConfirmWorkView =
  | { step: 'terms'; invite: CrewInvite; confirming: boolean; error?: string }
  | { step: 'reason'; invite: CrewInvite; reason: string; problem?: ReasonProblem; sending: boolean; error?: string };
