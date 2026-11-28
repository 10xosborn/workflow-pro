import { describe, expect, it } from '@jest/globals';

import type { QueuedCommand } from '@/features/outbox/outbox';

import { contractOverviewSchema, onPhone, slabOf, todayOf, withSiteRecord, type ContractOverview } from '../contract-overview';
import { engagementContract, type Engagement } from '../my-work';

// contract_overview()'s answer for Kofi on Monday 23 November, before he checks in, as the database gives it.
const monday = {
  contract: {
    id: 'contract-1',
    project_id: 'project-1',
    project_name: 'House at Kasoa',
    status: 'active',
    start_date: '2026-11-23',
    working_days: 31,
    hours_start: '07:00:00',
    hours_end: '16:00:00',
    is_site_lead: false,
  },
  today: '2026-11-23',
  works_today: true,
  next_working_day: '2026-11-24',
  check_in: null,
  consents: { location: true, photos: true },
  rules: {
    pin: { status: 'confirmed', version: 1, method: 'gps', lat: 5.5345, lng: -0.4168 },
    geofence_m: 50,
    accuracy_threshold_m: 30,
    lenient_week: false,
    lenient_label_geofence_m: 150,
    lenient_label_accuracy_m: 50,
  },
  spots: [
    { spot_id: 'spot-1', name: 'Front wall', reference: { photo_id: 'ref-1', path: 'projects/p/spots/s/ref-1.jpg', valid_from: '2026-11-23T07:20:00+00:00' }, overlay: null, taken_today: false },
    { spot_id: 'spot-2', name: 'Back wall', reference: null, overlay: null, taken_today: false },
  ],
  site_lead: null,
};

const checkIn = {
  id: 'check-in-1',
  device_at: '2026-11-23T07:12:00+00:00',
  received_at: '2026-11-23T07:12:03+00:00',
  ghana_date: '2026-11-23',
  accuracy_m: 6,
  distance_m: 18.4,
  pin_status: 'confirmed',
  pin_method: 'gps',
  passed: true,
  review_status: 'none',
  photo_window_ends_at: '2026-11-23T16:00:00+00:00',
  out_kind: null,
  out_device_at: null,
  notices: [],
  clock_minutes_out: null,
};

const overview = (changes: Record<string, unknown> = {}): ContractOverview => contractOverviewSchema.parse({ ...monday, ...changes });
const at = (iso: string) => new Date(iso);

