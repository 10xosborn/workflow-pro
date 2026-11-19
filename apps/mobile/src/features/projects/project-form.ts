// What the project form shows (P2 build sheet, step 3): making a project, or changing its details.
import type { ProjectProblems, Weekday } from '@workflow-pro/shared';

/** A town or area from `places`, as the area search offers it. */
export type PlaceOption = { id: string; name: string; region: string };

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

/** Exact names first, then names that start with the search, then the rest, each in A to Z order. */
export function rankPlaces(places: PlaceOption[], query: string): PlaceOption[] {
  const q = query.trim().toLowerCase();
  const rank = (place: PlaceOption) => {
    const name = place.name.toLowerCase();
    return name === q ? 0 : name.startsWith(q) ? 1 : 2;
  };
  return [...places].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.region.localeCompare(b.region));
}
