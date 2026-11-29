import { formatGhanaDay } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';

import type { PlannedSlab } from './my-work';

/** A contract's planned-work fact in words: "Your work starts Mon 23 Nov", "Working today, 07:00 to 16:00" or "Next working day Wed 25 Nov". */
export function plannedFact(t: TFunction, slab: PlannedSlab): string {
  switch (slab.kind) {
    case 'starts':
      return t('work.slab.starts', { day: formatGhanaDay(new Date(slab.on)) });
    case 'today':
      return t('work.slab.today', { start: slab.start, end: slab.end });
    case 'next-day':
      return t('work.slab.nextDay', { day: formatGhanaDay(new Date(slab.on)) });
  }
}
