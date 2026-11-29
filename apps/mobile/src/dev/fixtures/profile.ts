import type { AboutStepView } from '@/features/profile/AboutStepScreen';
import type { AvailabilityStepView } from '@/features/profile/AvailabilityStepScreen';
import type { ProfileView } from '@/features/profile/ProfileScreen';
import type { ReviewStepView } from '@/features/profile/ReviewStepScreen';
import type { TradeStepView } from '@/features/profile/TradeStepScreen';
import type { PlaceRef, SkillRef, TradeRef, WorkerCard, WorkerProfile } from '@/features/profile/worker-profile';

// Demo data for slice 1.2's worker profile on the dev-only state pages: the four steps and the
// Profile tab. Kofi Mensah follows PLAN.md's examples; his days, pay and history are invented.

export const profileTrades: TradeRef[] = [
  { id: 'trade-mason', slug: 'mason', nameKey: 'trade.mason', glyphKey: 'mason' },
  { id: 'trade-foreman', slug: 'foreman', nameKey: 'trade.foreman', glyphKey: 'foreman' },
  { id: 'trade-labourer', slug: 'labourer', nameKey: 'trade.labourer', glyphKey: 'labourer' },
  { id: 'trade-steel-bender', slug: 'steel_bender', nameKey: 'trade.steelBender', glyphKey: 'steelBender' },
  { id: 'trade-carpenter', slug: 'carpenter', nameKey: 'trade.carpenter', glyphKey: 'carpenter' },
  { id: 'trade-plumber', slug: 'plumber', nameKey: 'trade.plumber', glyphKey: 'plumber' },
  { id: 'trade-electrician', slug: 'electrician', nameKey: 'trade.electrician', glyphKey: 'electrician' },
  { id: 'trade-painter', slug: 'painter', nameKey: 'trade.painter', glyphKey: 'painter' },
  { id: 'trade-tiler', slug: 'tiler', nameKey: 'trade.tiler', glyphKey: 'tiler' },
  { id: 'trade-welder', slug: 'welder', nameKey: 'trade.welder', glyphKey: 'welder' },
  { id: 'trade-surveyor', slug: 'surveyor', nameKey: 'trade.surveyor', glyphKey: 'surveyor' },
];

const listed = (tradeId: string, glyph: string, keys: string[]): SkillRef[] =>
  keys.map((key) => ({ id: `skill-${glyph}-${key}`, tradeId, nameKey: `skill.${glyph}.${key}`, customName: null, waiting: false }));

export const profileSkills: SkillRef[] = [
  ...listed('trade-mason', 'mason', ['blockLaying', 'blockMoulding', 'plastering', 'concreting', 'foundations', 'screeding', 'paving', 'stoneWork']),
  ...listed('trade-tiler', 'tiler', ['floors', 'walls', 'stairs', 'terrazzo', 'pavingBlocks', 'cuttingGrouting']),
  ...listed('trade-carpenter', 'carpenter', ['formwork', 'roofFraming', 'roofSheets', 'doorsWindows', 'ceilings', 'fittedFurniture']),
  { id: 'skill-kofi-kerb', tradeId: 'trade-mason', nameKey: null, customName: 'Kerb laying', waiting: true },
];

const kasoa: PlaceRef = { id: 'place-kasoa', name: 'Kasoa', region: 'Central', district: 'Awutu Senya East' };

export const kofiCard: WorkerCard = {
  fullName: 'Kofi Mensah',
  portraitPath: null,
  areaLabel: 'Kasoa, Central',
  trades: [
    { tradeId: 'trade-mason', nameKey: 'trade.mason', primary: true },
    { tradeId: 'trade-tiler', nameKey: 'trade.tiler', primary: false },
  ],
  skills: [
    { skillId: 'skill-mason-blockLaying', nameKey: 'skill.mason.blockLaying', customName: null },
    { skillId: 'skill-mason-plastering', nameKey: 'skill.mason.plastering', customName: null },
    { skillId: 'skill-tiler-floors', nameKey: 'skill.tiler.floors', customName: null },
  ],
  yearsExperience: 8,
  languages: ['twi', 'english', 'ga'],
  completedContracts: 0,
  published: true,
};

