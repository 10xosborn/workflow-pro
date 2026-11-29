import type { Issue, TradeKey } from '@/features/projects/client-project';

import type { WorkTerms } from './my-work';

// The worker's active contract (PLAN.md, section 14): what a crew member opens every working
// day. Times are ISO strings, shown in Ghana time; amounts are whole pesewas.

/** The slab's fact and action, from the first row of the worker's order table that applies. */
export type WorkerSlab =
  | { kind: 'not-checked-in' }
  | { kind: 'photos-to-take'; checkedInAt: string; done: number; total: number; nextSpot: string; nextSpotId: string }
  /** Checked in, with every live spot photographed today: a fact, with no action. */
  | { kind: 'checked-in'; at: string; done: number; total: number }
  | { kind: 'changes-asked'; milestone: number }
  | { kind: 'can-submit'; milestone: number }
  | { kind: 'checked-out'; at: string }
  | { kind: 'next-day'; on: string }
  // Before check-ins exist (P2): when the work starts, or today's hours. Facts, with no action.
  | { kind: 'starts'; on: string }
  | { kind: 'today'; start: string; end: string };

export type TodayCheckIn =
  | { kind: 'not-in'; startsAt: string }
  /** `queued`: taken offline and saved on the phone until there's signal. `pinned: false`: no site pin to measure from yet. */
  | { kind: 'in'; at: string; metres: number; accuracy: number; queued?: boolean; pinned?: boolean }
  // A held check-in says only that it's being checked, never why.
  | { kind: 'being-checked'; at: string }
  | { kind: 'out'; at: string; queued?: boolean };

/** A payment the client recorded, for the worker to answer. */
export type PaymentPrompt = { id: string; milestone: number; amount: number; recordedOn: string; overdue: boolean };

export type PegState = { agreed: boolean; submitted: boolean; approved: boolean; recorded: boolean; confirmed: boolean };

export type ContractItem = {
  id: string;
  milestone: number;
  title: string;
  amount: number;
  state: 'not-started' | 'in-progress' | 'submitted' | 'changes-asked' | 'approved' | 'paid';
};

/** The site lead's own part (P3; section 5.10): the site pin, and the spots they proposed with the client's answers. */
export type SiteLead = {
  pin: 'none' | 'proposed' | 'confirmed';
  /** Their last pin capture couldn't reach 10 m: they may try again, or the client places it by hand. */
  captureFailed: boolean;
  spots: {
    spotId: string;
    name: string;
    status: 'proposed' | 'live' | 'rejected';
    /** The client's reason for not approving the spot. */
    reason: string | null;
    /** A new reference photo waits for the client. */
    referenceWaiting: boolean;
    /** The client's reason for not approving the last new reference. */
    referenceRejectedReason: string | null;
  }[];
};

export type WorkerContract = {
  projectName: string;
  /** None once the client has deleted their account. */
  clientName: string | null;
  trade: TradeKey;
  pilot: boolean;
  now: string;
  slab: WorkerSlab;
  /** Absent until check-ins exist (P3): the contract before its first check-in. */
  today?: TodayCheckIn;
  /** Today's photos still saved on the phone, until they send. */
  photosOnPhone?: number;
  spotsLeft: { spotId: string; name: string }[];
  prompts: PaymentPrompt[];
  /** The milestone on the mason's line; absent for a day-rate or weekly contract until its periods exist (P4). */
  current?: { milestone: number; title: string; amount: number; pegs: PegState };
  items: ContractItem[];
  issues: Issue[];
  /** The terms the worker confirmed, for a contract recorded by the admin (P2). */
  terms?: WorkTerms;
  /** Present only for the project's site lead. */
  siteLead?: SiteLead;
};

export type WorkerContractView =
  | { status: 'loading' }
  | { status: 'error' }
  /** `offlineSince` is when the saved copy was taken, while the phone has no signal. */
  | { status: 'ready'; contract: WorkerContract; offlineSince?: string };
