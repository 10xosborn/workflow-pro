import type { AccountEmployerView } from '@/features/account/AccountScreen';
import { rowsFor } from '@/features/account/notice-settings';
import type { NoticeSettingsView } from '@/features/account/NoticeSettingsScreen';
import type { CompanyDocumentType } from '@/features/documents/documents';
import type { DocumentsView } from '@/features/documents/DocumentsScreen';
import { emptyCompanyAddValues, type CompanyAddProblems, type CompanyAddValues, type CompanyDocument, type RequiredSlot } from '@/features/employer/company-documents';
import type { CompanyDocumentsView } from '@/features/employer/CompanyDocumentsScreen';
import type { OrgProfileValues } from '@/features/employer/employer-profile';
import type { EmployerSetupView } from '@/features/employer/EmployerSetupScreen';
import type { InvitesView, MyInvite } from '@/features/employer/InvitesScreen';
import type { OrgProfileView } from '@/features/employer/OrgProfileScreen';
import { emptyInvite, type TeamInvite, type TeamMember } from '@/features/employer/team';
import type { TeamView } from '@/features/employer/TeamScreen';

import { sampleCardPhoto, sampleLogo } from './documents';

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
  logo: { busy: false },
  ...patch,
});

const card = { orgId: 'org-1', type: 'company' as const, name: 'Mensah Builders Ltd', verified: false, areaLabel: 'Kasoa, Central' };

const members: TeamMember[] = [
  { profileId: 'adwoa', name: 'Adwoa Mensah', role: 'owner' },
  { profileId: 'kojo', name: 'Kojo Asante', role: 'admin' },
  { profileId: 'ama', name: 'Ama Owusu', role: 'hiring_manager' },
  { profileId: 'yaw', name: 'Yaw Boateng', role: 'site_supervisor' },
];
// The screen is drawn at 3 Dec 2026, 12:00: the first invite went yesterday, the second an hour ago or less.
const now = new Date('2026-12-03T12:00:00Z');
const invites: TeamInvite[] = [
  { id: 'inv-1', phone: '+233201234567', email: null, role: 'hiring_manager', sentAt: '2026-12-02T09:00:00Z', expiresAt: '2026-12-09T09:00:00Z' },
  { id: 'inv-2', phone: null, email: 'esi.quaye@example.com', role: 'site_supervisor', sentAt: '2026-12-03T11:30:00Z', expiresAt: '2026-12-10T11:30:00Z' },
];
const myInvites: MyInvite[] = [
  { id: 'inv-1', orgId: 'org-1', orgType: 'company', orgName: 'Mensah Builders Ltd', verified: true, role: 'hiring_manager', invitedBy: 'Adwoa Mensah', expiresAt: '2026-12-10T09:00:00Z' },
  { id: 'inv-3', orgId: 'org-2', orgType: 'individual', orgName: 'Mansa Boakye', verified: false, role: 'site_supervisor', invitedBy: 'Mansa Boakye', expiresAt: '2026-12-09T09:00:00Z' },
];
const invitesReady = (patch: Partial<Extract<InvitesView, { status: 'ready' }>> = {}): InvitesView => ({ status: 'ready', invites: myInvites.slice(0, 1), busy: null, ...patch });

const team = (patch: Partial<Extract<TeamView, { status: 'ready' }>> = {}): TeamView => ({
  status: 'ready',
  orgType: 'company',
  myRole: 'owner',
  meId: 'adwoa',
  members,
  invites,
  invite: emptyInvite,
  inviteProblems: {},
  sending: false,
  busy: null,
  changing: null,
  removing: null,
  now,
  ...patch,
});

