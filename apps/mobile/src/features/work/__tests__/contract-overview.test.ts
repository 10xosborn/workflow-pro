import { describe, expect, it } from '@jest/globals';

import { contractOverviewSchema, slabOf, todayOf, withSiteRecord, type ContractOverview } from '../contract-overview';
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
