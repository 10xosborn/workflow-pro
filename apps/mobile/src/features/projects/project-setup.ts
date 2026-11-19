// What the client's project screen shows while the project is set up (P2 build sheet, step 3):
// its details, and the crew WorkFlow Pro's admin has recorded, each with where they've got to.
import { weekdays, type Weekday } from '@workflow-pro/shared';

import type { TradeKey } from './client-project';

export type CrewStatus = 'invited' | 'joined' | 'something_wrong' | 'withdrawn' | 'ran_out';

export type CrewRow = {
  id: string;
  /** How the client knows them, as the admin wrote it. */
  name: string;
  trade: TradeKey;
  pay: { basis: 'daily' | 'weekly'; pesewas: number };
  status: CrewStatus;
};

export type ProjectSetup = {
  id: string;
  name: string;
  area: { place: string; region: string } | null;
  ghanaPost: string | null;
  address: string | null;
  days: Weekday[];
  /** "07:00", Ghana time. */
  start: string;
  end: string;
  /** WorkFlow Pro has marked it for the pilot. */
  pilot: boolean;
  crew: CrewRow[];
};

export type ProjectSetupView =
  | { status: 'loading'; name?: string }
  | { status: 'error'; name?: string }
  | { status: 'ready'; project: ProjectSetup; offlineSince?: string };

/** A crew record's status as the client reads it: an invite whose 14 days ran out counts as ended. */
export function crewStatus(status: string, expiresAt: string, now: Date): CrewStatus {
  switch (status) {
    case 'confirmed':
      return 'joined';
    case 'declined':
      return 'something_wrong';
    case 'withdrawn':
      return 'withdrawn';
    case 'expired':
      return 'ran_out';
    default:
      return new Date(expiresAt).getTime() <= now.getTime() ? 'ran_out' : 'invited';
  }
}

/** The working days as a range ("Mon to Fri") when they run on, or one by one. */
export function dayParts(days: readonly Weekday[]): { kind: 'range'; from: Weekday; to: Weekday } | { kind: 'list'; days: Weekday[] } {
  const ordered = weekdays.filter((day) => days.includes(day));
  const first = weekdays.indexOf(ordered[0]);
  const runsOn = ordered.length >= 3 && ordered.every((day, index) => weekdays.indexOf(day) === first + index);
  return runsOn ? { kind: 'range', from: ordered[0], to: ordered[ordered.length - 1] } : { kind: 'list', days: ordered };
}

/** The slab's fact while the project is set up (PLAN.md section 14: a fact and no orange action while the client waits). */
export type SetupFact =
  | { kind: 'setting-up' }
  | { kind: 'waiting-for-crew' }
  | { kind: 'waiting-to-join' }
  | { kind: 'joined'; joined: number; total: number }
  | { kind: 'all-joined' };

export function setupFact(project: Pick<ProjectSetup, 'pilot' | 'crew'>): SetupFact {
  if (!project.pilot) return { kind: 'setting-up' };
  const live = project.crew.filter((row) => row.status === 'invited' || row.status === 'joined' || row.status === 'something_wrong');
  if (live.length === 0) return { kind: 'waiting-for-crew' };
  const joined = live.filter((row) => row.status === 'joined').length;
  if (joined === 0) return { kind: 'waiting-to-join' };
  if (joined === live.length) return { kind: 'all-joined' };
  return { kind: 'joined', joined, total: live.length };
}