// A company's documents: none yet; and some in, one not accepted, a director's ID someone else added.
const companyDocument = (id: string, type: CompanyDocumentType, status: CompanyDocument['status'], patch: Partial<CompanyDocument> = {}): CompanyDocument => ({
  id,
  type,
  label: null,
  status,
  rejectCode: null,
  rejectNote: null,
  expiresOn: null,
  filesDeleted: false,
  createdAt: '2026-12-02T09:00:00Z',
  ...patch,
});
const noSlots: RequiredSlot[] = [
  { type: 'business_registration', status: null, documentId: null },
  { type: 'tin_certificate', status: null, documentId: null },
  { type: 'director_id', status: null, documentId: null },
];
const someDocuments: CompanyDocument[] = [
  companyDocument('reg-1', 'business_registration', 'approved'),
  companyDocument('tin-1', 'tin_certificate', 'rejected', { rejectCode: 'blurred' }),
  companyDocument('lic-1', 'licence', 'pending'),
  companyDocument('ins-1', 'insurance', 'approved', { expiresOn: '2027-06-30', createdAt: '2026-11-20T09:00:00Z' }),
];
const someSlots: RequiredSlot[] = [
  { type: 'business_registration', status: 'approved', documentId: 'reg-1' },
  { type: 'tin_certificate', status: 'rejected', documentId: 'tin-1' },
  { type: 'director_id', status: 'pending', documentId: null },
];
const companyDocuments = (patch: Partial<Extract<CompanyDocumentsView, { status: 'ready' }>> = {}): CompanyDocumentsView => ({
  status: 'ready',
  verification: 'rejected',
  documents: someDocuments,
  slots: someSlots,
  removingId: null,
  ...patch,
});
const verifiedDocuments = [
  companyDocument('reg-1', 'business_registration', 'approved'),
  companyDocument('tin-2', 'tin_certificate', 'approved'),
  companyDocument('dir-1', 'director_id', 'approved'),
];
const companyAdd = (type: CompanyDocumentType, patch: Partial<Extract<EmployerState, { screen: 'company-add' }>> = {}): EmployerState => ({
  screen: 'company-add',
  type,
  values: emptyCompanyAddValues,
  problems: {},
  ...patch,
});

