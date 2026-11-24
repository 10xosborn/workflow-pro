// The client's project screen from project_overview() (PLAN.md section 14; P3 build sheet, step 7):
// one read for the screen. Its JSON is checked here before the screen lays it out.
import { z } from 'zod';

import type { DayRow, DayShown, MissingSpot, OnSitePerson, ProjectOverview, SlabState, SpotPhoto, TradeKey } from './client-project';
import type { PhotoFacts } from './proof-strip';

const instant = z.string().min(1);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** A photo as the client's reads give it (private.overview_photo): project_overview() and spot_days(). */
export const overviewPhotoSchema = z.object({
  photo_id: z.string(),
  path: z.string().nullable(),
  device_at: instant,
  received_at: instant.nullable(),
  caption: z.string().nullable(),
  /** Counts, is being checked, or was rejected and doesn't count (DS-10). */
  state: z.enum(['counts', 'held', 'doesnt_count']),
  reviewed: z.boolean(),
  worker_name: z.string().nullable(),
  check_in: z
    .object({
      device_at: instant,
      distance_m: z.number().nullable(),
      accuracy_m: z.number().nullable(),
      pin_status: z.enum(['proposed', 'confirmed']).nullable(),
      pin_method: z.enum(['gps', 'map', 'ghanapost']).nullable(),
      /** The pin moved after this check-in, on this day: its distance is to the old pin. */
      pin_moved_on: day.nullable(),
    })
    .nullable(),
});

export const projectOverviewSchema = z.object({
  project: z.object({
    id: z.string(),
    name: z.string(),
    status: z.string(),
    is_pilot: z.boolean(),
    site_pin_status: z.enum(['none', 'proposed', 'confirmed']),
    pin_version: z.number(),
    site_lead_contract_id: z.string().nullable(),
  }),
  today: day,
  /** The day the screen shows: today once its working hours begin, else the last working day. */
  day,
  day_kind: z.enum(['today', 'last_working_day', 'chosen']),
  /** The earliest start of the day's working hours, "07:00:00", or null when nobody works that day. */
  work_starts_at: z.string().nullable(),
  setup: z.object({ has_site_lead: z.boolean(), live_spots: z.number(), any_check_in: z.boolean() }),
  waiting: z.object({
    pin_proposed: z.boolean(),
    spots: z.array(z.object({ spot_id: z.string(), name: z.string(), reference_id: z.string(), rebase: z.boolean() })),
  }),
  crew: z.array(
    z.object({
      contract_id: z.string(),
      name: z.string().nullable(),
      trade_key: z.string(),
      is_site_lead: z.boolean(),
      scheduled: z.boolean(),
      state: z.enum(['in', 'out', 'held', 'not_in', 'not_scheduled']),
      in_since: instant.nullable(),
      out_at: instant.nullable(),
      far_from_site: z.boolean(),
      outside_working_hours: z.boolean(),
    }),
  ),
  spots: z.array(
    z.object({
      spot_id: z.string(),
      name: z.string(),
      reference: z.object({ photo_id: z.string(), path: z.string().nullable(), valid_from: instant.nullable() }).nullable(),
      photo: overviewPhotoSchema.nullable(),
    }),
  ),
  week: z.array(
    z.object({
      day,
      future: z.boolean(),
      scheduled: z.boolean(),
      crew_scheduled: z.number(),
      crew_checked_in: z.number(),
      crew_held: z.number(),
      photographed_spot_ids: z.array(z.string()),
      spots_photographed: z.number(),
      spots_total: z.number(),
      gap: z.enum(['under_review', 'no_check_in']).nullable(),
    }),
  ),
});

export type ProjectOverviewData = z.infer<typeof projectOverviewSchema>;
export type OverviewPhoto = z.infer<typeof overviewPhotoSchema>;

/** A crew member's name as the client knows them, when there is one. */
const nameOf = (crew: ProjectOverviewData['crew'][number] | undefined) => crew?.name ?? null;

/**
 * Where the site record's setup has got to, once a crew member has joined (section 14's setup
 * sequence, after P2's steps): naming the site lead, the pin, the spots, then the first check-in,
 * which opens the overview. What waits for the client comes first; otherwise the client waits on
 * the site lead, and the slab shows a fact with no orange action.
 */
export type SiteSetupStep =
  | { kind: 'name-site-lead' }
  | { kind: 'pin-proposed'; lead: string | null }
  | { kind: 'spot-proposed'; spotId: string; spot: string; lead: string | null }
  | { kind: 'waiting-for-pin'; lead: string | null }
  | { kind: 'waiting-for-spots'; lead: string | null }
  | { kind: 'waiting-for-check-in' }
  | { kind: 'done' };

export function siteSetupStep(data: ProjectOverviewData): SiteSetupStep {
  if (data.setup.any_check_in) return { kind: 'done' };
  if (!data.setup.has_site_lead) return { kind: 'name-site-lead' };
  const lead = nameOf(data.crew.find((crew) => crew.is_site_lead));
  if (data.waiting.pin_proposed) return { kind: 'pin-proposed', lead };
  const spot = data.waiting.spots[0];
  if (spot) return { kind: 'spot-proposed', spotId: spot.spot_id, spot: spot.name, lead };
  if (data.project.site_pin_status === 'none') return { kind: 'waiting-for-pin', lead };
  if (data.setup.live_spots === 0) return { kind: 'waiting-for-spots', lead };
  return { kind: 'waiting-for-check-in' };
}

