import { formatTimeIn, ghanaTimeAgainst, ghanaTimeZone, minutesOf, zoneOffsetMinutes } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';

/**
 * The one line on lists about times (PLAN.md, section 14, Times): times are Ghana time, and how
 * that compares with the viewer's own zone, such as "Times are Ghana time, 5 hours ahead of
 * Detroit". A viewer in Ghana gets "Times are Ghana time".
 */
export function timeLine(t: TFunction, viewerZone: string, at: Date): string {
  const { minutes, city, inGhana } = ghanaTimeAgainst(viewerZone, at);
  if (inGhana) return t('time.line.ghana');
  if (minutes === 0) return t('time.line.same', { city });
  const ahead = minutes > 0;
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  if (rest !== 0) return t(ahead ? 'time.line.aheadMinutes' : 'time.line.behindMinutes', { hours, minutes: rest, city });
  return t(ahead ? 'time.line.ahead' : 'time.line.behind', { count: hours, city });
}

const minuteMs = 60_000;

/** A Ghana time of day ("07:00") on the Ghana date of `now`, as the clock in `timeZone` shows that moment ("02:00"). */
function ghanaClockIn(timeZone: string, ghanaTime: string, now: Date): string {
  const offset = zoneOffsetMinutes(ghanaTimeZone, now);
  const ghanaWallClock = new Date(now.getTime() + offset * minuteMs);
  const ghanaMidnight = Date.UTC(ghanaWallClock.getUTCFullYear(), ghanaWallClock.getUTCMonth(), ghanaWallClock.getUTCDate());
  return formatTimeIn(timeZone, new Date(ghanaMidnight + (minutesOf(ghanaTime) - offset) * minuteMs));
}

/**
 * The line under a project's working hours (DESIGN.md, Copy Voice): they are Ghana time, with the
 * viewer's own clock beside them when it differs, as it stands today, such as "Hours are Ghana time.
 * That's 02:00 to 11:00 in Detroit today."
 */
export function hoursLine(t: TFunction, viewerZone: string | null, hours: { start: string; end: string }, now: Date): string {
  const { minutes, city, inGhana } = ghanaTimeAgainst(viewerZone, now);
  if (inGhana || viewerZone === null) return t('project.form.hoursGhana');
  if (minutes === 0) return t('project.form.hoursSame', { city });
  return t('project.form.hoursBoth', { start: ghanaClockIn(viewerZone, hours.start, now), end: ghanaClockIn(viewerZone, hours.end, now), city });
}
