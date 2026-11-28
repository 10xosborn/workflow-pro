// The worker's active contract from contract_overview() (PLAN.md sections 3 and 14; P3 build sheet,
// steps 3 and 6): one read for the screen. Its JSON is checked here, then laid over P2's contract,
// whose terms come from my_work(): the slab's row, today's check-in and the spots still to photograph.
import { autoCheckOutKind, checkInWindowEnd, distanceMetres, ghanaDate, ghanaInstant } from '@workflow-pro/shared';
import { z } from 'zod';

import type { Anchor } from '@/features/outbox/anchor';
import type { QueuedCommand } from '@/features/outbox/outbox';

import { ghanaNoon } from './my-work';
import type { SiteLead, TodayCheckIn, WorkerContract, WorkerSlab } from './worker-contract';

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

/** A check-in card as the phone shows it: `queued` while the check-in waits on the phone, `outQueued` while its check-out does. */
export type PhoneCard = CheckInCard & { queued?: boolean; outQueued?: boolean };
/** `photosOnPhone`: today's photos of the contract's spots still waiting on the phone to send. */
export type PhoneOverview = ContractOverview & { check_in: PhoneCard | null; photosOnPhone?: number };

/** The open check-in, if the overview's check-in is still open. */
export const openCheckIn = (overview: PhoneOverview): PhoneCard | null =>
  overview.check_in !== null && overview.check_in.out_kind === null ? overview.check_in : null;

const textOf = (value: unknown) => (typeof value === 'string' ? value : null);
const numberOf = (value: unknown) => (typeof value === 'number' ? value : null);

/** The card for a check-in still on the phone, from what it will send; the server judges it when it arrives. */
function queuedCard(overview: ContractOverview, command: QueuedCommand): PhoneCard | null {
  const deviceAt = textOf(command.args.p_device_at);
  const lat = numberOf(command.args.p_lat);
  const lng = numberOf(command.args.p_lng);
  if (deviceAt === null || lat === null || lng === null) return null;
  const at = new Date(deviceAt);
  const pin = overview.rules.pin;
  return {
    id: command.id,
    device_at: deviceAt,
    // Not received yet; nothing on the phone shows it.
    received_at: deviceAt,
    ghana_date: ghanaDate(at),
    accuracy_m: numberOf(command.args.p_accuracy_m),
    distance_m: pin ? distanceMetres(pin, { lat, lng }) : null,
    pin_status: pin?.status ?? null,
    pin_method: pin?.method ?? null,
    passed: true,
    review_status: 'none',
    photo_window_ends_at: checkInWindowEnd(overview.contract.working_days, overview.contract.hours_end, at).toISOString(),
    out_kind: null,
    out_device_at: null,
    notices: [],
    clock_minutes_out: null,
    queued: true,
  };
}

/** The phone's Ghana date now, by its clock put right with its last anchor, when it has one. */
export function phoneGhanaDate(nowMs: number, anchor?: Anchor | null): string {
  const offset = anchor ? Date.parse(anchor.serverAt) - Date.parse(anchor.deviceAt) : 0;
  return ghanaDate(new Date(nowMs + (Number.isFinite(offset) ? offset : 0)));
}

const dayAfter = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Whether the contract works a Ghana date by its terms (bit 0 is Monday), as contract_works_on does:
 * only while active, from its start date. Public holidays aren't known offline.
 */
function worksOn(contract: ContractOverview['contract'], date: string): boolean {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return contract.status === 'active' && date >= contract.start_date && (contract.working_days & (1 << ((weekday + 6) % 7))) !== 0;
}

function nextWorkingDayAfter(contract: ContractOverview['contract'], date: string): string | null {
  for (let days = 1; days <= 60; days += 1) {
    const next = dayAfter(date, days);
    if (worksOn(contract, next)) return next;
  }
  return null;
}

/**
 * The overview kept on the phone, moved on to the phone's own day when it was read on an earlier one,
 * offline into a new morning: today, whether the contract works it, its spots not yet photographed
 * and the next working day are the phone's, so the slab offers today's check-in.
 */
function onToday(overview: ContractOverview, today: string): ContractOverview {
  if (today <= overview.today) return overview;
  return {
    ...overview,
    today,
    works_today: worksOn(overview.contract, today),
    next_working_day:
      overview.next_working_day !== null && overview.next_working_day > today ? overview.next_working_day : nextWorkingDayAfter(overview.contract, today),
    spots: overview.spots.map((spot) => ({ ...spot, taken_today: false })),
  };
}

export type PhoneView = {
  /** The phone's last clock anchor, which puts a wrong clock right. */
  anchor?: Anchor | null;
  /** When the overview was read, by the phone's clock: the query's `dataUpdatedAt`. */
  readAt?: number;
};

/**
 * The overview as the phone sees it now (PLAN.md section 12): what the outbox still holds for the
 * contract laid over the server's card, each marked queued. A check-in newer than the card takes
 * its place, and a check-out of the card's check-in closes it, at the window's end if captured
 * after it, as record_check_out records it. A check-in whose window has ended counts as checked out
 * then, as checkins_autoclose or the next check-in will record it. Read on an earlier day by the
 * phone's clock, the overview moves on to the phone's day (the anchor puts a wrong clock right), and
 * an earlier day's finished check-in is no longer today's; one read today keeps the server's day.
 */
