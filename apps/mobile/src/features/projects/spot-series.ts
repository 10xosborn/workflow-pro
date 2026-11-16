// One spot, day by day (PLAN.md, section 14): every scheduled day, oldest first, with the day's
// latest photo that isn't held. Times are ISO strings, shown in Ghana time.

export type SpotDay =
  | {
      date: string;
      kind: 'photo';
      takenAt: string;
      by: string;
      checkInAt: string;
      metres: number;
      accuracy: number;
      /** Received on a later Ghana date than it was taken, and accepted after review. */
      late?: { receivedAt: string };
    }
  // The day's only photos are from a held check-in: it says so, and never why.
  | { date: string; kind: 'held' }
  | { date: string; kind: 'none' };

export type SpotSeries = {
  projectName: string;
  spotId: string;
  spotName: string;
  position: number;
  spotsCount: number;
  viewerZone: string;
  now: string;
  days: SpotDay[];
};

export type SpotSeriesView =
  | { status: 'loading'; projectName: string; spotName: string }
  | { status: 'error'; projectName: string; spotName: string }
  | { status: 'ready'; series: SpotSeries; offlineSince?: string };

/** How many scheduled days have a photo that counts. */
export function photographedDays(days: SpotDay[]): number {
  return days.filter((entry) => entry.kind === 'photo').length;
}
