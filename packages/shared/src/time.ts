// Ghana time for every record, with the viewer's own time beside it when it differs (DESIGN.md,
// Copy Voice). Ghana keeps no daylight saving, but the code always names the zone (PLAN.md,
// section 3), so no figure here assumes an offset.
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

/** How Ghana time compares with the viewer's at the moment `at`. */
export function ghanaTimeAgainst(viewerZone: string, at: Date): GhanaTimeAgainst {
  const last = viewerZone.split('/').pop() ?? viewerZone;
  return {
    minutes: zoneOffsetMinutes(ghanaTimeZone, at) - zoneOffsetMinutes(viewerZone, at),
    city: last.replace(/_/g, ' '),
    inGhana: viewerZone === ghanaTimeZone,
  };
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
