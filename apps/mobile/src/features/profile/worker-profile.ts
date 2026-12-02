import {
  busyUntilMaxDays,
  checkCustomSkill,
  checkNotes,
  ghanaDate,
  hasControl,
  meterFields,
  otherTradesMax,
  parseCedis,
  parseRadius,
  parseYears,
  yourNameMax,
  type CustomSkillProblem,
  type JobType,
  type MeterField,
  type Weekday,
  type WorkerLanguage,
} from '@workflow-pro/shared';

// The worker's profile in the app (slice 1.2, steps 4 and 5; PLAN.md sections 4.1 and 9.5): what
// the database holds, as the screens use it, and the rules each step checks before it saves.

export type PlaceRef = { id: string; name: string; region: string; district: string | null };
export type TradeRef = { id: string; slug: string; nameKey: string; glyphKey: string };
/** A skill on a trade's list, or a worker's own: shown by its i18n key, or by the name they gave it. */
export type SkillRef = { id: string; tradeId: string; nameKey: string | null; customName: string | null; waiting: boolean };
export type HistoryEntry = { id: string; role: string; company: string; years: number; town: string | null };
export type Availability = { kind: 'available_now' } | { kind: 'busy_until'; until: string };

/** What a verified organisation reads: no phone, no point, no documents, no expected rate. */
export type WorkerCard = {
  fullName: string | null;
  portraitPath: string | null;
  areaLabel: string | null;
  trades: { tradeId: string; nameKey: string; primary: boolean }[];
  skills: { skillId: string; nameKey: string | null; customName: string | null }[];
  yearsExperience: number | null;
  languages: WorkerLanguage[];
  completedContracts: number;
  published: boolean;
};

export type WorkerProfile = {
  name: string | null;
  /** The verified number, from sign-in. */
  phone: string | null;
  /** The confirmed email, if any. */
  email: string | null;
  area: PlaceRef | null;
  portraitPath: string | null;
  languages: WorkerLanguage[];
  /** False until the worker saves the first step: there's no profile row yet. */
  started: boolean;
  yearsExperience: number | null;
  jobTypes: JobType[];
  workingDays: Weekday[];
  dailyPesewas: number | null;
  monthlyPesewas: number | null;
  travelRadiusKm: number | null;
  availableFrom: string | null;
  availability: Availability;
  notes: string | null;
  /** The worker's choice to publish; the card shows only while it also holds what matching needs. */
  publishedAt: string | null;
  completenessPct: number;
  missing: MeterField[];
  primaryTradeId: string | null;
  otherTradeIds: string[];
  skillIds: string[];
  history: HistoryEntry[];
  card: WorkerCard | null;
};

/** Every step building the profile can take: "Verify who you are" only while ID uploads are open (slice 1.3). */
export const buildSteps = ['about', 'trade', 'verify', 'availability', 'review'] as const;
export type BuildStep = (typeof buildSteps)[number];
export const isBuildStep = (value: unknown): value is BuildStep => typeof value === 'string' && (buildSteps as readonly string[]).includes(value);
/** The steps a worker goes through: four, or five while ID uploads are open. */
export const stepsFor = (verifyOpen: boolean): readonly BuildStep[] => (verifyOpen ? buildSteps : buildSteps.filter((step) => step !== 'verify'));
export const stepNumber = (step: BuildStep, steps: readonly BuildStep[] = stepsFor(false)) => steps.indexOf(step) + 1;
export const nextStep = (step: BuildStep, steps: readonly BuildStep[] = stepsFor(false)): BuildStep | null => steps[steps.indexOf(step) + 1] ?? null;

/**
 * Where coming back opens (step 4): the first step not yet saved. Each step counts as saved once it
 * holds what it can't be saved without: the name and area, the primary trade, then the working
 * days, travel radius and daily rate.
 */
export function resumeStep(profile: WorkerProfile): BuildStep {
  if (!profile.started || profile.name === null || profile.area === null) return 'about';
  if (profile.primaryTradeId === null) return 'trade';
  if (profile.workingDays.length === 0 || profile.travelRadiusKm === null || profile.dailyPesewas === null) return 'availability';
  return 'review';
}

/** The step that holds a field, for "Add your main trade" and the like. */
export function stepFor(field: MeterField): Exclude<BuildStep, 'review' | 'verify'> {
  if (field === 'name' || field === 'area' || field === 'portrait') return 'about';
  if (field === 'primary_trade' || field === 'skills' || field === 'years' || field === 'languages' || field === 'work_history') return 'trade';
  return 'availability';
}

