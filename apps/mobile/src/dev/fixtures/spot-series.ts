import type { SpotDay, SpotSeries, SpotSeriesView } from '@/features/projects/spot-series';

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
  { date: '2026-10-29', held: true },
  { date: '2026-10-30', courses: 9, by: 'Kofi' },
];

const spots = Object.fromEntries(project.photos.map((photo, index) => [photo.spotId, { name: photo.spotName, position: index + 1 }]));

function daysOf(): SpotDay[] {
  return timeline.map((entry): SpotDay => {
    const noon = `${entry.date}T12:00:00Z`;
    if (entry.held) return { date: noon, kind: 'held' };
    if (entry.courses === undefined || entry.by === undefined) return { date: noon, kind: 'none' };
    return {
      date: noon,
      kind: 'photo',
      takenAt: `${entry.date}T07:30:00Z`,
      by: entry.by,
      checkInAt: `${entry.date}T07:12:00Z`,
      metres: 31,
      accuracy: 12,
      ...(entry.late ? { late: { receivedAt: '2026-10-24T09:55:00Z' } } : {}),
    };
  });
}

export function spotSeriesFor(spotId: string): SpotSeries {
  const spot = spots[spotId] ?? { name: spotId, position: 1 };
  return {
    projectName: project.name,
    spotId,
    spotName: spot.name,
    position: spot.position,
    spotsCount: project.photos.length,
    viewerZone: project.viewerZone,
    now: project.now,
    days: daysOf(),
  };
}

export const spotSeriesStates = {
  ready: (spotId: string): SpotSeriesView => ({ status: 'ready', series: spotSeriesFor(spotId) }),
  offline: (spotId: string): SpotSeriesView => ({ status: 'ready', series: spotSeriesFor(spotId), offlineSince: '2026-10-30T07:40:00Z' }),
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
