// What the project form shows (P2 build sheet, step 3): making a project, or changing its details.
import type { ProjectProblems, Weekday } from '@workflow-pro/shared';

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
};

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
