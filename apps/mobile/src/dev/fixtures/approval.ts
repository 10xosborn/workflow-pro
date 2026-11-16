import type { Approval, ApprovalView } from '@/features/projects/approval';

// Demo data for the approval screen: Kofi's milestone 2 on the same invented project, submitted
// on Mon 26 Oct 2026 and seen by the client in Michigan.
const milestoneTwo: Approval = {
  projectName: 'House at Kasoa',
  name: 'Kofi',
  fullName: 'Kofi Mensah',
  item: { kind: 'milestone', number: 2, title: 'Blockwork to lintel' },
  submittedAt: '2026-10-26T16:40:00Z',
  note: 'Blockwork done to lintel on all four walls. Ready for the lintel pour on Thursday.',
  viewerZone: 'America/Detroit',
  pilot: true,
  evidence: { daysCheckedIn: 12, photos: 41, spots: 4, openIssues: 1, gapDays: 1, held: 1 },
  agreed: 600000,
  recorded: 300000,
  confirmed: 300000,
};

export const approvalStates = {
  waiting: { status: 'ready', approval: milestoneTwo, phase: 'waiting' },
  approving: { status: 'ready', approval: milestoneTwo, phase: 'approving' },
  approved: { status: 'ready', approval: milestoneTwo, phase: 'approved' },
  offline: { status: 'ready', approval: milestoneTwo, phase: 'waiting', offlineSince: '2026-10-30T07:40:00Z' },
  loading: { status: 'loading', projectName: milestoneTwo.projectName },
  error: { status: 'error', projectName: milestoneTwo.projectName },
} satisfies Record<string, ApprovalView>;

export type ApprovalState = keyof typeof approvalStates;
