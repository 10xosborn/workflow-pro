import type { ClientProjectView, ProjectOverview } from '@/features/projects/client-project';

// Demo data for the client's project screen on the dev-only state pages. The people are invented
// (the names follow PLAN.md's examples), and so are the figures. Friday 30 Oct 2026, late
// afternoon in Ghana, seen by a client in Michigan.
const pilotWeek: ProjectOverview = {
  name: 'House at Kasoa',
  viewerZone: 'America/Detroit',
  now: '2026-10-30T16:45:00Z',
  pilot: true,
  slab: { kind: 'item-waiting', itemId: 'kofi-m2', name: 'Kofi', days: 4, item: { kind: 'milestone', number: 2 } },
  onSite: [
    { id: 'kofi', name: 'Kofi Mensah', trade: 'mason', status: { kind: 'in', since: '2026-10-30T07:12:00Z', metres: 31, accuracy: 12 } },
    { id: 'yaw', name: 'Yaw Boateng', trade: 'labourer', status: { kind: 'in', since: '2026-10-30T07:40:00Z', metres: 18, accuracy: 8 } },
    { id: 'akua', name: 'Akua Owusu', trade: 'labourer', status: { kind: 'being-checked' } },
    { id: 'kwame', name: 'Kwame Asante', trade: 'steelBender', status: { kind: 'not-in-yet' } },
  ],
  photos: [
    { spotId: 'front', spotName: 'Front wall', takenAt: '2026-10-30T07:30:00Z', by: 'Kofi', checkInAt: '2026-10-30T07:12:00Z', metres: 31, accuracy: 12 },
    { spotId: 'back', spotName: 'Back wall', takenAt: '2026-10-30T08:02:00Z', by: 'Yaw', checkInAt: '2026-10-30T07:40:00Z', metres: 18, accuracy: 8 },
    { spotId: 'columns', spotName: 'Columns', takenAt: '2026-10-30T09:15:00Z', by: 'Kofi', checkInAt: '2026-10-30T07:12:00Z', metres: 26, accuracy: 10 },
    {
      spotId: 'side',
      spotName: 'Side wall',
      takenAt: '2026-10-30T09:40:00Z',
      by: 'Yaw',
      checkInAt: '2026-10-30T07:40:00Z',
      metres: 22,
      accuracy: 9,
      status: 'sending',
    },
  ],
  waiting: [{ id: 'yaw-week-to-24-oct', name: 'Yaw', endsOn: '2026-10-24T12:00:00Z', counted: 5, held: 1 }],
  days: [
    { date: '2026-10-30T12:00:00Z', kind: 'photographed', photographed: 4, total: 4 },
    { date: '2026-10-29T12:00:00Z', kind: 'held' },
    { date: '2026-10-28T12:00:00Z', kind: 'photographed', photographed: 3, total: 4 },
    { date: '2026-10-27T12:00:00Z', kind: 'photographed', photographed: 2, total: 4 },
    { date: '2026-10-26T12:00:00Z', kind: 'no-check-in' },
  ],
  issues: [{ id: 'cement', title: 'Cement not delivered', by: 'Kofi', at: '2026-10-30T08:20:00Z' }],
  payments: [
    { id: 'kofi-m2', contractId: 'kofi', name: 'Kofi', item: { kind: 'milestone', number: 2 }, agreed: 600000, recorded: 300000, confirmed: 300000 },
    { id: 'yaw-week-to-24-oct', contractId: 'yaw', name: 'Yaw', item: { kind: 'week', endsOn: '2026-10-24T12:00:00Z' }, agreed: 60000, recorded: 0, confirmed: 0 },
  ],
};

export const clientProjectStates = {
  'item-waiting': { status: 'ready', project: pilotWeek },
  'record-payment': {
    status: 'ready',
    project: { ...pilotWeek, slab: { kind: 'record-payment', itemId: 'kofi-m2', name: 'Kofi', item: { kind: 'milestone', number: 2 } } },
  },
  'up-to-date': { status: 'ready', project: { ...pilotWeek, slab: { kind: 'up-to-date', onSite: 3 }, waiting: [] } },
  offline: { status: 'ready', project: pilotWeek, offlineSince: '2026-10-30T07:40:00Z' },
  'no-crew': {
    status: 'ready',
    project: { ...pilotWeek, slab: { kind: 'waiting-for-crew' }, onSite: [], photos: [], waiting: [], days: [], issues: [], payments: [] },
  },
  loading: { status: 'loading', name: pilotWeek.name },
  error: { status: 'error', name: pilotWeek.name },
} satisfies Record<string, ClientProjectView>;

export type ClientProjectState = keyof typeof clientProjectStates;

/** Where each control takes the demo, so nothing on a state page is dead. */
export const clientProjectDemo: Partial<
  Record<ClientProjectState, { slab?: ClientProjectState; review?: ClientProjectState; record?: ClientProjectState; retry?: ClientProjectState }>
> = {
  'item-waiting': { slab: 'record-payment', review: 'up-to-date', record: 'up-to-date' },
  'record-payment': { slab: 'up-to-date', review: 'up-to-date', record: 'up-to-date' },
  'up-to-date': { record: 'up-to-date' },
  // Offline, the slab's action shows as "Needs signal" and can't be pressed.
  offline: { slab: 'item-waiting' },
  error: { retry: 'item-waiting' },
};

/** The stand-in photo for each spot: the same angle each day, further along. */
export const clientProjectPhotos = {
  front: { spot: 'front', courses: 9 },
  back: { spot: 'back', courses: 7 },
  columns: { spot: 'columns', courses: 5 },
  side: { spot: 'side', courses: 8 },
} as const;
