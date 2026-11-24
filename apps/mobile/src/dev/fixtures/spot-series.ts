import type { SpotDay, SpotDayPhoto, SpotSeries, SpotSeriesView } from '@/features/projects/spot-series';

import { clientProjectStates } from './client-project';
import type { SampleSpot } from '../SampleSitePhoto';

// Demo data for one spot, day by day: the scheduled days from Mon 19 to Fri 30 Oct 2026, with
// the people and figures invented as on the project screen.
const project = clientProjectStates['item-waiting'].project;

type DemoDay = { date: string; courses?: number; by?: string; held?: true; late?: true };
const timeline: DemoDay[] = [
  { date: '2026-10-19', courses: 0, by: 'Kofi' },
  { date: '2026-10-20', courses: 1, by: 'Kofi' },
  { date: '2026-10-21' },
  { date: '2026-10-22', courses: 3, by: 'Kofi' },
  { date: '2026-10-23', courses: 4, by: 'Yaw', late: true },
  { date: '2026-10-24', courses: 5, by: 'Kofi' },
  { date: '2026-10-26' },
  { date: '2026-10-27', courses: 6, by: 'Kofi' },
  { date: '2026-10-28', courses: 7, by: 'Yaw' },
  { date: '2026-10-29', courses: 8, by: 'Kofi', held: true },
  { date: '2026-10-30', courses: 9, by: 'Kofi' },
];

const spots = Object.fromEntries(project.photos.map((photo, index) => [photo.spotId, { name: photo.spotName, position: index + 1 }]));

function photoOf(entry: DemoDay): SpotDayPhoto {
  return {
    takenAt: `${entry.date}T07:30:00Z`,
    by: entry.by ?? 'Kofi',
    checkInAt: `${entry.date}T07:12:00Z`,
    metres: 31,
    accuracy: 12,
    ...(entry.late ? { late: { receivedAt: '2026-10-24T09:55:00Z' } } : {}),
  };
}

// `keptFlagged` names a day whose photo was kept flagged in review, so it doesn't count.
function daysOf(keptFlagged?: string): SpotDay[] {
  return timeline.map((entry): SpotDay => {
    const noon = `${entry.date}T12:00:00Z`;
    if (entry.courses === undefined) return { date: noon, kind: 'none' };
    const kind = entry.held ? 'held' : entry.date === keptFlagged ? 'doesnt-count' : 'photo';
    return { date: noon, kind, photo: photoOf(entry) };
  });
}

export function spotSeriesFor(spotId: string, options: { earlier?: boolean; keptFlagged?: string } = {}): SpotSeries {
  const spot = spots[spotId] ?? { name: spotId, position: 1 };
  const days = daysOf(options.keptFlagged);
  const first = days.find((entry) => entry.kind === 'photo');
  return {
    projectName: project.name,
    spotId,
    spotName: spot.name,
    position: spot.position,
    spotsCount: project.photos.length,
    viewerZone: project.viewerZone,
    now: project.now,
    days,
    first: first?.kind === 'photo' ? { date: first.date, photo: first.photo } : undefined,
    totals: {
      scheduled: days.length,
      photographed: days.filter((entry) => entry.kind === 'photo').length,
      held: days.filter((entry) => entry.kind === 'held').length,
    },
    earlier: options.earlier ?? false,
  };
}

const ready = (series: SpotSeries, extra: Partial<Extract<SpotSeriesView, { status: 'ready' }>> = {}): SpotSeriesView => ({ status: 'ready', series, ...extra });

export const spotSeriesStates = {
  ready: (spotId: string) => ready(spotSeriesFor(spotId)),
  'earlier-days': (spotId: string) => ready(spotSeriesFor(spotId, { earlier: true })),
  'earlier-loading': (spotId: string) => ready(spotSeriesFor(spotId, { earlier: true }), { earlierDays: 'loading' }),
  'earlier-failed': (spotId: string) => ready(spotSeriesFor(spotId, { earlier: true }), { earlierDays: 'failed' }),
  'kept-flagged': (spotId: string) => ready(spotSeriesFor(spotId, { keptFlagged: '2026-10-28' })),
  'no-days': (spotId: string) => ready({ ...spotSeriesFor(spotId), days: [], first: undefined, totals: { scheduled: 0, photographed: 0, held: 0 } }),
  offline: (spotId: string) => ready(spotSeriesFor(spotId), { offlineSince: '2026-10-30T07:40:00Z' }),
  loading: (spotId: string): SpotSeriesView => ({ status: 'loading', projectName: project.name, spotName: spots[spotId]?.name ?? spotId }),
  error: (spotId: string): SpotSeriesView => ({ status: 'error', projectName: project.name, spotName: spots[spotId]?.name ?? spotId }),
} as const;

export type SpotSeriesState = keyof typeof spotSeriesStates;

/** The stand-in photo for a spot on a day: the same angle, with that day's courses. */
export function samplePhotoFor(spotId: string, date: string): { spot: SampleSpot; courses: number } | null {
  const entry = timeline.find((candidate) => date.startsWith(candidate.date));
  const spot: SampleSpot = spotId === 'back' || spotId === 'columns' || spotId === 'side' ? spotId : 'front';
  return entry?.courses === undefined ? null : { spot, courses: entry.courses };
}