export function onPhone(kept: ContractOverview, waiting: readonly QueuedCommand[], nowMs: number, { anchor, readAt }: PhoneView = {}): PhoneOverview {
  const today = phoneGhanaDate(nowMs, anchor);
  const overview = readAt !== undefined && phoneGhanaDate(readAt, anchor) < today ? onToday(kept, today) : kept;
  const { working_days: workingDays, hours_end: hoursEnd } = overview.contract;
  let card: PhoneCard | null = overview.check_in;

  const latest = waiting
    .filter((command) => command.kind === 'check_in' && command.args.p_contract_id === overview.contract.id)
    .reduce<QueuedCommand | null>((newest, command) => (newest === null || command.createdAt > newest.createdAt ? command : newest), null);
  if (latest !== null && latest.id !== card?.id) {
    const queued = queuedCard(overview, latest);
    if (queued !== null && (card === null || Date.parse(queued.device_at) > Date.parse(card.device_at))) card = queued;
  }

  if (card !== null) {
    const id = card.id;
    const outAt = textOf(waiting.find((command) => command.kind === 'check_out' && command.args.p_id === id)?.args.p_device_at);
    if (outAt !== null && (card.out_device_at === null || Date.parse(outAt) < Date.parse(card.out_device_at))) {
      const late = card.out_kind === null && Date.parse(outAt) >= Date.parse(card.photo_window_ends_at);
      card = late
        ? { ...card, out_kind: autoCheckOutKind(workingDays, hoursEnd, new Date(card.device_at)), out_device_at: card.photo_window_ends_at, outQueued: true }
        : { ...card, out_kind: 'manual', out_device_at: outAt, outQueued: true };
    }
    if (card.out_kind === null && Date.parse(card.photo_window_ends_at) <= nowMs) {
      card = { ...card, out_kind: autoCheckOutKind(workingDays, hoursEnd, new Date(card.device_at)), out_device_at: card.photo_window_ends_at };
    }
    // An earlier day's finished check-in isn't today's.
    if (card.out_kind !== null && card.ghana_date < overview.today) card = null;
  }

  // A spot photographed today with the photo still on the phone counts as photographed, and the
  // contract says the photo is saved on the phone until it sends (DESIGN.md, queued actions).
  const onThePhone = waiting.filter(
    (command) =>
      command.kind === 'photo' &&
      ghanaDate(new Date(textOf(command.args.p_device_at) ?? 0)) === overview.today &&
      overview.spots.some((spot) => spot.spot_id === command.args.p_spot_id),
  );
  const taken = new Set(onThePhone.map((command) => command.args.p_spot_id));
  const spots = taken.size === 0 ? overview.spots : overview.spots.map((spot) => (taken.has(spot.spot_id) ? { ...spot, taken_today: true } : spot));
  return { ...overview, check_in: card, spots, photosOnPhone: onThePhone.length };
}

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
export function slabOf(overview: PhoneOverview): WorkerSlab {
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
export function todayOf(overview: PhoneOverview): TodayCheckIn | undefined {
  const card = overview.check_in;
  if (card === null) return overview.works_today ? { kind: 'not-in', startsAt: startOfToday(overview) } : undefined;
  if (card.out_kind !== null && card.out_device_at !== null) return { kind: 'out', at: card.out_device_at, queued: card.outQueued };
  if (card.review_status === 'held') return { kind: 'being-checked', at: card.device_at };
  return {
    kind: 'in',
    at: card.device_at,
    metres: Math.round(card.distance_m ?? 0),
    accuracy: Math.round(card.accuracy_m ?? 0),
    queued: card.queued,
    pinned: card.distance_m !== null,
  };
}

/** The site lead's part, for the site lead only; retired spots drop out. */
export function siteLeadOf(overview: ContractOverview): SiteLead | undefined {
  const lead = overview.site_lead;
  if (lead === null) return undefined;
  return {
    pin: lead.pin_status,
    captureFailed: lead.capture_failed,
    spots: lead.spots.flatMap((spot) =>
      spot.status === 'retired'
        ? []
        : [
            {
              spotId: spot.spot_id,
              name: spot.name,
              status: spot.status,
              reason: spot.reason,
              referenceWaiting: spot.reference_waiting,
              referenceRejectedReason: spot.reference_rejected_reason,
            },
          ],
    ),
  };
}

/** P2's contract with the site record laid over it. */
export function withSiteRecord(contract: WorkerContract, overview: PhoneOverview): WorkerContract {
  const open = openCheckIn(overview);
  return {
    ...contract,
    slab: slabOf(overview),
    today: todayOf(overview),
    photosOnPhone: overview.photosOnPhone,
    spotsLeft: open ? spotsLeft(overview).map((spot) => ({ spotId: spot.spot_id, name: spot.name })) : [],
    siteLead: siteLeadOf(overview),
  };
}