/** Kofi's profile, every field filled and published. */
export const kofiProfile: WorkerProfile = {
  name: 'Kofi Mensah',
  phone: '+233241234567',
  email: null,
  area: kasoa,
  portraitPath: null,
  languages: ['twi', 'english', 'ga'],
  started: true,
  yearsExperience: 8,
  jobTypes: ['contract', 'day_labour'],
  workingDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
  dailyPesewas: 15000,
  monthlyPesewas: null,
  travelRadiusKm: 20,
  availableFrom: '2026-12-01',
  availability: { kind: 'available_now' },
  notes: 'Has own trowels and level.',
  publishedAt: '2026-11-29T10:00:00Z',
  completenessPct: 92,
  missing: ['portrait'],
  primaryTradeId: 'trade-mason',
  otherTradeIds: ['trade-tiler'],
  skillIds: ['skill-mason-blockLaying', 'skill-mason-plastering', 'skill-tiler-floors', 'skill-kofi-kerb'],
  history: [
    { id: 'job-1', role: 'Mason', company: 'Kasoa market stalls', years: 3, town: 'Kasoa' },
    { id: 'job-2', role: 'Block layer', company: 'Asante Builders', years: 2, town: null },
  ],
  card: kofiCard,
};

/** Kofi after the first step: his name and area, nothing else yet. */
const kofiStarted: WorkerProfile = {
  ...kofiProfile,
  languages: [],
  yearsExperience: null,
  jobTypes: [],
  workingDays: [],
  dailyPesewas: null,
  travelRadiusKm: null,
  availableFrom: null,
  notes: null,
  publishedAt: null,
  completenessPct: 15,
  missing: ['portrait', 'primary_trade', 'skills', 'years', 'languages', 'working_days', 'job_types', 'daily_rate', 'travel_radius', 'available_from', 'work_history'],
  primaryTradeId: null,
  otherTradeIds: [],
  skillIds: [],
  history: [],
  card: { ...kofiCard, trades: [], skills: [], yearsExperience: null, languages: [], published: false },
};

const about = (patch: Partial<AboutStepView> = {}): AboutStepView => ({
  mode: 'build',
  values: { name: 'Kofi Mensah', email: '', place: null },
  problems: {},
  phone: '+233241234567',
  placeQuery: '',
  placeResults: { status: 'idle' },
  portraitPicked: false,
  saving: false,
  ...patch,
});

const trade = (patch: Partial<TradeStepView> = {}): TradeStepView => ({
  mode: 'build',
  values: { primary: null, others: [], skills: [], years: '', languages: [] },
  problems: {},
  trades: profileTrades,
  skills: profileSkills,
  custom: null,
  history: [],
  historyDraft: null,
  removingHistoryId: null,
  saving: false,
  ...patch,
});

const availability = (patch: Partial<AvailabilityStepView> = {}): AvailabilityStepView => ({
  mode: 'build',
  values: { days: [], jobTypes: [], daily: '', monthly: '', radius: '', availableFrom: null, notes: '' },
  problems: {},
  startRange: { first: '2026-11-30', last: '2027-11-30' },
  saving: false,
  ...patch,
});

const review = (patch: Partial<ReviewStepView> = {}): ReviewStepView => ({
  card: kofiCard,
  meter: { filled: 12, total: 13, missing: ['portrait'] },
  needs: [],
  published: false,
  publishing: false,
  ...patch,
});

const tab = (profile: WorkerProfile, patch: Partial<Extract<ProfileView, { status: 'ready' }>> = {}): ProfileView => ({
  status: 'ready',
  profile,
  trades: profileTrades,
  skills: profileSkills,
  availability: profile.availability,
  busyDraft: null,
  busyRange: { first: '2026-12-01', last: '2027-11-30' },
  settingAvailability: false,
  publishing: false,
  unpublishing: false,
  ...patch,
});

export type ProfileState =
  | { screen: 'about'; view: AboutStepView; offline?: boolean }
  | { screen: 'trade'; view: TradeStepView; offline?: boolean }
  | { screen: 'availability'; view: AvailabilityStepView; offline?: boolean }
  | { screen: 'review'; view: ReviewStepView; offline?: boolean }
  | { screen: 'tab'; view: ProfileView; offline?: boolean };

