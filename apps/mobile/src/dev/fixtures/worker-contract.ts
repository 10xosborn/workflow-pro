import type { WorkerContract, WorkerContractView } from '@/features/work/worker-contract';

// Demo data for the worker's active contract, as Kofi (invented, like everyone here) sees it on
// Fri 30 Oct 2026: checked in, two spots still to photograph, and a payment to answer.
const kofi: WorkerContract = {
  projectName: 'House at Kasoa',
  clientName: 'Akosua Mensah',
  trade: 'mason',
  pilot: true,
  now: '2026-10-30T09:20:00Z',
  slab: { kind: 'photos-to-take', checkedInAt: '2026-10-30T07:12:00Z', done: 2, total: 4, nextSpot: 'Columns', nextSpotId: 'columns' },
  today: { kind: 'in', at: '2026-10-30T07:12:00Z', metres: 31, accuracy: 12 },
  spotsLeft: [
    { spotId: 'columns', name: 'Columns' },
    { spotId: 'side', name: 'Side wall' },
  ],
  prompts: [{ id: 'm1-payment', milestone: 1, amount: 300000, recordedOn: '2026-10-29T18:00:00Z', overdue: false }],
  current: {
    milestone: 2,
    title: 'Blockwork to lintel',
    amount: 600000,
    pegs: { agreed: true, submitted: true, approved: false, recorded: false, confirmed: false },
  },
  items: [
    { id: 'm1', milestone: 1, title: 'Footings', amount: 300000, state: 'approved' },
    { id: 'm2', milestone: 2, title: 'Blockwork to lintel', amount: 600000, state: 'submitted' },
    { id: 'm3', milestone: 3, title: 'Lintel and roof beam', amount: 450000, state: 'not-started' },
  ],
  issues: [{ id: 'cement', title: 'Cement not delivered', by: 'Kofi', at: '2026-10-30T08:20:00Z' }],
};

export const workerContractStates = {
  'photos-to-take': { status: 'ready', contract: kofi },
  'not-checked-in': {
    status: 'ready',
    contract: {
      ...kofi,
      now: '2026-10-30T06:50:00Z',
      slab: { kind: 'not-checked-in' },
      today: { kind: 'not-in', startsAt: '2026-10-30T07:00:00Z' },
      spotsLeft: [],
    },
  },
  'can-submit': {
    status: 'ready',
    contract: {
      ...kofi,
      slab: { kind: 'can-submit', milestone: 3 },
      spotsLeft: [],
      prompts: [],
      current: { milestone: 3, title: 'Lintel and roof beam', amount: 450000, pegs: { agreed: true, submitted: false, approved: false, recorded: false, confirmed: false } },
      items: kofi.items.map((item) => (item.milestone === 2 ? { ...item, state: 'approved' } : item.milestone === 3 ? { ...item, state: 'in-progress' } : item)),
    },
  },
  'payment-overdue': {
    status: 'ready',
    contract: { ...kofi, prompts: [{ id: 'm1-payment', milestone: 1, amount: 300000, recordedOn: '2026-10-26T18:00:00Z', overdue: true }] },
  },
  'checked-out': {
    status: 'ready',
    contract: { ...kofi, now: '2026-10-30T16:40:00Z', slab: { kind: 'checked-out', at: '2026-10-30T16:30:00Z' }, today: { kind: 'out', at: '2026-10-30T16:30:00Z' }, spotsLeft: [] },
  },
  offline: {
    status: 'ready',
    offlineSince: '2026-10-30T07:40:00Z',
    contract: { ...kofi, today: { kind: 'in', at: '2026-10-30T07:12:00Z', metres: 31, accuracy: 12, queued: true } },
  },
  // Offline since 07:40: the check-in and a photo taken since are both still on the phone.
  'offline-photo': {
    status: 'ready',
    offlineSince: '2026-10-30T07:40:00Z',
    contract: { ...kofi, today: { kind: 'in', at: '2026-10-30T07:12:00Z', metres: 31, accuracy: 12, queued: true }, photosOnPhone: 1 },
  },
  // The check-in has sent; a photo taken in a patch without signal waits on the phone.
  'photo-on-phone': { status: 'ready', contract: { ...kofi, photosOnPhone: 1 } },
  'site-lead': {
    status: 'ready',
    contract: {
      ...kofi,
      siteLead: {
        pin: 'proposed',
        captureFailed: false,
        spots: [
          { spotId: 'columns', name: 'Columns', status: 'live', reason: null, referenceWaiting: false, referenceRejectedReason: null },
          { spotId: 'front', name: 'Front wall', status: 'live', reason: null, referenceWaiting: false, referenceRejectedReason: 'Too dark to see the blocks' },
          { spotId: 'gate', name: 'Gate', status: 'proposed', reason: null, referenceWaiting: true, referenceRejectedReason: null },
          { spotId: 'roof', name: 'Roof', status: 'rejected', reason: 'Not safe to reach each day', referenceWaiting: false, referenceRejectedReason: null },
        ],
      },
    },
  },
  'site-lead-no-pin': {
    status: 'ready',
    contract: { ...kofi, siteLead: { pin: 'none', captureFailed: true, spots: [] } },
  },
  loading: { status: 'loading' },
  error: { status: 'error' },
} satisfies Record<string, WorkerContractView>;

export type WorkerContractState = keyof typeof workerContractStates;

/** Where each control takes the demo, so nothing on a state page is dead. */
export const workerContractDemo: Partial<
  Record<WorkerContractState, { slab?: WorkerContractState; photo?: WorkerContractState; checkOut?: WorkerContractState; answer?: WorkerContractState; retry?: WorkerContractState }>
> = {
  'not-checked-in': { slab: 'photos-to-take' },
  'photos-to-take': { slab: 'checked-out', photo: 'checked-out', checkOut: 'checked-out', answer: 'checked-out' },
  'payment-overdue': { slab: 'checked-out', photo: 'checked-out', checkOut: 'checked-out', answer: 'photos-to-take' },
  'can-submit': { slab: 'checked-out' },
  offline: { slab: 'offline', photo: 'offline', checkOut: 'checked-out', answer: 'offline' },
  'offline-photo': { slab: 'offline-photo', photo: 'offline-photo', checkOut: 'checked-out', answer: 'offline-photo' },
  'photo-on-phone': { slab: 'checked-out', photo: 'checked-out', checkOut: 'checked-out', answer: 'checked-out' },
  error: { retry: 'photos-to-take' },
};