/** A photo's pin, as its proof strip words it (DS-9). */
function pinOf(checkIn: NonNullable<OverviewPhoto['check_in']>): NonNullable<SpotPhoto['pin']> {
  if (checkIn.pin_status === null) return 'none';
  if (checkIn.pin_status === 'proposed') return 'proposed';
  return checkIn.pin_method === 'gps' || checkIn.pin_method === null ? 'confirmed' : 'by-hand';
}

const photoStatus: Record<OverviewPhoto['state'], SpotPhoto['status']> = { counts: undefined, held: 'being-checked', doesnt_count: 'doesnt-count' };

/** A photo's file and what its proof strip says, from either read (DS-9). */
export function photoFactsOf(photo: OverviewPhoto): PhotoFacts & { photoId: string; path: string | null } {
  const checkIn = photo.check_in;
  return {
    photoId: photo.photo_id,
    path: photo.path,
    takenAt: photo.device_at,
    by: photo.worker_name ?? '',
    checkInAt: checkIn?.device_at ?? photo.device_at,
    metres: checkIn?.distance_m === null || checkIn?.distance_m === undefined ? undefined : Math.round(checkIn.distance_m),
    accuracy: checkIn?.accuracy_m === null || checkIn?.accuracy_m === undefined ? undefined : Math.round(checkIn.accuracy_m),
    pin: checkIn ? pinOf(checkIn) : 'none',
    pinMovedOn: checkIn?.pin_moved_on ?? undefined,
  };
}

/**
 * The client's project screen from project_overview() (section 14; P3 build sheet, step 7): who's
 * on site, photos by spot with their proof strip, this week's days, and the slab's row. P3 has no
 * pay items, issues or payments yet; the slab reaches row 3 (a proposed pin or spot) and row 6.
 */
export function projectScreenOf(data: ProjectOverviewData, viewerZone: string, now: Date): ProjectOverview {
  const onSite: OnSitePerson[] = data.crew.map((crew) => {
    const marks: NonNullable<OnSitePerson['marks']> = [];
    if (crew.far_from_site) marks.push('far-from-site');
    if (crew.outside_working_hours) marks.push('outside-hours');
    const status: OnSitePerson['status'] =
      crew.state === 'in' && crew.in_since
        ? { kind: 'in', since: crew.in_since }
        : crew.state === 'out' && crew.out_at
          ? { kind: 'checked-out', at: crew.out_at }
          : crew.state === 'held'
            ? { kind: 'being-checked' }
            : crew.state === 'not_scheduled'
              ? { kind: 'not-scheduled' }
              : { kind: 'not-in-yet' };
    return { id: crew.contract_id, name: crew.name ?? '', trade: crew.trade_key as TradeKey, siteLead: crew.is_site_lead, status, marks: marks.length > 0 ? marks : undefined };
  });

  const photos: SpotPhoto[] = [];
  const missing: MissingSpot[] = [];
  for (const spot of data.spots) {
    const photo = spot.photo;
    if (photo === null) {
      missing.push({ spotId: spot.spot_id, spotName: spot.name });
      continue;
    }
    photos.push({ spotId: spot.spot_id, spotName: spot.name, ...photoFactsOf(photo), status: photoStatus[photo.state] });
  }

  // This week's days up to today, latest first; a day nobody works and nobody came is left out.
  const days: DayRow[] = data.week
    .filter((entry) => !entry.future && (entry.scheduled || entry.crew_checked_in > 0 || entry.crew_held > 0))
    .map((entry): DayRow => {
      if (entry.gap === 'no_check_in') return { date: entry.day, kind: 'no-check-in' };
      if (entry.gap === 'under_review') return { date: entry.day, kind: 'held' };
      return { date: entry.day, kind: 'photographed', photographed: entry.spots_photographed, total: entry.spots_total };
    })
    .reverse();

  const lead = nameOf(data.crew.find((crew) => crew.is_site_lead));
  const waitingSpot = data.waiting.spots[0];
  const onSiteNow = data.crew.filter((crew) => crew.state === 'in').length;
  const slab: SlabState =
    data.crew.length === 0
      ? { kind: 'waiting-for-crew' }
      : data.waiting.pin_proposed
        ? { kind: 'pin-proposed', name: lead }
        : waitingSpot
          ? { kind: 'spot-proposed', spotId: waitingSpot.spot_id, spot: waitingSpot.name, name: lead }
          : { kind: 'up-to-date', onSite: onSiteNow };

  const anyoneIn = data.crew.some((crew) => crew.state !== 'not_in' && crew.state !== 'not_scheduled');
  const day: DayShown =
    data.day_kind === 'last_working_day'
      ? { kind: 'last-working-day', date: data.day }
      : { kind: 'today', startsAt: !anyoneIn && data.work_starts_at ? data.work_starts_at.slice(0, 5) : undefined };

  return {
    name: data.project.name,
    viewerZone,
    now: now.toISOString(),
    pilot: data.project.is_pilot,
    slab,
    onSite,
    photos,
    missing,
    day,
    waiting: [],
    days,
    issues: [],
    payments: [],
  };
}
