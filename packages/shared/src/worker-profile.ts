// The worker profile's rules, shared with the database (slice 1.2; PLAN.md sections 4.1 and 9.5):
// each limit here is a check in supabase/migrations/20261129100000_worker_profile.sql, so the app
// refuses what the database would before anything is sent.
import { hasControl } from './project.ts';

/** SUPER_PROMPT 5.2's languages, in the order the app offers them. */
export const workerLanguages = ['english', 'twi', 'ga', 'ewe', 'hausa', 'fante', 'dagbani', 'other'] as const;
export type WorkerLanguage = (typeof workerLanguages)[number];

export const jobTypes = ['full_time', 'contract', 'day_labour'] as const;
export type JobType = (typeof jobTypes)[number];

/** The meter's thirteen fields, in the order the app names what's missing (section 9.5). */
export const meterFields = [
  'name',
  'area',
  'portrait',
  'primary_trade',
  'skills',
  'years',
  'languages',
  'working_days',
  'job_types',
  'daily_rate',
  'travel_radius',
  'available_from',
  'work_history',
] as const;
export type MeterField = (typeof meterFields)[number];

/** What publishing needs, because matching can't work without it. */
export const publishFields = ['primary_trade', 'area', 'working_days', 'travel_radius', 'daily_rate'] as const satisfies readonly MeterField[];

export const otherTradesMax = 2;
export const yearsMax = 60;
export const travelRadiusMinKm = 1;
export const travelRadiusMaxKm = 200;
export const notesMax = 500;
export const historyMax = 20;
export const historyRoleMax = 80;
export const historyCompanyMax = 120;
export const historyTownMax = 80;
export const customSkillMin = 2;
export const customSkillMax = 60;
/** How many custom skills may wait for review at once. */
export const customSkillsWaitingMax = 5;
/** "Busy until" runs from tomorrow to this many days ahead, by the Ghana date. */
export const busyUntilMaxDays = 365;

export const isWorkerLanguage = (value: unknown): value is WorkerLanguage => typeof value === 'string' && (workerLanguages as readonly string[]).includes(value);
export const isJobType = (value: unknown): value is JobType => typeof value === 'string' && (jobTypes as readonly string[]).includes(value);
export const isMeterField = (value: unknown): value is MeterField => typeof value === 'string' && (meterFields as readonly string[]).includes(value);

/** Whole years of experience, 0 to 60, typed as digits; null when it isn't one. */
export function parseYears(input: string): number | null {
  const text = input.trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const years = Number(text);
  return years <= yearsMax ? years : null;
}

/** A travel radius in whole kilometres, 1 to 200; null when it isn't one. */
export function parseRadius(input: string): number | null {
  const text = input.trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const km = Number(text);
  return km >= travelRadiusMinKm && km <= travelRadiusMaxKm ? km : null;
}

/** A custom skill's name as the database saves it: trimmed, inner spaces run together. */
export function tidySkillName(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

export type CustomSkillProblem = 'length' | 'characters';

export function checkCustomSkill(input: string): CustomSkillProblem | null {
  const name = tidySkillName(input);
  if (name.length < customSkillMin || name.length > customSkillMax) return 'length';
  return hasControl(name) ? 'characters' : null;
}

export type HistoryInput = { role: string; company: string; years: string; town: string };
export type HistoryField = 'role' | 'company' | 'years' | 'town';
export type HistoryProblem = 'required' | 'tooLong' | 'invalid';

/** A work-history entry's problems by field; an empty object when it can be saved. The town is optional. */
export function checkHistory(input: HistoryInput): Partial<Record<HistoryField, HistoryProblem>> {
  const problems: Partial<Record<HistoryField, HistoryProblem>> = {};
  const text = (value: string, max: number, required: boolean): HistoryProblem | undefined => {
    const trimmed = value.trim();
    if (trimmed === '') return required ? 'required' : undefined;
    if (trimmed.length > max) return 'tooLong';
    return hasControl(trimmed) ? 'invalid' : undefined;
  };
  const role = text(input.role, historyRoleMax, true);
  const company = text(input.company, historyCompanyMax, true);
  const town = text(input.town, historyTownMax, false);
  if (role) problems.role = role;
  if (company) problems.company = company;
  if (town) problems.town = town;
  if (input.years.trim() === '') problems.years = 'required';
  else if (parseYears(input.years) === null) problems.years = 'invalid';
  return problems;
}

/** The notes, trimmed; an empty note is none. */
export function checkNotes(input: string): 'tooLong' | 'invalid' | null {
  const notes = input.trim();
  if (notes.length > notesMax) return 'tooLong';
  return notes !== '' && hasControl(notes) ? 'invalid' : null;
}
