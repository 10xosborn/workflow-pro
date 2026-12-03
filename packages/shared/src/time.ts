// Ghana time for every record, with the viewer's own time beside it when it differs (DESIGN.md,
// Copy Voice). Ghana keeps no daylight saving, but the code always names the zone (PLAN.md,
// section 3), so no figure here assumes an offset.
import { weekdays, type Weekday } from './project.ts';

export const ghanaTimeZone = 'Africa/Accra';

const partsIn = (timeZone: string, at: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, ...options }).formatToParts(at);

const part = (parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) =>
  parts.find((entry) => entry.type === type)?.value ?? '';

/** How many minutes `timeZone` is ahead of UTC at the moment `at` (negative when behind). */
export function zoneOffsetMinutes(timeZone: string, at: Date): number {
  const parts = partsIn(timeZone, at, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  });
  const number = (type: Intl.DateTimeFormatPartTypes) => Number(part(parts, type));
  const wallClockAsUtc = Date.UTC(number('year'), number('month') - 1, number('day'), number('hour'), number('minute'), number('second'));
  const wholeSeconds = Math.floor(at.getTime() / 1000) * 1000;
  return Math.round((wallClockAsUtc - wholeSeconds) / 60_000);
}

export type GhanaTimeAgainst = {
  /** Minutes Ghana time is ahead of the viewer's (negative when behind). */
  minutes: number;
  /** The viewer's zone as a place name: America/Detroit is "Detroit". */
  city: string;
  /** The viewer is in Ghana's own zone. */
  inGhana: boolean;
};

/**
 * How Ghana time compares with the viewer's at the moment `at`. A phone that reports no zone, or a
 * zone this engine doesn't know, counts as being on Ghana time: every time shown is Ghana time
 * anyway, and only the comparison with the viewer's own is left out.
 */
export function ghanaTimeAgainst(viewerZone: string | null | undefined, at: Date): GhanaTimeAgainst {
  const ghana: GhanaTimeAgainst = { minutes: 0, city: 'Accra', inGhana: true };
  if (!viewerZone || viewerZone === ghanaTimeZone) return ghana;
  let viewerOffset: number;
  try {
    viewerOffset = zoneOffsetMinutes(viewerZone, at);
  } catch {
    return ghana;
  }
  const last = viewerZone.split('/').pop() ?? viewerZone;
  return { minutes: zoneOffsetMinutes(ghanaTimeZone, at) - viewerOffset, city: last.replace(/_/g, ' '), inGhana: false };
}

