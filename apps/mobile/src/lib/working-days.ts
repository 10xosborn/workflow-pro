import { dayParts, type Weekday } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';

/** The working days in words: a run of three or more as "Mon to Sat", other days one by one, "Mon, Wed, Fri". */
export function workingDaysLine(t: TFunction, days: readonly Weekday[]): string {
  const parts = dayParts(days);
  if (parts.kind === 'range') return t('project.setup.dayRange', { from: t(`weekday.short.${parts.from}`), to: t(`weekday.short.${parts.to}`) });
  return parts.days.map((day) => t(`weekday.short.${day}`)).join(', ');
}