describe('the active contract from contract_overview()', () => {
  it("reads the database's answer", () => {
    expect(() => contractOverviewSchema.parse({ ...monday, check_in: checkIn })).not.toThrow();
    expect(() => contractOverviewSchema.parse({ ...monday, today: 'Monday' })).toThrow();
  });

  it('before the start date, the slab says when work starts', () => {
    expect(slabOf(overview({ today: '2026-11-21', works_today: false }))).toEqual({ kind: 'starts', on: '2026-11-23T12:00:00Z' });
  });

  it("on a working day with no check-in: 'Not checked in today', and today's block gives the start time", () => {
    expect(slabOf(overview())).toEqual({ kind: 'not-checked-in' });
    expect(todayOf(overview())).toEqual({ kind: 'not-in', startsAt: '2026-11-23T07:00:00.000Z' });
  });

  it('checked in: the spots photographed and the next to take, then just the count once all are done', () => {
    const open = overview({ check_in: checkIn, spots: [{ ...monday.spots[0], taken_today: true }, monday.spots[1]] });
    expect(slabOf(open)).toEqual({
      kind: 'photos-to-take',
      checkedInAt: '2026-11-23T07:12:00+00:00',
      done: 1,
      total: 2,
      nextSpot: 'Back wall',
      nextSpotId: 'spot-2',
    });
    const done = overview({ check_in: checkIn, spots: monday.spots.map((spot) => ({ ...spot, taken_today: true })) });
    expect(slabOf(done)).toEqual({ kind: 'checked-in', at: '2026-11-23T07:12:00+00:00', done: 2, total: 2 });
    expect(todayOf(open)).toEqual({ kind: 'in', at: '2026-11-23T07:12:00+00:00', metres: 18, accuracy: 6, pinned: true });
  });

  it('a held check-in says only that it is being checked', () => {
    expect(todayOf(overview({ check_in: { ...checkIn, passed: false, review_status: 'held' } }))).toEqual({ kind: 'being-checked', at: '2026-11-23T07:12:00+00:00' });
  });

  it('a check-in with no pin to measure from gives its accuracy only', () => {
    expect(todayOf(overview({ check_in: { ...checkIn, distance_m: null, pin_status: null, pin_method: null } }))).toMatchObject({ kind: 'in', pinned: false });
  });

  it('checked out today: when; on a day off: the next working day', () => {
    const out = overview({ check_in: { ...checkIn, out_kind: 'manual', out_device_at: '2026-11-23T16:30:00+00:00' } });
    expect(slabOf(out)).toEqual({ kind: 'checked-out', at: '2026-11-23T16:30:00+00:00' });
    expect(todayOf(out)).toEqual({ kind: 'out', at: '2026-11-23T16:30:00+00:00' });
    const saturday = overview({ today: '2026-11-28', works_today: false, next_working_day: '2026-11-30' });
    expect(slabOf(saturday)).toEqual({ kind: 'next-day', on: '2026-11-30T12:00:00Z' });
    expect(todayOf(saturday)).toBeUndefined();
  });

  it('lays the site record over the terms, listing the spots still to photograph only while checked in', () => {
    const engagement: Engagement = {
      contractId: 'contract-1',
      projectId: 'project-1',
      pilot: true,
      projectName: 'House at Kasoa',
      area: null,
      clientName: 'Akosua Mensah',
      trade: 'mason',
      pay: { basis: 'weekly', pesewas: 45000 },
      days: ['mon', 'tue', 'wed', 'thu', 'fri'],
      start: '07:00',
      end: '16:00',
      startDate: '2026-11-23',
    };
    const now = at('2026-11-23T09:00:00Z');
    const before = withSiteRecord(engagementContract(engagement, now), overview());
    expect(before.spotsLeft).toEqual([]);
    expect(before.terms?.projectName).toBe('House at Kasoa');
    const after = withSiteRecord(engagementContract(engagement, now), overview({ check_in: checkIn }));
    expect(after.spotsLeft.map((spot) => spot.name)).toEqual(['Front wall', 'Back wall']);
  });
});

// What the outbox holds for Kofi: a check-in taken offline at 07:12, and its check-out at 15:30.
const queuedCheckIn = (id: string, deviceAt: string): QueuedCommand => ({
  id,
  userId: 'worker-1',
  kind: 'check_in',
  createdAt: Date.parse(deviceAt),
  expiresAt: Date.parse(deviceAt) + 14 * 86_400_000,
  // 18 m north of the pin, a thousandth of a degree of latitude being 111.2 m.
  args: { p_id: id, p_contract_id: 'contract-1', p_device_at: deviceAt, p_lat: 5.5345 + 18 / 111_195.08, p_lng: -0.4168, p_accuracy_m: 6 },
  needs: null,
  attempts: 0,
  nextAttemptAt: 0,
});
const queuedCheckOut = (checkInId: string, deviceAt: string): QueuedCommand => ({
  ...queuedCheckIn('check-out-1', deviceAt),
  kind: 'check_out',
  args: { p_id: checkInId, p_command_id: 'check-out-1', p_device_at: deviceAt },
  needs: checkInId,
});
const morning = Date.parse('2026-11-23T08:00:00Z');

