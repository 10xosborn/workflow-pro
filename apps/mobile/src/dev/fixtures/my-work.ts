import { engagementContract, type ConfirmWorkView, type CrewInvite, type Engagement, type MyWorkView, type WorkTerms } from '@/features/work/my-work';
import type { WorkerContractView } from '@/features/work/worker-contract';

// Demo data for P2's worker screens on the dev-only state pages: "Confirm your work", the note
// about terms that aren't right, My work, and the contract before its first check-in. The people
// follow PLAN.md's examples (Kofi, Akosua Mensah); the second client and the pay are invented.

const kofi: WorkTerms = {
  projectName: 'House at Kasoa',
  area: { place: 'Kasoa', region: 'Central' },
  clientName: 'Akosua Mensah',
  trade: 'mason',
  pay: { basis: 'weekly', pesewas: 45000 },
  days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
  start: '07:00',
  end: '16:00',
  startDate: '2026-11-23',
};

const kofiInvite: CrewInvite = { id: 'kofi-invite', ...kofi };
const yawInvite: CrewInvite = { id: 'yaw-invite', ...kofi, trade: 'labourer', pay: { basis: 'daily', pesewas: 7000 }, days: ['mon', 'wed', 'fri'] };
const unnamedInvite: CrewInvite = { ...kofiInvite, clientName: null, area: null };

const house: Engagement = { contractId: 'house-contract', projectId: 'house', pilot: true, ...kofi };
const shop: Engagement = {
  contractId: 'shop-contract',
  projectId: 'shop',
  pilot: true,
  projectName: 'Shop at Weija',
  area: { place: 'Weija', region: 'Greater Accra' },
  clientName: 'Ama Boateng',
  trade: 'mason',
  pay: { basis: 'daily', pesewas: 8000 },
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  start: '08:00',
  end: '17:00',
  startDate: '2026-11-16',
};

// Thu 19 Nov, before Kofi starts; Tue 24 Nov, a working morning; the same evening; a Sunday.
const beforeStart = new Date('2026-11-19T09:00:00Z');
const workingMorning = new Date('2026-11-24T09:00:00Z');
const evening = new Date('2026-11-24T17:00:00Z');
const sunday = new Date('2026-11-29T10:00:00Z');

const terms = (invite: CrewInvite, patch: Partial<Extract<ConfirmWorkView, { step: 'terms' }>> = {}): ConfirmWorkView => ({
  step: 'terms',
  invite,
  confirming: false,
  ...patch,
});
const reason = (patch: Partial<Extract<ConfirmWorkView, { step: 'reason' }>> = {}): ConfirmWorkView => ({
  step: 'reason',
  invite: kofiInvite,
  reason: '',
  sending: false,
  ...patch,
});
const contract = (engagement: Engagement, now: Date): WorkerContractView => ({ status: 'ready', contract: engagementContract(engagement, now) });

export type MyWorkState =
  | { screen: 'confirm'; view: ConfirmWorkView; offline?: boolean }
  | { screen: 'list'; view: MyWorkView; offline?: boolean; notice?: boolean }
  | { screen: 'contract'; view: WorkerContractView; notice?: boolean; back?: boolean };

export const myWorkStates = {
  'confirm-weekly': { screen: 'confirm', view: terms(kofiInvite) },
  'confirm-daily': { screen: 'confirm', view: terms(yawInvite) },
  'confirm-no-client-name': { screen: 'confirm', view: terms(unnamedInvite) },
  'confirm-confirming': { screen: 'confirm', view: terms(kofiInvite, { confirming: true }) },
  'confirm-refused': { screen: 'confirm', view: terms(kofiInvite, { error: 'This invite has already been answered, withdrawn or has run out.' }) },
  'confirm-offline': { screen: 'confirm', view: terms(kofiInvite), offline: true },
  'reason-empty': { screen: 'confirm', view: reason() },
  'reason-typed': { screen: 'confirm', view: reason({ reason: 'We agreed GHS 500 a week, not GHS 450.' }) },
  'reason-problem': { screen: 'confirm', view: reason({ problem: 'empty' }) },
  'reason-sending': { screen: 'confirm', view: reason({ reason: 'We agreed GHS 500 a week, not GHS 450.', sending: true }) },
  'reason-failed': { screen: 'confirm', view: reason({ reason: 'We agreed GHS 500 a week, not GHS 450.', error: 'Something went wrong. Try again.' }) },
  'reason-offline': { screen: 'confirm', view: reason({ reason: 'We agreed GHS 500 a week, not GHS 450.' }), offline: true },
  'list-loading': { screen: 'list', view: { status: 'loading' } },
  'list-error': { screen: 'list', view: { status: 'error' } },
  'list-empty': { screen: 'list', view: { status: 'ready', engagements: [], now: beforeStart.toISOString() } },
  'list-empty-sent': { screen: 'list', view: { status: 'ready', engagements: [], now: beforeStart.toISOString() }, notice: true },
  'list-several': { screen: 'list', view: { status: 'ready', engagements: [house, shop], now: beforeStart.toISOString() } },
  'list-offline': { screen: 'list', view: { status: 'ready', engagements: [house, shop], now: beforeStart.toISOString(), offlineSince: '2026-11-19T07:40:00Z' }, offline: true },
  'contract-starts': { screen: 'contract', view: contract(house, beforeStart) },
  'contract-today': { screen: 'contract', view: contract(house, workingMorning), back: true },
  'contract-next-day': { screen: 'contract', view: contract(house, evening) },
  'contract-sunday': { screen: 'contract', view: contract(shop, sunday), back: true },
  'contract-sent': { screen: 'contract', view: contract(house, beforeStart), notice: true },
  'contract-no-client-name': { screen: 'contract', view: contract({ ...house, clientName: null }, beforeStart) },
  'contract-offline': { screen: 'contract', view: { status: 'ready', contract: engagementContract(house, workingMorning), offlineSince: '2026-11-24T07:40:00Z' } },
  'contract-loading': { screen: 'contract', view: { status: 'loading' }, back: true },
  'contract-error': { screen: 'contract', view: { status: 'error' }, back: true },
} satisfies Record<string, MyWorkState>;

export type MyWorkStateName = keyof typeof myWorkStates;