/** The meter (section 9.5): fields filled out of the thirteen, and what's missing, in order. */
export function meterOf(profile: Pick<WorkerProfile, 'missing'>): { filled: number; total: number; missing: MeterField[] } {
  const missing = meterFields.filter((field) => profile.missing.includes(field));
  return { filled: meterFields.length - missing.length, total: meterFields.length, missing };
}

// 1. About you.

export type AboutValues = { name: string; email: string; place: PlaceRef | null };
export type AboutProblems = {
  name?: 'required' | 'tooLong' | 'invalid';
  /** `removal`: the field was emptied, but a confirmed email isn't removed from here. */
  email?: 'invalid' | 'removal';
  place?: 'required';
};

export function aboutValues(profile: WorkerProfile): AboutValues {
  return { name: profile.name ?? '', email: profile.email ?? '', place: profile.area };
}

// An address with one @, something before it and a dot after it: Auth checks the rest by sending
// the code.
const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function checkAbout(values: AboutValues, savedEmail: string | null = null): AboutProblems {
  const problems: AboutProblems = {};
  const name = values.name.trim();
  if (name === '') problems.name = 'required';
  else if ([...name].length > yourNameMax) problems.name = 'tooLong';
  else if (hasControl(name)) problems.name = 'invalid';
  const email = values.email.trim();
  if (email !== '' && !emailShape.test(email)) problems.email = 'invalid';
  if (email === '' && savedEmail !== null) problems.email = 'removal';
  if (values.place === null) problems.place = 'required';
  return problems;
}

// 2. Trade and skills.

export type TradeValues = {
  primary: string | null;
  others: string[];
  skills: string[];
  years: string;
  languages: WorkerLanguage[];
};
export type TradeProblems = Partial<Record<'primary' | 'others' | 'years', 'required' | 'tooMany' | 'invalid'>>;

export function tradeValues(profile: WorkerProfile): TradeValues {
  return {
    primary: profile.primaryTradeId,
    others: profile.otherTradeIds,
    skills: profile.skillIds,
    years: profile.yearsExperience === null ? '' : String(profile.yearsExperience),
    languages: profile.languages,
  };
}

export function checkTrade(values: TradeValues): TradeProblems {
  const problems: TradeProblems = {};
  if (values.primary === null) problems.primary = 'required';
  if (values.others.length > otherTradesMax) problems.others = 'tooMany';
  if (values.years.trim() !== '' && parseYears(values.years) === null) problems.years = 'invalid';
  return problems;
}

/** Choosing a trade as the primary moves the old primary out; one chosen as primary isn't also another. */
export function choosePrimary(values: TradeValues, tradeId: string): TradeValues {
  return { ...values, primary: tradeId, others: values.others.filter((id) => id !== tradeId) };
}

/** Adds or removes one of the other trades; a removed trade's skills go with it. */
export function toggleOther(values: TradeValues, tradeId: string, skills: readonly SkillRef[]): TradeValues {
  if (values.primary === tradeId) return values;
  if (values.others.includes(tradeId)) {
    const gone = new Set(skills.filter((skill) => skill.tradeId === tradeId).map((skill) => skill.id));
    return { ...values, others: values.others.filter((id) => id !== tradeId), skills: values.skills.filter((id) => !gone.has(id)) };
  }
  if (values.others.length >= otherTradesMax) return values;
  return { ...values, others: [...values.others, tradeId] };
}

/** The skills worth showing for the trades chosen: each trade's list, and the worker's own. */
export function skillsFor(values: TradeValues, skills: readonly SkillRef[]): SkillRef[] {
  const trades = new Set([values.primary, ...values.others].filter((id): id is string => id !== null));
  return skills.filter((skill) => trades.has(skill.tradeId));
}

/**
 * The writes that take the saved trades and skills to the chosen ones, in an order the database
 * accepts at every step: trades that go first (their skills go with them), then the old primary
 * steps down before the new one steps up, then new trades, then skills.
 */