describe('the contract as the phone sees it', () => {
  it('shows a check-in still on the phone as checked in, saved on the phone', () => {
    const seen = onPhone(overview(), [queuedCheckIn('ci-1', '2026-11-23T07:12:00.000Z')], morning);
    expect(seen.check_in).toMatchObject({ id: 'ci-1', ghana_date: '2026-11-23', photo_window_ends_at: '2026-11-23T16:00:00.000Z', queued: true });
    expect(slabOf(seen)).toMatchObject({ kind: 'photos-to-take', checkedInAt: '2026-11-23T07:12:00.000Z', nextSpot: 'Front wall' });
    expect(todayOf(seen)).toEqual({ kind: 'in', at: '2026-11-23T07:12:00.000Z', metres: 18, accuracy: 6, queued: true, pinned: true });
  });

  it("lays a check-out still on the phone over the server's check-in", () => {
    const seen = onPhone(overview({ check_in: checkIn }), [queuedCheckOut('check-in-1', '2026-11-23T15:30:00.000Z')], Date.parse('2026-11-23T15:31:00Z'));
    expect(todayOf(seen)).toEqual({ kind: 'out', at: '2026-11-23T15:30:00.000Z', queued: true });
    expect(slabOf(seen)).toEqual({ kind: 'checked-out', at: '2026-11-23T15:30:00.000Z' });
  });

  it("a check-out captured after the window's end finds the automatic one there first", () => {
    const seen = onPhone(overview({ check_in: checkIn }), [queuedCheckOut('check-in-1', '2026-11-23T16:20:00.000Z')], Date.parse('2026-11-23T16:21:00Z'));
    expect(seen.check_in).toMatchObject({ out_kind: 'auto_end_of_hours', out_device_at: '2026-11-23T16:00:00+00:00', outQueued: true });
  });

  it('a check-in past its window counts as checked out at its end, before the server closes it', () => {
    const seen = onPhone(overview({ check_in: checkIn }), [], Date.parse('2026-11-23T16:05:00Z'));
    expect(seen.check_in).toMatchObject({ out_kind: 'auto_end_of_hours', out_device_at: '2026-11-23T16:00:00+00:00' });
    expect(slabOf(seen)).toEqual({ kind: 'checked-out', at: '2026-11-23T16:00:00+00:00' });
  });

  it('keeps the newer of the two: a check-in still on the phone after the recorded one replaces it, an older one does not', () => {
    const closed = { ...checkIn, out_kind: 'manual', out_device_at: '2026-11-23T10:00:00+00:00' };
    expect(onPhone(overview({ check_in: closed }), [queuedCheckIn('ci-2', '2026-11-23T11:00:00.000Z')], morning).check_in?.id).toBe('ci-2');
    expect(onPhone(overview({ check_in: closed }), [queuedCheckIn('ci-0', '2026-11-23T06:00:00.000Z')], morning).check_in?.id).toBe('check-in-1');
  });

  it("leaves other contracts' commands alone, and a resend of the recorded check-in", () => {
    const elsewhere = { ...queuedCheckIn('ci-9', '2026-11-23T07:30:00.000Z'), args: { ...queuedCheckIn('ci-9', '2026-11-23T07:30:00.000Z').args, p_contract_id: 'contract-2' } };
    expect(onPhone(overview(), [elsewhere], morning).check_in).toBeNull();
    const resent = onPhone(overview({ check_in: checkIn }), [queuedCheckIn('check-in-1', '2026-11-23T07:12:00.000Z')], morning).check_in;
    expect(resent).toMatchObject({ id: 'check-in-1' });
    expect(resent).not.toHaveProperty('queued');
  });

  // FINDING-011 (/design-review, 2026-11-28): a photo taken offline counted, with nothing on the
  // contract saying it hadn't reached the client.
  it("counts today's photos still on the phone, and the contract says they're saved there", () => {
    const photo = (id: string, spotId: string, deviceAt: string): QueuedCommand => ({
      ...queuedCheckIn(id, deviceAt),
      kind: 'photo',
      args: { p_id: id, p_spot_id: spotId, p_device_at: deviceAt },
      needs: 'check-in-1',
      file: `file:///photos/${id}.jpg`,
    });
    const waiting = [
      photo('ph-1', 'spot-1', '2026-11-23T07:30:00.000Z'),
      // Not today's, and not one of this contract's spots: neither is counted.
      photo('ph-0', 'spot-2', '2026-11-20T09:00:00.000Z'),
      photo('ph-9', 'spot-elsewhere', '2026-11-23T07:35:00.000Z'),
    ];
    const seen = onPhone(overview({ check_in: checkIn }), waiting, morning);
    expect(seen.spots.map((spot) => spot.taken_today)).toEqual([true, false]);
    expect(seen.photosOnPhone).toBe(1);

    const engagement: Engagement = {
      contractId: 'contract-1',
      projectId: 'project-1',
      pilot: true,
      projectName: 'House at Kasoa',
      area: null,
      clientName: 'Akosua Mensah',
      trade: 'mason',
      pay: { basis: 'weekly', pesewas: 45000 },
      days: ['mon', 'tue', 'wed', 'thu', 'fri'],
      start: '07:00',
      end: '16:00',
      startDate: '2026-11-23',
    };
    expect(withSiteRecord(engagementContract(engagement, new Date(morning)), seen).photosOnPhone).toBe(1);
    expect(onPhone(overview({ check_in: checkIn }), [], morning).photosOnPhone).toBe(0);
  });
});

