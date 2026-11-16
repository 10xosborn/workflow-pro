import { ghanaTimeAgainst } from '@workflow-pro/shared';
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
