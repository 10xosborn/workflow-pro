import type { AccountEmployerView } from '@/features/account/AccountScreen';
import type { OrgProfileValues } from '@/features/employer/employer-profile';
import type { EmployerSetupView } from '@/features/employer/EmployerSetupScreen';
import type { OrgProfileView } from '@/features/employer/OrgProfileScreen';

// Combined slice 1's employer screens, one state each, for /__states/employer (dev builds only).
const kasoa = { id: 'kasoa', name: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' };

const setup = (patch: Partial<EmployerSetupView> = {}): EmployerSetupView => ({ type: null, name: '', saving: false, ...patch });

const companyValues: OrgProfileValues = {
  name: 'Mensah Builders Ltd',
  industry: 'Building',
  size: 'eleven_to_fifty',
  addressText: '12 Ring Road, Kasoa',
  place: kasoa,
  website: 'https://mensahbuilders.com',
  description: 'Houses and shops around Kasoa, from the foundations to the roof.',
  projectTypes: ['houses', 'commercial'],
  registrationNumber: 'CS123456789',
  tin: 'C0012345678',
};
const blankValues: OrgProfileValues = { ...companyValues, industry: '', size: null, addressText: '', place: null, website: '', description: '', projectTypes: [], registrationNumber: '', tin: '' };

const profile = (patch: Partial<OrgProfileView> = {}): OrgProfileView => ({
  mode: 'edit',
  type: 'company',
  values: companyValues,
  problems: {},
  locked: null,
  placeQuery: '',
  placeResults: { status: 'idle' },
  saving: false,
  ...patch,
});

const card = { orgId: 'org-1', type: 'company' as const, name: 'Mensah Builders Ltd', verified: false, areaLabel: 'Kasoa, Central' };

export type EmployerState =
  | { screen: 'setup'; view: EmployerSetupView; offline?: boolean }
  | { screen: 'profile'; view: OrgProfileView; offline?: boolean }
  | { screen: 'loading' }
  | { screen: 'error' }
  | { screen: 'account'; employer: AccountEmployerView };

export const employerStates = {
  'setup-new': { screen: 'setup', view: setup() },
  'setup-company': { screen: 'setup', view: setup({ type: 'company', name: 'Mensah Builders Ltd' }) },
  'setup-name-problem': { screen: 'setup', view: setup({ type: 'company', nameProblem: 'empty' }) },
  'setup-individual': { screen: 'setup', view: setup({ type: 'individual' }) },
  'setup-saving': { screen: 'setup', view: setup({ type: 'company', name: 'Mensah Builders Ltd', saving: true }) },
  'setup-offline': { screen: 'setup', view: setup({ type: 'individual' }), offline: true },
  'profile-company-new': { screen: 'profile', view: profile({ mode: 'setup', values: blankValues }) },
  'profile-company': { screen: 'profile', view: profile() },
  'profile-company-problems': {
    screen: 'profile',
    view: profile({
      values: { ...companyValues, industry: 'B', website: 'not a site', tin: 'C123' },
      problems: { industry: 'short', website: 'invalid', tin: 'invalid' },
    }),
  },
  'profile-company-locked': { screen: 'profile', view: profile({ locked: 'pending' }) },
  'profile-company-verified': { screen: 'profile', view: profile({ locked: 'approved' }) },
  'profile-area-results': { screen: 'profile', view: profile({ values: { ...companyValues, place: null }, placeQuery: 'Kaso', placeResults: { status: 'done', places: [kasoa] } }) },
  'profile-individual': { screen: 'profile', view: profile({ mode: 'setup', type: 'individual', values: { ...blankValues, name: '', place: kasoa } }) },
  'profile-error': { screen: 'profile', view: profile({ error: "This company's account isn't available to you." }) },
  'profile-offline': { screen: 'profile', view: profile(), offline: true },
  'profile-loading': { screen: 'loading' },
  'profile-load-failed': { screen: 'error' },
  'account-none': { screen: 'account', employer: { status: 'none' } },
  'account-unverified': { screen: 'account', employer: { status: 'ready', card, type: 'company', role: 'owner', verification: 'unverified' } },
  'account-pending': { screen: 'account', employer: { status: 'ready', card, type: 'company', role: 'owner', verification: 'pending' } },
  'account-rejected': { screen: 'account', employer: { status: 'ready', card, type: 'company', role: 'admin', verification: 'rejected' } },
  'account-verified': { screen: 'account', employer: { status: 'ready', card: { ...card, verified: true }, type: 'company', role: 'owner', verification: 'approved' } },
  'account-hiring-manager': { screen: 'account', employer: { status: 'ready', card: { ...card, verified: true }, type: 'company', role: 'hiring_manager', verification: 'approved' } },
  'account-individual': {
    screen: 'account',
    employer: { status: 'ready', card: { orgId: 'org-2', type: 'individual', name: 'Mansa Boakye', verified: false, areaLabel: 'Tema, Greater Accra' }, type: 'individual', role: 'owner', verification: 'unverified' },
  },
  'account-loading': { screen: 'account', employer: { status: 'loading' } },
  'account-error': { screen: 'account', employer: { status: 'error' } },
} satisfies Record<string, EmployerState>;

export type EmployerStateName = keyof typeof employerStates;