/** The Ghana time of day, such as "07:12". */
export function formatGhanaTime(at: Date): string {
  const parts = partsIn(ghanaTimeZone, at, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${part(parts, 'hour')}:${part(parts, 'minute')}`;
}

/** The time of day in another zone, such as the viewer's own: "12:40". */
export function formatTimeIn(timeZone: string, at: Date): string {
  const parts = partsIn(timeZone, at, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${part(parts, 'hour')}:${part(parts, 'minute')}`;
}

/** The Ghana date, such as "Mon 26 Oct". */
export function formatGhanaDay(at: Date): string {
  const parts = partsIn(ghanaTimeZone, at, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${part(parts, 'weekday')} ${part(parts, 'day')} ${part(parts, 'month')}`;
}

/** The Ghana date with its year, for a day that may be years away, such as "Wed 31 Mar 2027". */
export function formatGhanaDayYear(at: Date): string {
  const parts = partsIn(ghanaTimeZone, at, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return `${part(parts, 'weekday')} ${part(parts, 'day')} ${part(parts, 'month')} ${part(parts, 'year')}`;
}

/** The Ghana date without its weekday, such as "23 Oct". */
export function formatGhanaDayMonth(at: Date): string {
  const parts = partsIn(ghanaTimeZone, at, { day: 'numeric', month: 'short' });
  return `${part(parts, 'day')} ${part(parts, 'month')}`;
}

/** The Ghana date as the database keeps it, such as "2026-11-23": the date that days, gaps and timesheets follow (section 9.2). */
export function ghanaDate(at: Date): string {
  const parts = partsIn(ghanaTimeZone, at, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${part(parts, 'year')}-${part(parts, 'month')}-${part(parts, 'day')}`;
}

/** The instant when Ghana's clocks show a date and a time of day, such as "2026-11-23" at "07:00". */
export function ghanaInstant(date: string, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const wallClockAsUtc = Date.parse(`${date}T00:00:00Z`) + ((hours ?? 0) * 60 + (minutes ?? 0)) * 60_000;
  return new Date(wallClockAsUtc - zoneOffsetMinutes(ghanaTimeZone, new Date(wallClockAsUtc)) * 60_000);
}

/** The Ghana weekday, as working days are kept. */
export function ghanaWeekday(at: Date): Weekday {
  const name = part(partsIn(ghanaTimeZone, at, { weekday: 'short' }), 'weekday').toLowerCase();
  const day = weekdays.find((weekday) => weekday === name);
  if (day === undefined) throw new Error(`unexpected weekday ${name}`);
  return day;
}

/** Within this long of its capture, a send counts as at once, as section 9.2's "sent within 2 minutes" does. */
export const sentAtOnceMs = 2 * 60 * 1000;

/**
 * How a capture sent later reads to the client (section 9.2; R3-11): the same Ghana day gives the
 * two times ("Taken 07:40, sent 09:55"), different days the two dates ("Taken 23 Oct, received 24
 * Oct"). The app words them; this gives the parts.
 */
export type SentLater =
  | { kind: 'at-once' }
  | { kind: 'same-day'; taken: string; sent: string }
  | { kind: 'other-day'; taken: string; received: string };

export function sentLater(takenAt: Date, receivedAt: Date): SentLater {
  if (receivedAt.getTime() - takenAt.getTime() <= sentAtOnceMs) return { kind: 'at-once' };
  if (ghanaDate(takenAt) === ghanaDate(receivedAt)) return { kind: 'same-day', taken: formatGhanaTime(takenAt), sent: formatGhanaTime(receivedAt) };
  return { kind: 'other-day', taken: formatGhanaDayMonth(takenAt), received: formatGhanaDayMonth(receivedAt) };
}

const hourMs = 60 * 60 * 1000;

/**
 * The end of a contract's working hours on an instant's Ghana day, when the contract works that day
 * and the instant comes before the end; null otherwise, which is outside working hours (SR-25). As
 * private.working_hours_end has it: `workingDays` is the contract's mask, bit 0 Monday, and
 * `hoursEnd` its "16:00" or "16:00:00".
 */
export function workingHoursEnd(workingDays: number, hoursEnd: string, at: Date): Date | null {
  if ((workingDays & (1 << weekdays.indexOf(ghanaWeekday(at)))) === 0) return null;
  const end = ghanaInstant(ghanaDate(at), hoursEnd);
  return at.getTime() < end.getTime() ? end : null;
}

/**
 * When a check-in's photo window ends and it checks out by itself (section 5.10; R3-44): at the end
 * of that day's working hours if it began before them, or 12 hours after it, whichever comes first,
 * as private.check_in_window_end has it.
 */
export function checkInWindowEnd(workingDays: number, hoursEnd: string, at: Date): Date {
  const limit = at.getTime() + 12 * hourMs;
  const end = workingHoursEnd(workingDays, hoursEnd, at);
  return end !== null && end.getTime() < limit ? end : new Date(limit);
}

/** How that automatic check-out is recorded, as private.auto_check_out_kind has it. */
export function autoCheckOutKind(workingDays: number, hoursEnd: string, at: Date): 'auto_end_of_hours' | 'auto_12h' {
  const end = workingHoursEnd(workingDays, hoursEnd, at);
  return end !== null && end.getTime() <= at.getTime() + 12 * hourMs ? 'auto_end_of_hours' : 'auto_12h';
}
