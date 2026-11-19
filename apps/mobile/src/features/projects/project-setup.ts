// What the client's project screen shows while the project is set up (P2 build sheet, step 3):
// its details, and the crew WorkFlow Pro's admin has recorded, each with where they've got to. The
// statuses and the run of working days come from @workflow-pro/shared, which the admin panel shares.
import type { CrewStatus, Weekday } from '@workflow-pro/shared';

import type { TradeKey } from './client-project';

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
