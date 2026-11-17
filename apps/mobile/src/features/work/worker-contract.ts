import type { Issue, TradeKey } from '@/features/projects/client-project';

// The worker's active contract (PLAN.md, section 14): what a crew member opens every working
// day. Times are ISO strings, shown in Ghana time; amounts are whole pesewas.

/** The slab's fact and action, from the first row of the worker's order table that applies. */
export type WorkerSlab =
  | { kind: 'not-checked-in' }
  | { kind: 'photos-to-take'; checkedInAt: string; done: number; total: number; nextSpot: string; nextSpotId: string }
  | { kind: 'changes-asked'; milestone: number }
  | { kind: 'can-submit'; milestone: number }
  | { kind: 'checked-out'; at: string }
  | { kind: 'next-day'; on: string };

export type TodayCheckIn =
  | { kind: 'not-in'; startsAt: string }
  /** `queued`: taken offline and saved on the phone until there's signal. */
  | { kind: 'in'; at: string; metres: number; accuracy: number; queued?: boolean }
  // A held check-in says only that it's being checked, never why.
  | { kind: 'being-checked'; at: string }
  | { kind: 'out'; at: string };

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

export type WorkerContract = {
  projectName: string;
  clientName: string;
  trade: TradeKey;
  pilot: boolean;
  now: string;
  slab: WorkerSlab;
  today: TodayCheckIn;
  spotsLeft: { spotId: string; name: string }[];
  prompts: PaymentPrompt[];
  current: { milestone: number; title: string; amount: number; pegs: PegState };
  items: ContractItem[];
  issues: Issue[];
};

export type WorkerContractView =
  | { status: 'loading' }
  | { status: 'error' }
  /** `offlineSince` is when the saved copy was taken, while the phone has no signal. */
  | { status: 'ready'; contract: WorkerContract; offlineSince?: string };
