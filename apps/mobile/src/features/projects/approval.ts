// The approval screen (PLAN.md, section 14): the evidence first, then the money, then the one
// action. In pilot mode the action is "Approve work", which records the work and moves no money.

/** A milestone, with its title from the plan, or a week of work. */
export type ApprovalItem = { kind: 'milestone'; number: number; title: string } | { kind: 'week'; endsOn: string };

export type Approval = {
  projectName: string;
  /** The first name for sentences, and the full name for "Submitted by". */
  name: string;
  fullName: string;
  item: ApprovalItem;
  submittedAt: string;
  /** What the worker wrote with the submission. */
  note?: string;
  viewerZone: string;
  pilot: boolean;
  // R3-30: days checked in, photos, open issues, gap days and items held for review.
  evidence: { daysCheckedIn: number; photos: number; spots: number; openIssues: number; gapDays: number; held: number };
  agreed: number;
  recorded: number;
  confirmed: number;
};

export type ApprovalView =
  | { status: 'loading'; projectName: string }
  | { status: 'error'; projectName: string }
  | { status: 'ready'; approval: Approval; phase: 'waiting' | 'approving' | 'approved'; offlineSince?: string };
