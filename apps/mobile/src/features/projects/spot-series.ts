// One spot, day by day (PLAN.md section 14; P3 build sheet, step 7; DS-3): the days of one photo
// spot, oldest first, each with the day's photo, read from spot_days() a page at a time (section 18:
// "paged spot series"). Times are ISO strings, shown in Ghana time.
import { ghanaDate } from '@workflow-pro/shared';
import { z } from 'zod';

import type { AppSupabaseClient } from '@/lib/supabase';

import { overviewPhotoSchema, photoFactsOf, type OverviewPhoto } from './project-overview';
import type { PhotoFacts } from './proof-strip';

/** A day's photo of the spot, with what its proof strip says (DS-9). */
export type SpotDayPhoto = PhotoFacts & {
  /** The photo's own id and its file, for the image; the demo's stand-ins have none. */
  photoId?: string;
  path?: string | null;
  /** Received on a later Ghana date than it was taken, and accepted after review. */
  late?: { receivedAt: string };
};

/**
 * A day of the spot, by its photo (DS-10): one that counts, one being checked, one kept flagged in
 * review that doesn't count, or none. A held photo says it's being checked, and never why.
 */
export type SpotDay = { date: string; kind: 'photo' | 'held' | 'doesnt-count'; photo: SpotDayPhoto } | { date: string; kind: 'none' };

export type SpotSeries = {
  projectName: string;
  spotId: string;
  spotName: string;
  /** Its place among the live spots, "Spot 2 of 4". */
  position: number | null;
  spotsCount: number;
  viewerZone: string;
  now: string;
  /** The days read so far, oldest first. */
  days: SpotDay[];
  /** The spot's first photo that counts, beside the day picked ("Compare two days"). */
  first?: { date: string; photo: SpotDayPhoto };
  /**
   * Over the spot's whole run, not just the days read: its scheduled days, those with a photo that
   * counts, and the days whose photo is being checked.
   */
  totals: { scheduled: number; photographed: number; held: number };
  /** Days come before the first one read. */
  earlier: boolean;
};

export type SpotSeriesView =
  | { status: 'loading'; projectName: string; spotName: string }
  | { status: 'error'; projectName: string; spotName: string }
  | {
      status: 'ready';
      series: SpotSeries;
      offlineSince?: string;
      /** The earlier days asked for: on their way, or they couldn't load. */
      earlierDays?: 'loading' | 'failed';
    };

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** One page of spot_days(), checked before it's laid out. */
export const spotDaysSchema = z.object({
  project: z.object({ id: z.string(), name: z.string() }),
  spot: z.object({ id: z.string(), name: z.string(), position: z.number().nullable(), live_spots: z.number() }),
  today: day,
  earlier: z.boolean(),
  days: z.array(z.object({ day, scheduled: z.boolean(), photo: overviewPhotoSchema.nullable() })),
  first: z.object({ day, photo: overviewPhotoSchema }).nullable(),
  totals: z.object({ scheduled: z.number(), photographed: z.number(), held: z.number() }),
});

export type SpotDaysPage = z.infer<typeof spotDaysSchema>;

// A Ghana date as the screen holds a day: noon, which is the same date in every zone the client
// might read it in, and the date Ghana time shows.
const noon = (date: string) => `${date}T12:00:00Z`;

const kinds = { counts: 'photo', held: 'held', doesnt_count: 'doesnt-count' } as const satisfies Record<OverviewPhoto['state'], SpotDay['kind']>;

function dayPhotoOf(photo: OverviewPhoto, date: string): SpotDayPhoto {
  const { photoId, path, ...facts } = photoFactsOf(photo);
  const late = photo.reviewed && photo.received_at !== null && ghanaDate(new Date(photo.received_at)) > date;
  return { photoId, path, ...facts, ...(late && photo.received_at ? { late: { receivedAt: photo.received_at } } : {}) };
}

/** The series from the pages read so far, the latest page first, as useInfiniteQuery keeps them. */
export function spotSeriesOf(pages: SpotDaysPage[], viewerZone: string, now: Date): SpotSeries {
  const latest = pages[0];
  if (!latest) throw new Error('spotSeriesOf needs at least one page');
  const days = [...pages]
    .reverse()
    .flatMap((page) =>
      page.days.map((entry): SpotDay =>
        entry.photo ? { date: noon(entry.day), kind: kinds[entry.photo.state], photo: dayPhotoOf(entry.photo, entry.day) } : { date: noon(entry.day), kind: 'none' },
      ),
    );
  return {
    projectName: latest.project.name,
    spotId: latest.spot.id,
    spotName: latest.spot.name,
    position: latest.spot.position,
    spotsCount: latest.spot.live_spots,
    viewerZone,
    now: now.toISOString(),
    days,
    first: latest.first ? { date: noon(latest.first.day), photo: dayPhotoOf(latest.first.photo, latest.first.day) } : undefined,
    totals: latest.totals,
    earlier: pages[pages.length - 1]?.earlier ?? false,
  };
}

/** A page of the spot's days: the latest ones, or those before `before`, a Ghana date. */
export async function fetchSpotDays(supabase: AppSupabaseClient, spotId: string, before: string | null): Promise<SpotDaysPage> {
  const { data, error } = await supabase.rpc('spot_days', before ? { p_spot_id: spotId, p_before: before } : { p_spot_id: spotId });
  if (error) throw error;
  return spotDaysSchema.parse(data);
}
