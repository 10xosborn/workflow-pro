// The check-in's logic on the phone (PLAN.md sections 9.2 and 14; P3 build sheet, step 6): what the
// screen shows from the contract's rules and the best location reading so far, and what it saves to
// send. The phone only predicts; record_check_in judges again when the check-in arrives.
import { bearingDegrees, distanceMetres, type LatLng } from '@workflow-pro/shared';

import type { Fix, PinMark } from '@/components/SettingOut';
import { anchorArgs, type Anchor } from '@/features/outbox/anchor';

import type { Outcome } from './check-in';
import { openCheckIn, type ContractOverview } from './contract-overview';

/** One location reading: where, how accurate, whether the phone called it a test location (null when it can't say), and the fix's own time. */
export type Reading = LatLng & { accuracy: number; mocked: boolean | null; at: number };

/** How long the phone looks for a good fix before it says what it found (section 9.2). */
export const fixWindowMs = 30_000;

// A fix the phone kept from earlier, its last known place, can arrive first, and it may be its most
// accurate. It goes once every reading that arrived after it is more than this much newer. The fixes
// are compared with each other, on the location's own clock, so a phone whose clock is wrong (which
// the check-in already deals with) still keeps its readings; and since one source's fixes keep each
// other, fixes timed by two clocks, or one stamped in the future, push none of the others out.
export const staleFixMs = 60_000;

/** The readings worth keeping, in the order they arrived, and the most accurate of them. */
export function freshReadings(readings: readonly Reading[]): { readings: Reading[]; best: Reading | null } {
  const kept = readings.filter((reading, index) => {
    const later = readings.slice(index + 1);
    return later.length === 0 || !later.every((next) => next.at - reading.at > staleFixMs);
  });
  const best = kept.reduce<Reading | null>((chosen, reading) => (chosen === null || reading.accuracy < chosen.accuracy ? reading : chosen), null);
  return { readings: kept, best };
}

/** Where the phone's look for its location has got to (use-location-sampling.ts). */
export type Sampling =
  /** Asking the phone for its location permission. */
  | { phase: 'asking' }
  | { phase: 'denied' }
  /** Allowed, but only an approximate location (Android 12+, iOS 14+). */
  | { phase: 'approximate' }
  /** `readings`: every reading so far, oldest first, as the pin capture needs them. */
  | { phase: 'sampling'; best: Reading | null; readings: Reading[]; elapsedMs: number }
  /** The time is up; `best` is the most accurate reading, if any came. */
  | { phase: 'done'; best: Reading | null; readings: Reading[] };

type Rules = ContractOverview['rules'];

/** The pin as the drawing shows it: its ring dashed while proposed, wider when placed by hand. */
export function pinMarkOf(rules: Rules): PinMark & { latitude?: number; longitude?: number } {
  const pin = rules.pin;
  if (pin === null) return { kind: 'none' };
  const place = { latitude: pin.lat, longitude: pin.lng };
  if (pin.status === 'proposed') return { kind: 'proposed', ringMetres: rules.geofence_m, label: '', ...place };
  if (pin.method !== 'gps') return { kind: 'by-hand', ringMetres: rules.geofence_m, ...place };
  return { kind: 'confirmed', ringMetres: rules.geofence_m, ...place };
}

/** Where the reading is from the pin, for the drawing and the sentence; with no pin, just its accuracy. */
export function fixOf(rules: Rules, reading: Reading): Fix {
  const accuracy = Math.round(reading.accuracy);
  if (rules.pin === null) return { metres: 0, bearing: 0, accuracy };
  const pin = { lat: rules.pin.lat, lng: rules.pin.lng };
  return { metres: Math.round(distanceMetres(pin, reading)), bearing: bearingDegrees(pin, reading), accuracy };
}

/**
 * The row before any reading: the contract's first day ahead, a check-in already open, or location
 * consent off. A worker already checked in needs to hear that first, whatever else has changed.
 * Undefined when the phone may look for its location.
 */
