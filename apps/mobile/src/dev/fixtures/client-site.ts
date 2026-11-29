import type { PinReview } from '@/features/projects/pin-review';
import type { SiteLeadView } from '@/features/projects/SiteLeadScreen';
import type { SpotReview } from '@/features/projects/spot-review';

// The client's site record screens in each state, for the state pages (P3 build sheet, step 7):
// naming the site lead, checking the pin and deciding on spots. People and figures are invented;
// the place is the public centre of Kasoa town.
const projectName = 'House at Kasoa';

const crew: Extract<SiteLeadView, { status: 'ready' }>['crew'] = [
  { contractId: 'kofi', name: 'Kofi Mensah', trade: 'mason', current: true },
  { contractId: 'yaw', name: 'Yaw Boateng', trade: 'labourer', current: false },
  { contractId: 'kwame', name: 'Kwame Asante', trade: 'steelBender', current: false },
];

const pin: PinReview = {
  status: 'proposed',
  version: 1,
  accuracy_m: 6.5,
  method: 'gps',
  fix_count: 5,
  proposed_at: '2026-11-23T07:40:00Z',
  proposed_by: 'Kofi Mensah',
  distance_m: 412,
  area: { name: 'Kasoa', district: 'Awutu Senya East Municipal' },
  nearest: { name: 'Kasoa', district: 'Awutu Senya East Municipal', distance_m: 1240 },
  ghanapost_gps: 'CG-0397-5028',
  has_site_lead: true,
  capture_failed: false,
  crew_cluster: { distance_m: 38, check_ins: 12, people: 3 },
};

const proposedSpot: SpotReview = {
  spot_id: 'front',
  name: 'Front wall',
  status: 'proposed',
  current: null,
  waiting: { reference_id: 'ref-1', photo_id: 'photo-1', path: null, device_at: '2026-11-23T07:55:00Z', taken_by: 'Kofi Mensah' },
};
const rebaseSpot: SpotReview = {
  spot_id: 'columns',
  name: 'Columns',
  status: 'live',
  current: { photo_id: 'photo-0', path: null, valid_from: '2026-11-16T09:00:00Z' },
  waiting: { reference_id: 'ref-2', photo_id: 'photo-2', path: null, device_at: '2026-11-23T08:10:00Z', taken_by: 'Kofi Mensah' },
};
const liveSpot: SpotReview = { spot_id: 'back', name: 'Back wall', status: 'live', current: { photo_id: 'photo-3', path: null, valid_from: '2026-11-16T09:00:00Z' }, waiting: null };

export const clientSiteStates = {
  'site-lead': { screen: 'site-lead', view: { status: 'ready', projectName, crew, saving: false }, chosen: null },
  'site-lead-chosen': { screen: 'site-lead', view: { status: 'ready', projectName, crew, saving: false }, chosen: 'yaw' },
  'site-lead-first': { screen: 'site-lead', view: { status: 'ready', projectName, crew: crew.map((row) => ({ ...row, current: false })), saving: false }, chosen: null },
  'site-lead-offline': { screen: 'site-lead', view: { status: 'ready', projectName, crew, saving: false }, chosen: 'yaw', offline: true },
  'site-lead-loading': { screen: 'site-lead', view: { status: 'loading' } },
  'site-lead-error': { screen: 'site-lead', view: { status: 'error' }, retry: 'site-lead' },
  'pin-proposed': { screen: 'pin', view: { status: 'ready', projectName, pin, working: null } },
  'pin-offline': { screen: 'pin', view: { status: 'ready', projectName, pin, working: null }, offline: true },
  'pin-loading': { screen: 'pin', view: { status: 'loading', projectName } },
  'pin-error': { screen: 'pin', view: { status: 'error', projectName }, retry: 'pin-proposed' },
  'pin-confirming': { screen: 'pin', view: { status: 'ready', projectName, pin, working: 'confirm' } },
  'pin-confirmed': { screen: 'pin', view: { status: 'ready', projectName, pin: { ...pin, status: 'confirmed' }, working: null } },
  'pin-failed': { screen: 'pin', view: { status: 'ready', projectName, pin: { ...pin, status: 'none', capture_failed: true }, working: null } },
  'pin-lost-race': { screen: 'pin', view: { status: 'ready', projectName, pin, working: null, error: 'This changed since you opened it. Check it again.' } },
  'spot-proposed': { screen: 'spot', view: { status: 'ready', projectName, spot: proposedSpot, working: null } },
  'spot-rebase': { screen: 'spot', view: { status: 'ready', projectName, spot: rebaseSpot, working: null } },
  'spot-live': { screen: 'spot', view: { status: 'ready', projectName, spot: liveSpot, working: null } },
  'spot-gone': { screen: 'spot', view: { status: 'gone', projectName } },
  'spot-offline': { screen: 'spot', view: { status: 'ready', projectName, spot: proposedSpot, working: null }, offline: true },
  'spot-loading': { screen: 'spot', view: { status: 'loading', projectName } },
  'spot-error': { screen: 'spot', view: { status: 'error', projectName }, retry: 'spot-proposed' },
} as const;

export type ClientSiteState = keyof typeof clientSiteStates;
