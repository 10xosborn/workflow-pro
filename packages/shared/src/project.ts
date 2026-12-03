// A project's rules for forms (P2 build sheet, step 3), the same as the database's checks in
// supabase/migrations/20261119100000_projects.sql, so a form refuses what the database would and
// says why in the person's words.

/** Monday first, as the working-days bitmask counts them: Monday = 1, Tuesday = 2 ... Sunday = 64. */
export const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof weekdays)[number];

export function workingDaysMask(days: readonly Weekday[]): number {
  return weekdays.reduce((mask, day, index) => (days.includes(day) ? mask | (1 << index) : mask), 0);
}

export function workingDaysFrom(mask: number): Weekday[] {
  return weekdays.filter((_, index) => (mask & (1 << index)) !== 0);
}

export type DayParts = { kind: 'range'; from: Weekday; to: Weekday } | { kind: 'list'; days: Weekday[] };

/** The working days as a run ("Mon to Fri") when three or more follow on, or one by one ("Mon, Wed, Fri"). */
export function dayParts(days: readonly Weekday[]): DayParts {
  const ordered = weekdays.filter((day) => days.includes(day));
  const first = weekdays.indexOf(ordered[0]);
  const runsOn = ordered.length >= 3 && ordered.every((day, index) => weekdays.indexOf(day) === first + index);
  return runsOn ? { kind: 'range', from: ordered[0], to: ordered[ordered.length - 1] } : { kind: 'list', days: ordered };
}

/** "07:00" or "07:00:00", as Postgres writes a time, in minutes after midnight. */
export function minutesOf(time: string): number {
  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(time);
  if (!match) throw new Error(`not a time of day: ${time}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Minutes after midnight as "07:30". */
export function timeOf(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** A time moved by half-hour steps, kept within the day (00:00 to 23:30). */
export function stepTime(time: string, steps: number): string {
  const moved = minutesOf(time) + steps * 30;
  return timeOf(Math.min(Math.max(moved, 0), 23 * 60 + 30));
}

export type GhanaPostResult = { ok: true; code: string } | { ok: false };

/**
 * A GhanaPost GPS digital address, such as GA-543-0125: two letters, then three or four digits,
 * then four. People type it many ways ("ga5430125", "GA 543 0125"), so spaces and dashes are
 * dropped and the dashes put back. Seven digits split 3 and 4, eight split 4 and 4.
 */
export function parseGhanaPost(input: string): GhanaPostResult {
  const compact = input.toUpperCase().replace(/[\s-]/g, '');
  const match = /^([A-Z]{2})(\d{7,8})$/.exec(compact);
  if (!match) return { ok: false };
  const digits = match[2];
  return { ok: true, code: `${match[1]}-${digits.slice(0, digits.length - 4)}-${digits.slice(-4)}` };
}

export const projectNameMax = 80;
export const addressMax = 200;
export const yourNameMax = 100;

/** What can be wrong with each field, so a form's line for each one exists. */
export type ProjectProblems = {
  name?: 'empty' | 'long' | 'control';
  address?: 'long' | 'control';
  ghanaPost?: 'invalid';
  days?: 'none_chosen';
  hours?: 'end_before_start';
  yourName?: 'empty' | 'long' | 'control';
};
export type ProjectField = keyof ProjectProblems;

export type ProjectInput = {
  name: string;
  placeId: string | null;
  address: string;
  ghanaPost: string;
  days: readonly Weekday[];
  start: string;
  end: string;
  /** Asked only when the person's profile has no name yet; null otherwise. */
  yourName: string | null;
  /** The day the work should be finished, a Ghana date (YYYY-MM-DD), or none (combined slice 1). */
  endDate: string | null;
};

export type ProjectValue = {
  name: string;
  placeId: string | null;
  addressText: string | null;
  ghanapostGps: string | null;
  workingDays: number;
  start: string;
  end: string;
  yourName: string | null;
  endDate: string | null;
};

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');
// Counted by character, as Postgres's char_length counts them, not in UTF-16 units.
const characters = (text: string) => Array.from(text).length;
/** Postgres's [[:cntrl:]]: the database refuses control characters in names and addresses. */
export const hasControl = (text: string) => [...text].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);

/** Checks a project form. Every field's problem is reported at once, so the form can mark them all. */
export function checkProject(input: ProjectInput): { ok: true; value: ProjectValue } | { ok: false; problems: ProjectProblems } {
  const problems: ProjectProblems = {};
  const name = tidy(input.name);
  if (name === '') problems.name = 'empty';
  else if (hasControl(name)) problems.name = 'control';
  else if (characters(name) > projectNameMax) problems.name = 'long';

  const address = tidy(input.address);
  if (hasControl(address)) problems.address = 'control';
  else if (characters(address) > addressMax) problems.address = 'long';

  let ghanapostGps: string | null = null;
  if (input.ghanaPost.trim() !== '') {
    const parsed = parseGhanaPost(input.ghanaPost);
    if (parsed.ok) ghanapostGps = parsed.code;
    else problems.ghanaPost = 'invalid';
  }

  if (input.days.length === 0) problems.days = 'none_chosen';
  if (minutesOf(input.start) >= minutesOf(input.end)) problems.hours = 'end_before_start';

  let yourName: string | null = null;
  if (input.yourName !== null) {
    yourName = tidy(input.yourName);
    if (yourName === '') problems.yourName = 'empty';
    else if (hasControl(yourName)) problems.yourName = 'control';
    else if (characters(yourName) > yourNameMax) problems.yourName = 'long';
  }

  if (Object.keys(problems).length > 0) return { ok: false, problems };
  return {
    ok: true,
    value: {
      name,
      placeId: input.placeId,
      addressText: address === '' ? null : address,
      ghanapostGps,
      workingDays: workingDaysMask(input.days),
      start: input.start,
      end: input.end,
      yourName,
      endDate: input.endDate,
    },
  };
}
