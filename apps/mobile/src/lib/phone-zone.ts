import { getCalendars } from 'expo-localization';

/**
 * The phone's own time zone, which the app shows Ghana time against (PLAN.md 9.2: the zone comes
 * from the phone). A browser may report none through its calendar, so the web build falls back to
 * the browser's own zone. With neither, null: times then read as Ghana time alone.
 */
export function phoneTimeZone(): string | null {
  try {
    return getCalendars()[0]?.timeZone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || null);
  } catch {
    return null;
  }
}