export const profileStates = {
  'about-start': { screen: 'about', view: about() },
  'about-searching': { screen: 'about', view: about({ placeQuery: 'Kas', placeResults: { status: 'done', places: [kasoa, { id: 'place-kasoa-2', name: 'Kasoa', region: 'Volta', district: null }] } }) },
  'about-filled': { screen: 'about', view: about({ values: { name: 'Kofi Mensah', email: 'kofi@example.com', place: kasoa } }) },
  'about-problems': {
    screen: 'about',
    view: about({ values: { name: '', email: 'kofi@', place: null }, problems: { name: 'required', email: 'invalid', place: 'required' } }),
  },
  'about-email-code': {
    screen: 'about',
    view: about({ values: { name: 'Kofi Mensah', email: 'kofi@example.com', place: kasoa }, emailCode: { email: 'kofi@example.com', code: '123', confirming: false } }),
  },
  'about-camera-denied': { screen: 'about', view: about({ values: { name: 'Kofi Mensah', email: '', place: kasoa }, portraitProblem: 'denied' }) },
  'about-offline': { screen: 'about', view: about({ values: { name: 'Kofi Mensah', email: '', place: kasoa } }), offline: true },
  'trade-start': { screen: 'trade', view: trade() },
  'trade-chosen': {
    screen: 'trade',
    view: trade({
      values: { primary: 'trade-mason', others: ['trade-tiler'], skills: ['skill-mason-blockLaying', 'skill-kofi-kerb'], years: '8', languages: ['twi', 'english'] },
      history: kofiProfile.history,
    }),
  },
  'trade-full-others': {
    screen: 'trade',
    view: trade({ values: { primary: 'trade-mason', others: ['trade-tiler', 'trade-carpenter'], skills: [], years: '', languages: [] } }),
  },
  'trade-adding': {
    screen: 'trade',
    view: trade({
      values: { primary: 'trade-mason', others: [], skills: ['skill-mason-blockLaying'], years: '8', languages: ['twi'] },
      custom: { tradeId: 'trade-mason', name: 'x', adding: false, error: 'Give the skill a short name, from 2 to 60 characters.' },
      historyDraft: { role: 'Mason', company: '', years: '70', town: '', problems: { company: 'required', years: 'invalid' }, adding: false },
    }),
  },
  'trade-problems': { screen: 'trade', view: trade({ problems: { primary: 'required', years: 'invalid' }, values: { primary: null, others: [], skills: [], years: '70', languages: [] } }) },
  'availability-start': { screen: 'availability', view: availability() },
  'availability-filled': {
    screen: 'availability',
    view: availability({
      values: { days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], jobTypes: ['contract', 'day_labour'], daily: '150', monthly: '', radius: '20', availableFrom: '2026-12-01', notes: 'Has own trowels and level.' },
    }),
  },
  'availability-problems': {
    screen: 'availability',
    view: availability({ values: { days: [], jobTypes: [], daily: 'abc', monthly: '', radius: '500', availableFrom: null, notes: '' }, problems: { days: 'required', daily: 'invalid', radius: 'invalid' } }),
  },
  'review-needs': {
    screen: 'review',
    view: review({ card: kofiStarted.card, meter: { filled: 2, total: 13, missing: kofiStarted.missing }, needs: ['primary_trade', 'working_days', 'travel_radius', 'daily_rate'] }),
  },
  'review-ready': { screen: 'review', view: review() },
  'review-refused': { screen: 'review', view: review({ needs: ['daily_rate'], error: 'Some details are still missing. Add them, then publish.' }) },
  'review-published': { screen: 'review', view: review({ published: true }) },
  'tab-loading': { screen: 'tab', view: { status: 'loading' } },
  'tab-error': { screen: 'tab', view: { status: 'error' } },
  'tab-empty': { screen: 'tab', view: { status: 'empty' } },
  'tab-started': { screen: 'tab', view: tab(kofiStarted) },
  'tab-ready-to-publish': { screen: 'tab', view: tab({ ...kofiProfile, publishedAt: null, card: { ...kofiCard, published: false } }) },
  'tab-published': { screen: 'tab', view: tab(kofiProfile) },
  'tab-held': {
    screen: 'tab',
    view: tab({ ...kofiProfile, travelRadiusKm: null, missing: ['portrait', 'travel_radius'], completenessPct: 84, card: { ...kofiCard, published: false } }),
  },
  'tab-busy': { screen: 'tab', view: tab({ ...kofiProfile, availability: { kind: 'busy_until', until: '2026-12-08' } }) },
  'tab-choosing-day': { screen: 'tab', view: tab(kofiProfile, { busyDraft: { day: '2026-12-08' } }) },
  'tab-offline': { screen: 'tab', view: tab(kofiProfile), offline: true },
} as const satisfies Record<string, ProfileState>;

export type ProfileStateName = keyof typeof profileStates;
