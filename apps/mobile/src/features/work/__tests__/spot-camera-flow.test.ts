import { describe, expect, it } from '@jest/globals';

import type { QueuedCommand } from '@/features/outbox/outbox';

import { contractOverviewSchema, onPhone, spotsLeft, type ContractOverview } from '../contract-overview';
import { cameraBlock, nextSpot, overlayOf, photoArgs, resizeFor } from '../spot-camera-flow';

// Kofi on Monday 23 November, checked in at 07:12 with two live spots: Front wall, with its
// reference and his own photo of Friday since it, and Back wall, with only its reference.
const checkIn = {
  id: 'check-in-1',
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
const base = {
  contract: {
    id: 'contract-1',
    project_id: 'project-1',
    project_name: 'House at Kasoa',
    status: 'active',
    start_date: '2026-11-16',
    working_days: 31,
    hours_start: '07:00:00',
    hours_end: '16:00:00',
    is_site_lead: false,
  },
  today: '2026-11-23',
  works_today: true,
  next_working_day: '2026-11-24',
  check_in: checkIn,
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
    {
      spot_id: 'front',
      name: 'Front wall',
      reference: { photo_id: 'ref-front', path: 'contract-0/ref-front.jpg', valid_from: '2026-11-16T09:00:00+00:00' },
      overlay: { photo_id: 'friday', path: 'contract-1/friday.jpg' },
      taken_today: false,
    },
    { spot_id: 'back', name: 'Back wall', reference: { photo_id: 'ref-back', path: 'contract-0/ref-back.jpg', valid_from: null }, overlay: null, taken_today: false },
  ],
  site_lead: null,
};
const overview = (changes: Record<string, unknown> = {}): ContractOverview => contractOverviewSchema.parse({ ...base, ...changes });
const morning = Date.parse('2026-11-23T08:00:00Z');

const waitingPhoto = (id: string, spotId: string, deviceAt: string): QueuedCommand => ({
  id,
  userId: 'worker-1',
  kind: 'photo',
  createdAt: Date.parse(deviceAt),
  expiresAt: Date.parse(deviceAt) + 14 * 86_400_000,
  args: { p_id: id, p_check_in_id: 'check-in-1', p_spot_id: spotId, p_device_at: deviceAt },
  needs: 'check-in-1',
  file: `file:///photos/${id}.jpg`,
  stage: 'begin',
  attempts: 0,
  nextAttemptAt: 0,
});

describe('the spot camera on the phone', () => {
  it('takes photos only during an open check-in, with photo consent, of a live spot', () => {
    const seen = (changes: Record<string, unknown>) => onPhone(overview(changes), [], morning);
    expect(cameraBlock(seen({}), 'front')).toBeUndefined();
    expect(cameraBlock(seen({ consents: { location: true, photos: false } }), 'front')).toBe('consent-off');
    expect(cameraBlock(seen({}), 'gone')).toBe('spot-gone');
    expect(cameraBlock(seen({ check_in: null }), 'front')).toBe('check-in-first');
    const out = { ...checkIn, out_kind: 'manual', out_device_at: '2026-11-23T07:50:00+00:00' };
    expect(cameraBlock(seen({ check_in: out }), 'front')).toBe('check-in-ended');
    // Yesterday's check-out says nothing about today: check in first.
    expect(cameraBlock(seen({ check_in: { ...out, ghana_date: '2026-11-20' } }), 'front')).toBe('check-in-first');
  });

  it("lines up with the worker's own last photo since the reference, the newest on the phone first", () => {
    const seen = onPhone(overview(), [], morning);
    expect(overlayOf(seen, 'front', [])).toEqual({ kind: 'last-photo', photoId: 'friday', path: 'contract-1/friday.jpg' });
    expect(overlayOf(seen, 'back', [])).toEqual({ kind: 'approved', photoId: 'ref-back', path: 'contract-0/ref-back.jpg' });
    const onTheDevice = [waitingPhoto('ph-1', 'front', '2026-11-20T10:00:00.000Z'), waitingPhoto('ph-2', 'front', '2026-11-23T07:40:00.000Z')];
    expect(overlayOf(seen, 'front', onTheDevice)).toEqual({ kind: 'last-photo', photoId: 'ph-2', path: null, file: 'file:///photos/ph-2.jpg' });
    // One taken before the current reference doesn't line up with today's view.
    expect(overlayOf(seen, 'front', [waitingPhoto('ph-0', 'front', '2026-11-13T10:00:00.000Z')])).toMatchObject({ photoId: 'friday' });
    expect(overlayOf(seen, 'gone', onTheDevice)).toEqual({ kind: 'none' });
  });

  it('keeps photos at 1600 px on the long edge, and never enlarges one', () => {
    expect(resizeFor(4000, 3000)).toEqual({ width: 1600 });
    expect(resizeFor(3000, 4000)).toEqual({ height: 1600 });
    expect(resizeFor(1200, 1600)).toBeNull();
  });

  it('saves what begin_photo takes, with a one-line caption or none', () => {
    const capture = {
      id: 'ph-1',
      checkInId: 'check-in-1',
      spotId: 'front',
      capturedAt: new Date('2026-11-23T07:40:00Z'),
      uptimeMs: 50_000_000.4,
      anchor: { serverAt: '2026-11-23T07:12:00.000Z', deviceAt: '2026-11-23T07:12:00.000Z', uptimeMs: 48_000_000 },
      bytes: 183_204,
      sha256: 'a'.repeat(64),
      width: 1200,
      height: 1600,
      caption: '  Second course\n laid  ',
    };
    expect(photoArgs(capture)).toEqual({
      p_id: 'ph-1',
      p_check_in_id: 'check-in-1',
      p_spot_id: 'front',
      p_device_at: '2026-11-23T07:40:00.000Z',
      p_uptime_ms_capture: 50_000_000,
      p_anchor_server_at: '2026-11-23T07:12:00.000Z',
      p_anchor_device_at: '2026-11-23T07:12:00.000Z',
      p_anchor_uptime_ms: 48_000_000,
      p_bytes: 183_204,
      p_sha256: 'a'.repeat(64),
      p_width: 1200,
      p_height: 1600,
      p_caption: 'Second course laid',
    });
    expect(photoArgs({ ...capture, caption: '   ' }).p_caption).toBeNull();
  });

  it('counts a photo still on the phone as taken today, and moves on to the next spot', () => {
    const seen = onPhone(overview(), [waitingPhoto('ph-2', 'front', '2026-11-23T07:40:00.000Z')], morning);
    expect(spotsLeft(seen).map((spot) => spot.spot_id)).toEqual(['back']);
    expect(nextSpot(onPhone(overview(), [], morning), 'front')).toEqual({ spotId: 'back', name: 'Back wall' });
    expect(nextSpot(seen, 'back')).toBeUndefined();
    // Yesterday's photo still waiting doesn't count for today.
    expect(spotsLeft(onPhone(overview(), [waitingPhoto('ph-1', 'front', '2026-11-20T10:00:00.000Z')], morning))).toHaveLength(2);
  });
});
