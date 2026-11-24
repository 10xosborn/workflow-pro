import { describe, expect, it } from '@jest/globals';

import { blockedOutcome, checkInArgs, checkOutArgs, clockMinutesOut, fixWindowMs, freshReadings, outcomeOf, pinMarkOf, type Reading } from '../check-in-flow';
import { contractOverviewSchema, type ContractOverview } from '../contract-overview';

const pin = { lat: 5.5345, lng: -0.4168 };
// A point a known distance north of the pin: a thousandth of a degree of latitude is 111.2 m.
const north = (metres: number, accuracy: number, mocked: boolean | null = false): Reading => ({
  lat: pin.lat + metres / 111_195.08,
  lng: pin.lng,
  accuracy,
  mocked,
  at: Date.parse('2026-11-23T07:12:00Z'),
});

const base = {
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
    pin: { status: 'confirmed', version: 1, method: 'gps', ...pin },
    geofence_m: 50,
    accuracy_threshold_m: 30,
    lenient_week: false,
    lenient_label_geofence_m: 150,
    lenient_label_accuracy_m: 50,
  },
  spots: [],
  site_lead: null,
};
const overview = (changes: Record<string, unknown> = {}): ContractOverview => contractOverviewSchema.parse({ ...base, ...changes });
const rules = (changes: Record<string, unknown> = {}) => overview({ rules: { ...base.rules, ...changes } }).rules;