export type EmployerState =
  | { screen: 'setup'; view: EmployerSetupView; offline?: boolean }
  | { screen: 'profile'; view: OrgProfileView; offline?: boolean }
  | { screen: 'loading' }
  | { screen: 'error' }
  | { screen: 'account'; employer: AccountEmployerView }
  | { screen: 'team'; view: TeamView; offline?: boolean }
  | { screen: 'invites'; view: InvitesView; offline?: boolean }
  | { screen: 'notices'; view: NoticeSettingsView; offline?: boolean }
  | { screen: 'company-documents'; view: CompanyDocumentsView; offline?: boolean }
  | { screen: 'individual-documents'; view: DocumentsView; offline?: boolean }
  | {
      screen: 'company-add';
      type: CompanyDocumentType;
      values: CompanyAddValues;
      problems: CompanyAddProblems;
      sending?: boolean;
      error?: string;
      offline?: boolean;
    }
  | { screen: 'account'; employer: AccountEmployerView; invitesWaiting: number };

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
  'profile-company-logo': { screen: 'profile', view: profile({ logo: { uri: sampleLogo, busy: false } }) },
  'profile-company-logo-sending': { screen: 'profile', view: profile({ logo: { busy: true } }) },
  'profile-company-logo-failed': { screen: 'profile', view: profile({ logo: { busy: false, error: "That picture couldn't be read. Try another." } }) },
  'profile-area-results': { screen: 'profile', view: profile({ values: { ...companyValues, place: null }, placeQuery: 'Kaso', placeResults: { status: 'done', places: [kasoa] } }) },
  'profile-individual': { screen: 'profile', view: profile({ mode: 'setup', type: 'individual', values: { ...blankValues, name: '', place: kasoa }, logo: undefined }) },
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
  'team-owner': { screen: 'team', view: team() },
  'team-owner-changing': { screen: 'team', view: team({ changing: 'yaw' }) },
  'team-owner-removing': { screen: 'team', view: team({ removing: 'kojo' }) },
  'team-invite-email': { screen: 'team', view: team({ invite: { ...emptyInvite, kind: 'email', email: 'esi@', role: 'admin' }, inviteProblems: { email: 'invalid' } }) },
  'team-invite-problems': { screen: 'team', view: team({ invite: { ...emptyInvite, phone: '+44 7700 900123' }, inviteProblems: { phone: 'notGhana', role: 'none' } }) },
  'team-invite-sending': { screen: 'team', view: team({ invite: { ...emptyInvite, phone: '055 012 3456', role: 'hiring_manager' }, sending: true }) },
  'team-error-line': { screen: 'team', view: team({ error: 'That number or address already has an invite waiting.' }) },
  'team-admin': { screen: 'team', view: team({ myRole: 'admin', meId: 'kojo' }) },
  'team-hiring-manager': { screen: 'team', view: team({ myRole: 'hiring_manager', meId: 'ama' }) },
  'team-individual': {
    screen: 'team',
    view: team({ orgType: 'individual', members: [{ profileId: 'mansa', name: 'Mansa Boakye', role: 'owner' }], meId: 'mansa', invites: [] }),
  },
  'team-loading': { screen: 'team', view: { status: 'loading' } },
  'team-load-failed': { screen: 'team', view: { status: 'error' } },
  'team-offline': { screen: 'team', view: team(), offline: true },
  'invites-one': { screen: 'invites', view: invitesReady() },
  'invites-two': { screen: 'invites', view: invitesReady({ invites: myInvites }) },
  'invites-joining': { screen: 'invites', view: invitesReady({ busy: 'inv-1' }) },
  'invites-ended': { screen: 'invites', view: invitesReady({ error: 'This invite has already been answered, withdrawn or has run out.' }) },
  'invites-none': { screen: 'invites', view: invitesReady({ invites: [] }) },
  'invites-loading': { screen: 'invites', view: { status: 'loading' } },
  'invites-load-failed': { screen: 'invites', view: { status: 'error' } },
  'invites-offline': { screen: 'invites', view: invitesReady(), offline: true },
  'account-invite-waiting': { screen: 'account', employer: { status: 'none' }, invitesWaiting: 1 },
  'notices-employer': { screen: 'notices', view: { status: 'ready', rows: rowsFor({ worker: false, employer: true }), prefs: [] } },
  'notices-worker': { screen: 'notices', view: { status: 'ready', rows: rowsFor({ worker: true, employer: false }), prefs: [] } },
  'notices-both-some-off': {
    screen: 'notices',
    view: {
      status: 'ready',
      rows: rowsFor({ worker: true, employer: true }),
      prefs: [
        { type: 'org_invite.received', channel: 'email', enabled: false },
        { type: 'photo_spot.live', channel: 'push', enabled: false },
        { type: 'consent.withdrawn', channel: 'push', enabled: false },
      ],
    },
  },
  'notices-save-failed': {
    screen: 'notices',
    view: { status: 'ready', rows: rowsFor({ worker: false, employer: true }), prefs: [], error: "Your notice settings couldn't be saved. Contact Kraphtsmen if this keeps happening." },
  },
  'notices-loading': { screen: 'notices', view: { status: 'loading' } },
  'notices-load-failed': { screen: 'notices', view: { status: 'error' } },
  'notices-offline': { screen: 'notices', view: { status: 'ready', rows: rowsFor({ worker: false, employer: true }), prefs: [] }, offline: true },
  'account-error': { screen: 'account', employer: { status: 'error' } },
  'documents-company-new': { screen: 'company-documents', view: companyDocuments({ verification: 'unverified', documents: [], slots: noSlots }) },
  'documents-company-some': { screen: 'company-documents', view: companyDocuments() },
  'documents-company-taking-back': { screen: 'company-documents', view: companyDocuments({ removingId: 'lic-1' }) },
  'documents-company-error-line': { screen: 'company-documents', view: companyDocuments({ error: 'One of these is already waiting for review.' }) },
  'documents-company-verified': {
    screen: 'company-documents',
    view: companyDocuments({
      verification: 'approved',
      documents: verifiedDocuments,
      slots: verifiedDocuments.map((document) => ({ type: document.type as RequiredSlot['type'], status: 'approved', documentId: document.id })),
    }),
  },
  'documents-company-closed-again': { screen: 'company-documents', view: companyDocuments({ closed: true }) },
  'documents-company-closed': { screen: 'company-documents', view: { status: 'closed' } },
  'documents-company-loading': { screen: 'company-documents', view: { status: 'loading' } },
  'documents-company-load-failed': { screen: 'company-documents', view: { status: 'error' } },
  'documents-company-offline': { screen: 'company-documents', view: companyDocuments(), offline: true },
  'documents-individual': { screen: 'individual-documents', view: { status: 'ready', documents: [], removingId: null } },
  'documents-add-registration': companyAdd('business_registration'),
  'documents-add-tin': companyAdd('tin_certificate'),
  'documents-add-director': companyAdd('director_id'),
  'documents-add-director-problem': companyAdd('director_id', { values: { ...emptyCompanyAddValues, photos: { front: sampleCardPhoto } }, problems: { photos: true } }),
  'documents-add-insurance': companyAdd('insurance'),
  'documents-add-insurance-passed': companyAdd('insurance', {
    values: { ...emptyCompanyAddValues, month: '11', year: '2026', photos: { front: sampleCardPhoto } },
    problems: { expiry: 'passed' },
  }),
  'documents-add-licence': companyAdd('licence'),
  'documents-add-sending': companyAdd('tin_certificate', { values: { ...emptyCompanyAddValues, photos: { front: sampleCardPhoto } }, sending: true }),
  'documents-add-offline': companyAdd('tin_certificate', { offline: true }),
} satisfies Record<string, EmployerState>;

export type EmployerStateName = keyof typeof employerStates;
