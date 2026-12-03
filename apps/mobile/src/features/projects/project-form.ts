// What the project form shows (P2 build sheet, step 3): making a project, or changing its details.
import { formatGhanaDayYear, ghanaDate, type ProjectProblems, type Weekday } from '@workflow-pro/shared';

/**
 * A town or area from `places`, as the area search offers it, best matches first (the database's
 * `search_places` ranks them). Its GeoNames district, when it has one, tells same-named towns apart.
 */
export type PlaceOption = { id: string; name: string; region: string; district: string | null };

export type PlaceResults =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'ready'; places: PlaceOption[] }
  | { status: 'failed' };

export type ProjectFormValues = {
  name: string;
  place: PlaceOption | null;
  address: string;
  ghanaPost: string;
  days: Weekday[];
  /** "07:00", Ghana time. */
  start: string;
  end: string;
  yourName: string;
  /** The day the work should be finished, a Ghana date (YYYY-MM-DD), or none (combined slice 1). */
  endDate: string | null;
};

export type ProjectFormView = {
  mode: 'create' | 'edit';
  values: ProjectFormValues;
  /** The person's profile has no name yet, so the form asks for the one their crew will see. */
  askName: boolean;
  placeQuery: string;
  placeResults: PlaceResults;
  problems: ProjectProblems;
  saving: boolean;
  /** The phone's own time zone, which the hours are shown against; null when it reports none. */
  viewerZone: string | null;
  /** The days the end date may be: from today, or from an end date already set that has passed. */
  endRange: { first: string; last: string };
  /** What went wrong saving, as its line. */
  error?: string;
};

/** A new project starts on weekdays, 07:00 to 16:00 Ghana time; the client changes what differs. */
export const newProjectValues: ProjectFormValues = {
  name: '',
  place: null,
  address: '',
  ghanaPost: '',
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  start: '07:00',
  end: '16:00',
  yourName: '',
  endDate: null,
};

/** An end date as the form shows it, such as "Wed 31 Mar 2027": it may be years away. */
export const endDateLine = (date: string) => formatGhanaDayYear(new Date(`${date}T12:00:00Z`));

/** How far ahead an end date may be set. */
export const endDateYearsAhead = 5;

/**
 * The days the end date may be chosen from: today in Ghana up to five years on. A project whose end
 * date has already passed keeps it choosable, so changing other details doesn't force a new one.
 */
export function endDateRange(now: Date, current: string | null): { first: string; last: string } {
  const today = ghanaDate(now);
  const [year, month, day] = today.split('-').map(Number);
  const last = new Date(Date.UTC(year + endDateYearsAhead, month - 1, day, 12)).toISOString().slice(0, 10);
  return { first: current !== null && current < today ? current : today, last };
}

/**
 * The problems still shown after the person changes the form: the changed field's problem clears,
 * and a change to either time clears the hours' problem. The others stay until the next save checks
 * them again, so a fixed field doesn't hide what's still wrong elsewhere.
 */
export function problemsAfterChange(problems: ProjectProblems, before: ProjectFormValues, after: ProjectFormValues): ProjectProblems {
  const left: ProjectProblems = { ...problems };
  if (after.name !== before.name) delete left.name;
  if (after.address !== before.address) delete left.address;
  if (after.ghanaPost !== before.ghanaPost) delete left.ghanaPost;
  if (after.days.join() !== before.days.join()) delete left.days;
  if (after.start !== before.start || after.end !== before.end) delete left.hours;
  if (after.yourName !== before.yourName) delete left.yourName;
  return left;
}
