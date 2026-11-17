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
  | { kind: 'ready'; fix: Fix };

export type CheckIn = {
  projectName: string;
  pin: PinMark & { latitude?: number; longitude?: number };
  outcome: Outcome;
  /** Minutes the phone's clock is out, when it's 2 to 10 minutes (more is held, and says less). */
  clockMinutesOut?: number;
};

export type CheckInView =
  | { status: 'ready'; checkIn: CheckIn }
  | { status: 'loading'; projectName: string }
  | { status: 'error'; projectName: string };