describe('the kept contract on a new day, offline (the review of 24 Nov 2026)', () => {
  // Read on Monday after checking out at 16:30, then opened on Tuesday at 07:00 with no signal.
  const monday = overview({ check_in: { ...checkIn, out_kind: 'manual', out_device_at: '2026-11-23T16:30:00+00:00' } });
  const readAt = Date.parse('2026-11-23T16:35:00Z');
  const tuesdayMorning = Date.parse('2026-11-24T07:00:00Z');

  it("moves on to the phone's day and offers today's check-in", () => {
    const seen = onPhone(monday, [], tuesdayMorning, { readAt });
    expect({ today: seen.today, worksToday: seen.works_today, checkIn: seen.check_in }).toEqual({ today: '2026-11-24', worksToday: true, checkIn: null });
    expect(slabOf(seen)).toEqual({ kind: 'not-checked-in' });
  });

  it("puts a wrong phone clock right with the anchor before deciding the day", () => {
    // The phone's clock says Monday 23:30, but the anchor shows it 8 hours behind the server. It
    // read the overview at 08:30 by its clock, 16:30 by the server's.
    const behind = { serverAt: '2026-11-23T12:00:00Z', deviceAt: '2026-11-23T04:00:00Z', uptimeMs: 1000 };
    const readBehind = Date.parse('2026-11-23T08:30:00Z');
    expect(onPhone(monday, [], Date.parse('2026-11-23T23:30:00Z'), { anchor: behind, readAt: readBehind }).today).toBe('2026-11-24');
    expect(onPhone(monday, [], Date.parse('2026-11-23T23:30:00Z'), { readAt: readBehind }).today).toBe('2026-11-23');
  });

  it('on a day the contract doesn\'t work, gives the next one it does', () => {
    const saturday = onPhone(monday, [], Date.parse('2026-11-28T09:00:00Z'), { readAt });
    expect({ worksToday: saturday.works_today, next: saturday.next_working_day }).toEqual({ worksToday: false, next: '2026-11-30' });
    expect(slabOf(saturday)).toEqual({ kind: 'next-day', on: '2026-11-30T12:00:00Z' });
  });

  it("forgets the spots photographed on the day it was read", () => {
    const read = overview({ spots: monday.spots.map((spot) => ({ ...spot, taken_today: true })) });
    expect(onPhone(read, [], tuesdayMorning, { readAt }).spots.every((spot) => !spot.taken_today)).toBe(true);
  });
});

describe('the kept contract after the second review of 24 Nov 2026', () => {
  const monday = overview({ check_in: { ...checkIn, out_kind: 'manual', out_device_at: '2026-11-23T16:30:00+00:00' } });

  it("keeps the server's day for an overview read today, whatever the phone's clock says", () => {
    // The phone's clock runs 20 minutes fast with no anchor: it reads the overview at 00:05 on
    // Tuesday by its clock, 23:45 on Monday by the server's, which still calls it Monday.
    const seen = onPhone(monday, [], Date.parse('2026-11-24T00:06:00Z'), { readAt: Date.parse('2026-11-24T00:05:00Z') });
    expect(seen.today).toBe('2026-11-23');
    expect(slabOf(seen)).toEqual({ kind: 'checked-out', at: '2026-11-23T16:30:00+00:00' });
  });

  it('offers no check-in on a new day for a contract that has ended', () => {
    const ended = { ...monday, contract: { ...monday.contract, status: 'completed' } };
    const seen = onPhone(ended, [], Date.parse('2026-11-24T07:00:00Z'), { readAt: Date.parse('2026-11-23T16:35:00Z') });
    expect({ worksToday: seen.works_today, next: seen.next_working_day }).toEqual({ worksToday: false, next: null });
  });
});
