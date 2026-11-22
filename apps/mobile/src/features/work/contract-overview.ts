// The worker's active contract from contract_overview() (PLAN.md sections 3 and 14; P3 build sheet,
// steps 3 and 6): one read for the screen. Its JSON is checked here, then laid over P2's contract,
// whose terms come from my_work(): the slab's row, today's check-in and the spots still to photograph.
import { ghanaInstant } from '@workflow-pro/shared';
import { z } from 'zod';

import { ghanaNoon } from './my-work';
import type { TodayCheckIn, WorkerContract, WorkerSlab } from './worker-contract';

const instant = z.string().min(1);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const checkInCard = z.object({
  id: z.string(),
  device_at: instant,
  received_at: instant,
  ghana_date: day,
  accuracy_m: z.number().nullable(),
  distance_m: z.number().nullable(),
  pin_status: z.enum(['proposed', 'confirmed']).nullable(),
  pin_method: z.enum(['gps', 'map', 'ghanapost']).nullable(),
  passed: z.boolean(),
  review_status: z.enum(['none', 'held', 'accepted', 'kept_flagged', 'rejected']),
  photo_window_ends_at: instant,
  out_kind: z.enum(['manual', 'auto_end_of_hours', 'auto_12h']).nullable(),
  out_device_at: instant.nullable(),
  notices: z.array(z.string()),
  clock_minutes_out: z.number().nullable(),
});

const photoLink = z.object({ photo_id: z.string(), path: z.string() });

export const contractOverviewSchema = z.object({
  contract: z.object({
    id: z.string(),
    project_id: z.string(),
    project_name: z.string(),
    status: z.string(),
    start_date: day,
    working_days: z.number(),
    hours_start: z.string(),
    hours_end: z.string(),
    is_site_lead: z.boolean(),
  }),
  today: day,
  works_today: z.boolean(),
  next_working_day: day.nullable(),
  check_in: checkInCard.nullable(),
  consents: z.object({ location: z.boolean(), photos: z.boolean() }),
  rules: z.object({
    pin: z.object({ status: z.enum(['proposed', 'confirmed']), version: z.number(), method: z.enum(['gps', 'map', 'ghanapost']), lat: z.number(), lng: z.number() }).nullable(),
    geofence_m: z.number(),
    accuracy_threshold_m: z.number(),
    lenient_week: z.boolean(),
    lenient_label_geofence_m: z.number(),
    lenient_label_accuracy_m: z.number(),
  }),
  spots: z.array(
    z.object({
      spot_id: z.string(),
      name: z.string(),
      reference: photoLink.extend({ valid_from: instant.nullable() }).nullable(),
      overlay: photoLink.nullable(),
      taken_today: z.boolean(),
    }),
  ),
  site_lead: z
    .object({
      pin_status: z.enum(['none', 'proposed', 'confirmed']),
      pin_version: z.number(),
      capture_failed: z.boolean(),
      spots: z.array(
        z.object({
          spot_id: z.string(),
          name: z.string(),
          status: z.enum(['proposed', 'live', 'rejected', 'retired']),
          reason: z.string().nullable(),
          reference_waiting: z.boolean(),
          reference_rejected_reason: z.string().nullable(),
        }),
      ),
    })
    .nullable(),
});

export type ContractOverview = z.infer<typeof contractOverviewSchema>;
export type CheckInCard = z.infer<typeof checkInCard>;

/** The open check-in, if the overview's check-in is still open. */
export const openCheckIn = (overview: ContractOverview): CheckInCard | null =>
  overview.check_in !== null && overview.check_in.out_kind === null ? overview.check_in : null;

/** The live spots not yet photographed today, in the client's order. */
export const spotsLeft = (overview: ContractOverview) => overview.spots.filter((spot) => !spot.taken_today);

/** Today's working hours begin, as an instant: "Work starts at 07:00". */
const startOfToday = (overview: ContractOverview) => ghanaInstant(overview.today, overview.contract.hours_start.slice(0, 5)).toISOString();

/**
 * The slab's row (section 14's order table, the rows P3 reaches): before the start date, when work
 * starts; checked in, the spots photographed and the next to take; checked out today, when; on a
 * working day with no check-in, "Not checked in today"; else the next working day. "Today" is the
 * server's Ghana date, as every other fact in the overview is, so a phone's wrong clock can't move it.
 */
export function slabOf(overview: ContractOverview): WorkerSlab {
  if (overview.today < overview.contract.start_date) return { kind: 'starts', on: ghanaNoon(overview.contract.start_date) };
  const open = openCheckIn(overview);
  if (open) {
    const left = spotsLeft(overview);
    const total = overview.spots.length;
    if (left.length > 0) {
      return { kind: 'photos-to-take', checkedInAt: open.device_at, done: total - left.length, total, nextSpot: left[0].name, nextSpotId: left[0].spot_id };
    }
    return { kind: 'checked-in', at: open.device_at, done: total, total };
  }
  const card = overview.check_in;
  if (card !== null && card.ghana_date === overview.today && card.out_device_at !== null) return { kind: 'checked-out', at: card.out_device_at };
  if (overview.works_today) return { kind: 'not-checked-in' };
  return overview.next_working_day ? { kind: 'next-day', on: ghanaNoon(overview.next_working_day) } : { kind: 'not-checked-in' };
}

/** Today's check-in block: a held check-in says only that it's being checked, never why. */
export function todayOf(overview: ContractOverview): TodayCheckIn | undefined {
  const card = overview.check_in;
  if (card === null) return overview.works_today ? { kind: 'not-in', startsAt: startOfToday(overview) } : undefined;
  if (card.out_kind !== null && card.out_device_at !== null) return { kind: 'out', at: card.out_device_at };
  if (card.review_status === 'held') return { kind: 'being-checked', at: card.device_at };
  return { kind: 'in', at: card.device_at, metres: Math.round(card.distance_m ?? 0), accuracy: Math.round(card.accuracy_m ?? 0), pinned: card.distance_m !== null };
}

/** P2's contract with the site record laid over it. */
export function withSiteRecord(contract: WorkerContract, overview: ContractOverview): WorkerContract {
  const open = openCheckIn(overview);
  return {
    ...contract,
    slab: slabOf(overview),
    today: todayOf(overview),
    spotsLeft: open ? spotsLeft(overview).map((spot) => ({ spotId: spot.spot_id, name: spot.name })) : [],
  };
}
