// The site lead's pin capture on the phone (PLAN.md section 5.10; SR-26; DS-17; P3 build sheet,
// step 6): readings for up to 60 seconds, shown as they come, until at least 3 are 10 m or better;
// then the pin is their average weighted by accuracy, with the median accuracy, for the site lead to
// propose. If 60 seconds bring fewer, the try is recorded, so the client may place the pin by hand.
// propose_site_pin checks the count and the accuracy again.
import { pinCapture, pinFixesNeeded, pinFixLimitM } from '@workflow-pro/shared';

import type { Reading } from './check-in-flow';

/** How long the phone looks for good readings (SR-26). */
export const pinWindowMs = 60_000;

export { pinFixesNeeded };

export type PinProgress =
  /** Fewer than 3 good readings so far: how many, and the latest reading's accuracy. */
  | { kind: 'looking'; good: number; latest: number | null }
  /** Enough to propose: the pin, its median accuracy and the readings it's from. `looking` while the minute runs. */
  | { kind: 'ready'; lat: number; lng: number; accuracy: number; fixes: number; looking: boolean }
  /** The minute is up with fewer than 3: what record_failed_pin_capture records. */
  | { kind: 'failed'; good: number; best: number | null }
  /** An app is changing the phone's location: no pin comes from these readings (the owner's answer of 24 Nov 2026). */
  | { kind: 'mocked' };

export function pinProgress(readings: readonly Reading[], done: boolean): PinProgress {
  if (readings.some((reading) => reading.mocked === true)) return { kind: 'mocked' };
  const capture = pinCapture(readings);
  if (capture.ok) return { kind: 'ready', lat: capture.point.lat, lng: capture.point.lng, accuracy: capture.medianAccuracy, fixes: capture.fixes, looking: !done };
  if (done) return { kind: 'failed', good: capture.goodFixes, best: capture.bestAccuracy };
  const latest = readings.length === 0 ? null : Math.round(readings[readings.length - 1].accuracy);
  return { kind: 'looking', good: readings.filter((reading) => reading.accuracy <= pinFixLimitM).length, latest };
}

/** propose_site_pin's arguments: the version the screen showed, and the command's own id for a retry. */
export function proposePinArgs(projectId: string, expectedVersion: number, commandId: string, ready: Extract<PinProgress, { kind: 'ready' }>) {
  return {
    p_id: projectId,
    p_expected_version: expectedVersion,
    p_command_id: commandId,
    p_lat: ready.lat,
    p_lng: ready.lng,
    p_accuracy_m: ready.accuracy,
    p_fix_count: ready.fixes,
  };
}

/** record_failed_pin_capture's arguments: the best accuracy seen, or none, and how many readings were good. */
export function failedPinArgs(projectId: string, commandId: string, failed: Extract<PinProgress, { kind: 'failed' }>) {
  return { p_id: projectId, p_command_id: commandId, p_accuracy_m: failed.best, p_fix_count: failed.good };
}
