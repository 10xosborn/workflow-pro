import type { SendingView } from '@/features/outbox/SendingScreen';

// The sending list in each state, for the state pages: Kofi's phone with a check-in the server
// refused, its photo moved with it, a photo unsent for 14 days, and a check-out still waiting.
const notAccepted: Extract<SendingView, { status: 'ready' }>['notAccepted'] = [
  { id: 'ci-1', kind: 'check_in', at: '2026-10-30T07:12:00Z', why: { kind: 'refused', reason: 'refusal.contractNotLive' } },
  { id: 'ph-1', kind: 'photo', at: '2026-10-30T07:40:00Z', why: { kind: 'needs' } },
  { id: 'ph-0', kind: 'photo', at: '2026-10-14T09:00:00Z', why: { kind: 'expired' } },
];
const waiting: Extract<SendingView, { status: 'ready' }>['waiting'] = [
  { id: 'co-1', kind: 'check_out', at: '2026-10-30T16:30:00Z' },
  { id: 'ph-2', kind: 'photo', at: '2026-10-30T15:10:00Z' },
];

export const sendingStates = {
  mixed: { view: { status: 'ready', notAccepted, waiting } },
  waiting: { view: { status: 'ready', notAccepted: [], waiting } },
  empty: { view: { status: 'ready', notAccepted: [], waiting: [] } },
  offline: { view: { status: 'ready', notAccepted: [], waiting }, offline: true },
  loading: { view: { status: 'loading' } },
} satisfies Record<string, { view: SendingView; offline?: boolean }>;

export type SendingState = keyof typeof sendingStates;