export function blockedOutcome(overview: ContractOverview): Outcome | undefined {
  if (overview.today < overview.contract.start_date) return { kind: 'not-started', on: overview.contract.start_date };
  const open = openCheckIn(overview);
  if (open) return { kind: 'already-in', at: open.device_at };
  if (!overview.consents.location) return { kind: 'consent-off' };
  return undefined;
}

/**
 * Section 14's rows from the best reading so far. "Check in" waits while the accuracy is worse
 * than the project's limit, for up to 30 seconds; then a poor fix offers "Try again" and checking in
 * anyway. A test location, or a good fix outside a confirmed pin's ring, is checked in anyway or
 * not at all. In the lenient first week distance and accuracy hold nothing (P3-2), so either counts.
 */
export function outcomeOf(rules: Rules, best: Reading | null, elapsedMs: number): Outcome {
  const searching = elapsedMs < fixWindowMs;
  if (best === null) return searching ? { kind: 'improving' } : { kind: 'no-location' };
  if (best.mocked === true) return { kind: 'test-location' };
  const fix = fixOf(rules, best);
  if (best.accuracy > rules.accuracy_threshold_m) {
    if (searching) return { kind: 'improving', fix };
    return rules.lenient_week ? { kind: 'ready', fix } : { kind: 'poor-accuracy', fix };
  }
  if (rules.pin?.status === 'confirmed' && !rules.lenient_week && fix.metres > rules.geofence_m) return { kind: 'outside', fix };
  return { kind: 'ready', fix };
}

/** The row while the phone looks for its location, or once it has stopped looking. */
export function outcomeOfSampling(rules: Rules, sampling: Sampling): Outcome {
  switch (sampling.phase) {
    case 'asking':
      return { kind: 'improving' };
    case 'denied':
      return { kind: 'permission-off' };
    case 'approximate':
      return { kind: 'approximate' };
    case 'sampling':
      return outcomeOf(rules, sampling.best, sampling.elapsedMs);
    case 'done':
      return outcomeOf(rules, sampling.best, fixWindowMs);
  }
}

/** The best reading so far, once the phone is reading its location. */
export const bestOf = (sampling: Sampling): Reading | null => (sampling.phase === 'sampling' || sampling.phase === 'done' ? sampling.best : null);

/** Every reading so far, once the phone is reading its location. */
export const readingsOf = (sampling: Sampling): Reading[] => (sampling.phase === 'sampling' || sampling.phase === 'done' ? sampling.readings : []);

/** Minutes the phone's clock was out at its last anchor, when past 2 (section 14's clock rows). */
export function clockMinutesOut(anchor: Anchor | null): number | undefined {
  if (anchor === null) return undefined;
  const minutes = Math.round(Math.abs(Date.parse(anchor.deviceAt) - Date.parse(anchor.serverAt)) / 60_000);
  return minutes > 2 ? minutes : undefined;
}

export type CheckInCapture = {
  id: string;
  contractId: string;
  reading: Reading;
  capturedAt: Date;
  uptimeMs: number;
  anchor: Anchor | null;
  deviceModel: string | null;
};

/** record_check_in's arguments for a capture; the upload's own clock and uptime are added as it sends. */
export function checkInArgs(capture: CheckInCapture): Record<string, unknown> {
  return {
    p_id: capture.id,
    p_contract_id: capture.contractId,
    p_device_at: capture.capturedAt.toISOString(),
    p_fix_at: new Date(capture.reading.at).toISOString(),
    p_lat: capture.reading.lat,
    p_lng: capture.reading.lng,
    p_accuracy_m: Math.round(capture.reading.accuracy * 10) / 10,
    p_mocked: capture.reading.mocked,
    p_uptime_ms_capture: Math.round(capture.uptimeMs),
    ...anchorArgs(capture.anchor),
    p_device_model: capture.deviceModel,
  };
}

/** record_check_out's arguments: a manual check-out, judged by when it was captured. */
export function checkOutArgs(checkInId: string, commandId: string, capturedAt: Date): Record<string, unknown> {
  return { p_id: checkInId, p_command_id: commandId, p_device_at: capturedAt.toISOString() };
}