describe('the check-in on the phone', () => {
  it('waits while the fix improves, then counts a good one inside the confirmed ring', () => {
    expect(outcomeOf(rules(), null, 2_000)).toEqual({ kind: 'improving' });
    expect(outcomeOf(rules(), north(18, 45), 5_000)).toMatchObject({ kind: 'improving', fix: { accuracy: 45 } });
    expect(outcomeOf(rules(), north(18, 6), 9_000)).toEqual({ kind: 'ready', fix: { metres: 18, bearing: expect.any(Number), accuracy: 6 } });
  });

  it('after 30 seconds: no location at all, or only a poor one', () => {
    expect(outcomeOf(rules(), null, fixWindowMs)).toEqual({ kind: 'no-location' });
    expect(outcomeOf(rules(), north(18, 60), fixWindowMs)).toMatchObject({ kind: 'poor-accuracy', fix: { accuracy: 60 } });
  });

  it('outside the confirmed ring, or with a test location, it can only be checked in anyway', () => {
    expect(outcomeOf(rules(), north(140, 6), 9_000)).toMatchObject({ kind: 'outside', fix: { metres: 140 } });
    expect(outcomeOf(rules(), north(18, 6, true), 9_000)).toEqual({ kind: 'test-location' });
  });

  it("a phone that can't say whether a location is a test one isn't called mock-checked", () => {
    expect(outcomeOf(rules(), north(18, 6, null), 9_000)).toMatchObject({ kind: 'ready' });
  });

  it('a proposed pin, or no pin yet, holds nothing for distance', () => {
    expect(outcomeOf(rules({ pin: { ...base.rules.pin, status: 'proposed' } }), north(140, 6), 9_000)).toMatchObject({ kind: 'ready', fix: { metres: 140 } });
    expect(outcomeOf(rules({ pin: null }), north(140, 6), 9_000)).toEqual({ kind: 'ready', fix: { metres: 0, bearing: 0, accuracy: 6 } });
  });

  it('in the lenient first week, distance and accuracy hold nothing, but a test location still does', () => {
    const lenient = rules({ lenient_week: true });
    expect(outcomeOf(lenient, north(140, 6), 9_000)).toMatchObject({ kind: 'ready' });
    expect(outcomeOf(lenient, north(18, 60), fixWindowMs)).toMatchObject({ kind: 'ready' });
    expect(outcomeOf(lenient, north(18, 6, true), 9_000)).toEqual({ kind: 'test-location' });
  });

  it('draws the pin as it stands: confirmed, proposed with a dashed ring, or placed by hand', () => {
    expect(pinMarkOf(rules())).toMatchObject({ kind: 'confirmed', ringMetres: 50, latitude: pin.lat });
    expect(pinMarkOf(rules({ pin: { ...base.rules.pin, status: 'proposed' } }))).toMatchObject({ kind: 'proposed' });
    expect(pinMarkOf(rules({ pin: { ...base.rules.pin, method: 'map' }, geofence_m: 75 }))).toMatchObject({ kind: 'by-hand', ringMetres: 75 });
    expect(pinMarkOf(rules({ pin: null }))).toEqual({ kind: 'none' });
  });

  it("refuses before measuring: before the first day, with consent off, or once checked in", () => {
    expect(blockedOutcome(overview({ today: '2026-11-21' }))).toEqual({ kind: 'not-started', on: '2026-11-23' });
    expect(blockedOutcome(overview({ consents: { location: false, photos: true } }))).toEqual({ kind: 'consent-off' });
    const open = {
      id: 'ci-1',
      device_at: '2026-11-23T07:12:00+00:00',
      received_at: '2026-11-23T07:12:03+00:00',
      ghana_date: '2026-11-23',
      accuracy_m: 6,
      distance_m: 18,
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
    expect(blockedOutcome(overview({ check_in: open }))).toEqual({ kind: 'already-in', at: '2026-11-23T07:12:00+00:00' });
    expect(blockedOutcome(overview())).toBeUndefined();
  });

  it('gives the clock row past 2 minutes, by the last anchor', () => {
    const anchor = (deviceAt: string) => ({ serverAt: '2026-11-23T07:00:00.000Z', deviceAt, uptimeMs: 1 });
    expect(clockMinutesOut(anchor('2026-11-23T07:01:00.000Z'))).toBeUndefined();
    expect(clockMinutesOut(anchor('2026-11-23T06:56:00.000Z'))).toBe(4);
    expect(clockMinutesOut(anchor('2026-11-23T07:25:00.000Z'))).toBe(25);
    expect(clockMinutesOut(null)).toBeUndefined();
  });

  it('saves the capture as record_check_in takes it, the upload times to come', () => {
    const args = checkInArgs({
      id: 'ci-1',
      contractId: 'contract-1',
      reading: { ...north(18, 6.04), mocked: null },
      capturedAt: new Date('2026-11-23T07:12:01Z'),
      uptimeMs: 50_000_000.6,
      anchor: { serverAt: '2026-11-23T07:00:00.000Z', deviceAt: '2026-11-23T07:00:00.500Z', uptimeMs: 49_280_000 },
      deviceModel: 'itel A70',
    });
    expect(args).toMatchObject({
      p_id: 'ci-1',
      p_contract_id: 'contract-1',
      p_device_at: '2026-11-23T07:12:01.000Z',
      p_fix_at: '2026-11-23T07:12:00.000Z',
      p_accuracy_m: 6,
      p_mocked: null,
      p_uptime_ms_capture: 50_000_001,
      p_anchor_server_at: '2026-11-23T07:00:00.000Z',
      p_anchor_device_at: '2026-11-23T07:00:00.500Z',
      p_anchor_uptime_ms: 49_280_000,
      p_device_model: 'itel A70',
    });
    expect(args).not.toHaveProperty('p_device_at_upload');
    expect(checkOutArgs('ci-1', 'co-1', new Date('2026-11-23T16:30:00Z'))).toEqual({ p_id: 'ci-1', p_command_id: 'co-1', p_device_at: '2026-11-23T16:30:00.000Z' });
  });
});

describe('the readings worth keeping (the review of 24 Nov 2026)', () => {
  const reading = (at: number, accuracy: number) => ({ lat: 5.5345, lng: -0.4168, accuracy, mocked: null, at });

  it('drops a kept fix more than a minute older than the newest, however accurate', () => {
    const old = reading(Date.parse('2026-11-23T05:00:00Z'), 3);
    const fresh = reading(Date.parse('2026-11-23T07:12:00Z'), 9);
    expect(freshReadings([old, fresh])).toEqual({ readings: [fresh], best: fresh });
  });

  it('keeps a lone reading, since there is nothing to compare it with', () => {
    const only = reading(Date.parse('2026-11-23T05:00:00Z'), 3);
    expect(freshReadings([only])).toEqual({ readings: [only], best: only });
  });

  // The second review of 24 Nov 2026.
  it('keeps fixes timed by two clocks five minutes apart, each keeping the others of its clock', () => {
    const at = Date.parse('2026-11-23T07:12:00Z');
    const arrived = [reading(at - 300_000, 8), reading(at, 9), reading(at - 299_000, 7), reading(at + 1_000, 10), reading(at - 298_000, 11)];
    expect(freshReadings(arrived).readings).toEqual(arrived);
    expect(freshReadings(arrived).best?.accuracy).toBe(7);
  });

  it('lets a fix stamped in the future push none of the others out', () => {
    const at = Date.parse('2026-11-23T07:12:00Z');
    const first = reading(at, 9);
    const ahead = reading(at + 3_600_000, 12);
    const next = reading(at + 2_000, 6);
    expect(freshReadings([first, ahead, next]).readings).toEqual([first, ahead, next]);
  });

  it('drops the kept fix that arrived first even when a later one came in out of order', () => {
    const at = Date.parse('2026-11-23T07:12:00Z');
    const live = reading(at, 9);
    const kept = reading(at - 600_000, 3);
    const after = reading(at + 1_000, 8);
    expect(freshReadings([live, kept, after]).readings).toEqual([live, after]);
  });
});
