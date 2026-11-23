// The client's project screen from project_overview() (PLAN.md section 14; P3 build sheet, step 7):
// one read for the screen. Its JSON is checked here before the screen lays it out.
import { z } from 'zod';

const instant = z.string().min(1);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const overviewPhoto = z.object({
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
      photo: overviewPhoto.nullable(),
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
export type OverviewPhoto = z.infer<typeof overviewPhoto>;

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
