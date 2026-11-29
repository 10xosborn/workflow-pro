import type { Fix, PinMark } from '@/components/SettingOut';

// Check-in outcomes (PLAN.md, section 14, the check-in table). The phone measures; once a good
// fix lands inside a confirmed ring, the check-in is recorded and counts.

export type Outcome =
  | { kind: 'improving'; fix?: Fix }
  | { kind: 'checked-in'; at: string; fix: Fix; queued?: boolean }
  | { kind: 'no-location' }
  | { kind: 'poor-accuracy'; fix: Fix }
  | { kind: 'outside'; fix: Fix }
  | { kind: 'test-location' }
  /** Before the pin is confirmed, or with none yet, a check-in still counts (PLAN.md, 9.2). */
  | { kind: 'ready'; fix: Fix }
  // Section 14's last row, and section 9.2's permission: nothing is measured or recorded.
  /** The contract's first day is ahead: "Check-ins start on Mon 2 Nov". */
  | { kind: 'not-started'; on: string }
  /** A check-in is already open: "You checked in at 07:12." */
  | { kind: 'already-in'; at: string }
  /** Location consent is off, in the app's settings. */
  | { kind: 'consent-off' }
  /** The phone doesn't let the app use its location. */
  | { kind: 'permission-off' }
  /** The phone gives only an approximate location (Android 12+, iOS 14+). */
  | { kind: 'approximate' };

export type CheckIn = {
  projectName: string;
  pin: PinMark & { latitude?: number; longitude?: number };
  outcome: Outcome;
  /**
   * Minutes the phone's clock is out, past 2 minutes, by its last clock anchor: up to 10 a warning;
   * more, the check-in will be checked before it counts (section 14).
   */
  clockMinutesOut?: number;
};

export type CheckInView =
  | { status: 'ready'; checkIn: CheckIn }
  | { status: 'loading'; projectName: string }
  | { status: 'error'; projectName: string };

/** The outcomes that record nothing and draw nothing: there's no fix to show. */
export const blockedKinds: ReadonlySet<Outcome['kind']> = new Set(['not-started', 'already-in', 'consent-off', 'permission-off', 'approximate']);