export function tradeWrites(saved: Pick<WorkerProfile, 'primaryTradeId' | 'otherTradeIds' | 'skillIds'>, values: TradeValues) {
  const savedTrades = new Set([saved.primaryTradeId, ...saved.otherTradeIds].filter((id): id is string => id !== null));
  const chosen = new Set([values.primary, ...values.others].filter((id): id is string => id !== null));
  const removeTrades = [...savedTrades].filter((id) => !chosen.has(id));
  const primaryChanges = values.primary !== saved.primaryTradeId;
  const demote = primaryChanges && saved.primaryTradeId !== null && chosen.has(saved.primaryTradeId) ? saved.primaryTradeId : null;
  const promote = primaryChanges && values.primary !== null && savedTrades.has(values.primary) ? values.primary : null;
  const addTrades = [...chosen].filter((id) => !savedTrades.has(id)).map((id) => ({ tradeId: id, primary: id === values.primary }));
  const removeSkills = saved.skillIds.filter((id) => !values.skills.includes(id));
  const addSkills = values.skills.filter((id) => !saved.skillIds.includes(id));
  return { removeTrades, demote, promote, addTrades, removeSkills, addSkills };
}

export type CustomSkillCheck = { ok: true; name: string } | { ok: false; problem: CustomSkillProblem };
export { checkCustomSkill };

// 3. Availability.

export type AvailabilityValues = {
  days: Weekday[];
  jobTypes: JobType[];
  daily: string;
  monthly: string;
  radius: string;
  availableFrom: string | null;
  notes: string;
};
export type AvailabilityProblems = Partial<Record<'days' | 'daily' | 'monthly' | 'radius' | 'notes', 'required' | 'invalid' | 'tooLong'>>;

const cedisText = (pesewas: number | null) => (pesewas === null ? '' : pesewas % 100 === 0 ? String(pesewas / 100) : (pesewas / 100).toFixed(2));

export function availabilityValues(profile: WorkerProfile): AvailabilityValues {
  return {
    days: profile.workingDays,
    jobTypes: profile.jobTypes,
    daily: cedisText(profile.dailyPesewas),
    monthly: cedisText(profile.monthlyPesewas),
    radius: profile.travelRadiusKm === null ? '' : String(profile.travelRadiusKm),
    availableFrom: profile.availableFrom,
    notes: profile.notes ?? '',
  };
}

const positivePesewas = (text: string) => {
  const pesewas = parseCedis(text);
  return pesewas !== null && pesewas > 0 ? pesewas : null;
};

/** What matching needs (the days, the radius and the daily rate) is required; the rest is optional. */
export function checkAvailability(values: AvailabilityValues): AvailabilityProblems {
  const problems: AvailabilityProblems = {};
  if (values.days.length === 0) problems.days = 'required';
  if (values.daily.trim() === '') problems.daily = 'required';
  else if (positivePesewas(values.daily) === null) problems.daily = 'invalid';
  if (values.monthly.trim() !== '' && positivePesewas(values.monthly) === null) problems.monthly = 'invalid';
  if (values.radius.trim() === '') problems.radius = 'required';
  else if (parseRadius(values.radius) === null) problems.radius = 'invalid';
  const notes = checkNotes(values.notes);
  if (notes) problems.notes = notes;
  return problems;
}

/** The checked values as the database's columns. Call only when `checkAvailability` found nothing. */
export function availabilityColumns(values: AvailabilityValues) {
  const notes = values.notes.trim();
  return {
    expected_daily_pesewas: positivePesewas(values.daily),
    expected_monthly_pesewas: values.monthly.trim() === '' ? null : positivePesewas(values.monthly),
    travel_radius_km: parseRadius(values.radius),
    available_from: values.availableFrom,
    notes: notes === '' ? null : notes,
  };
}

// The "Busy until" day: tomorrow to a year ahead, by the Ghana date.

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export function busyUntilRange(now: Date): { first: string; last: string } {
  const today = ghanaDate(now);
  return { first: addDays(today, 1), last: addDays(today, busyUntilMaxDays) };
}

/** The day "Busy until" opens on: the saved one, while it can still be chosen; none otherwise. */
export function busyDraftDay(availability: Availability, now: Date): string | null {
  return availability.kind === 'busy_until' && availability.until >= busyUntilRange(now).first ? availability.until : null;
}

/** A past "Busy until" no longer holds: the worker is available again. */
export function availabilityNow(availability: Availability, now: Date): Availability {
  return availability.kind === 'busy_until' && availability.until < ghanaDate(now) ? { kind: 'available_now' } : availability;
}

/** Noon, Ghana time, on a day: a Date the day's formatters read as that day. */
export const ghanaNoonOf = (date: string) => new Date(`${date}T12:00:00Z`);
