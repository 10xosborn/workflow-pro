import type { DocumentsView } from '@/features/documents/DocumentsScreen';
import { emptyAddValues, type AddKind, type AddProblems, type AddValues, type WorkerDocument } from '@/features/documents/documents';

// Demo data for slice 1.3's documents on the dev-only state pages: the list, the add flow and the
// verify step. Kofi Mensah's documents are invented; the photos are drawings of a card, not an ID.

const drawing = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
/** A card drawn in DESIGN.md's blues: a portrait box and three lines, with no words or numbers. */
export const sampleCardPhoto = drawing(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="252" viewBox="0 0 400 252"><rect width="400" height="252" rx="16" fill="#D6E3EC"/><rect x="24" y="48" width="96" height="128" rx="8" fill="#B4C1CC"/><rect x="144" y="56" width="200" height="16" rx="8" fill="#B4C1CC"/><rect x="144" y="96" width="160" height="16" rx="8" fill="#B4C1CC"/><rect x="144" y="136" width="120" height="16" rx="8" fill="#B4C1CC"/></svg>',
);
/** A company's mark drawn as a roof over a block, in DESIGN.md's blue, with no letters. */
export const sampleLogo = drawing(
  '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" fill="#FFFFFF"/><path d="M40 112 L120 48 L200 112 Z" fill="#004E89"/><rect x="64" y="120" width="112" height="72" fill="#004E89"/><rect x="104" y="148" width="32" height="44" fill="#FFFFFF"/></svg>',
);
/** A face drawn as two shapes, for the selfie. */
export const sampleSelfiePhoto = drawing(
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><rect width="300" height="400" fill="#EBF1F6"/><circle cx="150" cy="150" r="70" fill="#B4C1CC"/><rect x="60" y="250" width="180" height="150" rx="80" fill="#B4C1CC"/></svg>',
);

const document = (id: string, overrides: Partial<WorkerDocument>): WorkerDocument => ({
  id,
  type: 'ghana_card',
  label: null,
  status: 'pending',
  rejectCode: null,
  rejectNote: null,
  expiresOn: null,
  filesDeleted: false,
  createdAt: '2026-12-01T09:00:00Z',
  ...overrides,
});

const card = (overrides: Partial<WorkerDocument> = {}) => document('doc-card', overrides);
const selfie = (overrides: Partial<WorkerDocument> = {}) => document('doc-selfie', { type: 'selfie', createdAt: '2026-12-01T09:05:00Z', ...overrides });
const nvti = (overrides: Partial<WorkerDocument> = {}) =>
  document('doc-nvti', { type: 'nvti_cert', expiresOn: '2027-06-30', createdAt: '2026-12-01T09:10:00Z', ...overrides });
const cityGuilds = (overrides: Partial<WorkerDocument> = {}) =>
  document('doc-other', { type: 'other_cert', label: 'City & Guilds Electrical', createdAt: '2026-12-01T09:15:00Z', ...overrides });

const ready = (documents: WorkerDocument[], extra: Partial<Extract<DocumentsView, { status: 'ready' }>> = {}): DocumentsView => ({
  status: 'ready',
  documents,
  removingId: null,
  ...extra,
});

type ListState = { screen: 'list'; view: DocumentsView; offline?: boolean };
type AddState = { screen: 'add'; kind: AddKind; values: AddValues; problems?: AddProblems; photoProblem?: 'denied' | 'failed'; sending?: boolean; error?: string; offline?: boolean };
type VerifyState = { screen: 'verify'; documents: WorkerDocument[]; offline?: boolean };
export type DocumentsState = ListState | AddState | VerifyState;

const add = (kind: AddKind, values: Partial<AddValues> = {}, extra: Partial<AddState> = {}): AddState => ({
  screen: 'add',
  kind,
  values: { ...emptyAddValues, ...values },
  ...extra,
});

export const documentsStates = {
  'list-loading': { screen: 'list', view: { status: 'loading' } },
  'list-error': { screen: 'list', view: { status: 'error' } },
  'list-closed': { screen: 'list', view: { status: 'closed' } },
  'list-empty': { screen: 'list', view: ready([]) },
  'list-waiting': { screen: 'list', view: ready([card(), selfie(), nvti()]) },
  'list-taking-back': { screen: 'list', view: ready([card(), selfie()], { removingId: 'doc-selfie' }) },
  'list-verified': { screen: 'list', view: ready([card({ status: 'approved' }), selfie({ status: 'approved' }), nvti({ status: 'approved' }), cityGuilds({ status: 'approved' })]) },
  'list-not-accepted': {
    screen: 'list',
    view: ready([card({ status: 'approved' }), selfie({ status: 'rejected', rejectCode: 'selfie_mismatch' }), cityGuilds({ status: 'rejected', rejectCode: 'other', rejectNote: 'The certificate is for someone else.' })]),
  },
  'list-expired': {
    screen: 'list',
    view: ready([card({ status: 'approved', filesDeleted: true }), selfie({ status: 'approved', filesDeleted: true }), nvti({ status: 'expired', expiresOn: '2026-06-30', filesDeleted: true })]),
  },
  'list-offline': { screen: 'list', view: ready([card({ status: 'approved' }), selfie()]), offline: true },
  'add-id': add('id'),
  'add-id-photos': add('id', { photos: { front: sampleCardPhoto, back: sampleCardPhoto } }),
  'add-passport': add('id', { idType: 'passport', photos: { front: sampleCardPhoto } }),
  'add-id-problems': add('id', { photos: { front: sampleCardPhoto } }, { problems: { photos: true } }),
  'add-selfie': add('selfie'),
  'add-selfie-taken': add('selfie', { photos: { front: sampleSelfiePhoto } }),
  'add-camera-denied': add('selfie', {}, { photoProblem: 'denied' }),
  'add-certificate': add('certificate'),
  'add-certificate-other': add('certificate', { certificateType: 'other_cert', label: 'City & Guilds Electrical', month: '6', year: '2028', photos: { front: sampleCardPhoto } }),
  'add-certificate-problems': add('certificate', { certificateType: 'other_cert', label: 'C', month: '13', year: '28' }, { problems: { label: 'tooShort', expiry: 'invalid', photos: true } }),
  'add-sending': add('selfie', { photos: { front: sampleSelfiePhoto } }, { sending: true }),
  'add-refused': add('id', { photos: { front: sampleCardPhoto, back: sampleCardPhoto } }, { error: 'One of these is already waiting for review.' }),
  'add-offline': add('certificate', {}, { offline: true }),
  'verify-start': { screen: 'verify', documents: [] },
  'verify-started': { screen: 'verify', documents: [card(), selfie()] },
} satisfies Record<string, DocumentsState>;

export type DocumentsStateName = keyof typeof documentsStates;
