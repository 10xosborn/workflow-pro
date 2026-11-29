import type { WayInScreenProps } from '@/features/work/WayInScreen';
import i18n from '@/i18n';

const t = i18n.t.bind(i18n);

// The way in before the first check-in (section 14; DS-14) in each state, for the state pages.
export const wayInStates = {
  consent: { step: 'consent' },
  'consent-offline': { step: 'consent', offline: true },
  'consent-failed': { step: 'consent', error: t('failure.needsSignal') },
  location: { step: 'location' },
  camera: { step: 'camera' },
} satisfies Record<string, Pick<WayInScreenProps, 'step' | 'offline' | 'working' | 'error'>>;

export type WayInState = keyof typeof wayInStates;
