import type { PinCaptureView } from '@/features/work/PinCaptureScreen';

// The site lead's pin capture and spot proposal in each state, for the state pages.
const projectName = 'House at Kasoa';

export const pinStates = {
  looking: { pin: { status: 'ready', projectName, progress: { kind: 'looking', good: 2, latest: 7 }, sending: false } },
  ready: { pin: { status: 'ready', projectName, progress: { kind: 'ready', lat: 5.534, lng: -0.417, accuracy: 4, fixes: 6, looking: true }, sending: false } },
  sending: { pin: { status: 'ready', projectName, progress: { kind: 'ready', lat: 5.534, lng: -0.417, accuracy: 4, fixes: 9, looking: false }, sending: true } },
  failed: { pin: { status: 'ready', projectName, progress: { kind: 'failed', good: 1, best: 12 }, sending: false } },
  offline: { pin: { status: 'ready', projectName, progress: { kind: 'ready', lat: 5.534, lng: -0.417, accuracy: 4, fixes: 6, looking: true }, sending: false }, offline: true },
  'check-in-first': { pin: { status: 'blocked', projectName, block: 'check-in-first' } },
  proposed: { pin: { status: 'blocked', projectName, block: 'proposed' } },
  loading: { pin: { status: 'loading', projectName } },
  'propose-spot': { spot: { name: '' } },
  'propose-spot-named': { spot: { name: 'Front wall' } },
  'propose-spot-taken': { spot: { name: 'Front wall', taken: true } },
} satisfies Record<string, { pin?: PinCaptureView; offline?: boolean; spot?: { name: string; taken?: boolean } }>;

export type PinState = keyof typeof pinStates;
