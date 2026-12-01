import type { Database } from './database.types.ts';

type Enums = Database['public']['Enums'];

/** Who may make a move: the project's site lead, the organisation's owner or admin, the platform admin, or the system's jobs. */
export type TransitionActor = 'site_lead' | 'org_approver' | 'admin' | 'system';

export type Transition<State extends string> = { readonly from: State; readonly to: State; readonly command: string; readonly actor: TransitionActor };

/**
 * The allowed moves of each state machine (PLAN.md section 3; P3 build sheet, step 1), as the
 * database's `*_transitions` tables hold them (supabase/migrations/20261121090100_site_record_tables.sql).
 * The commands read the tables; the screens read this mirror, so they never offer a move the
 * database would refuse. scripts/lib/transitions-mirror.test.mjs keeps the two equal.
 */
export const transitions = {
  site_pin: [
    { from: 'none', to: 'proposed', command: 'propose_site_pin', actor: 'site_lead' },
    { from: 'none', to: 'confirmed', command: 'place_pin_by_hand', actor: 'org_approver' },
    { from: 'proposed', to: 'confirmed', command: 'confirm_site_pin', actor: 'org_approver' },
    { from: 'proposed', to: 'none', command: 'reject_site_pin', actor: 'org_approver' },
    { from: 'confirmed', to: 'confirmed', command: 'move_site_pin', actor: 'org_approver' },
  ] as const satisfies readonly Transition<Enums['site_pin_status']>[],
  photo_spot: [
    { from: 'proposed', to: 'live', command: 'approve_photo_spot', actor: 'org_approver' },
    { from: 'proposed', to: 'rejected', command: 'reject_photo_spot', actor: 'org_approver' },
    { from: 'live', to: 'retired', command: 'retire_photo_spot', actor: 'org_approver' },
  ] as const satisfies readonly Transition<Enums['photo_spot_status']>[],
  spot_reference: [
    { from: 'proposed', to: 'approved', command: 'approve_spot_reference', actor: 'org_approver' },
    { from: 'proposed', to: 'rejected', command: 'reject_spot_reference', actor: 'org_approver' },
  ] as const satisfies readonly Transition<Enums['spot_reference_status']>[],
  review_item: [
    { from: 'open', to: 'accepted', command: 'decide_review_item', actor: 'admin' },
    { from: 'open', to: 'kept_flagged', command: 'decide_review_item', actor: 'admin' },
    { from: 'open', to: 'rejected', command: 'decide_review_item', actor: 'admin' },
    { from: 'accepted', to: 'open', command: 'reopen_review_item', actor: 'admin' },
    { from: 'kept_flagged', to: 'open', command: 'reopen_review_item', actor: 'admin' },
    { from: 'rejected', to: 'open', command: 'reopen_review_item', actor: 'admin' },
  ] as const satisfies readonly Transition<Enums['review_item_status']>[],
  capture_review: [
    { from: 'held', to: 'accepted', command: 'decide_review_item', actor: 'admin' },
    { from: 'held', to: 'kept_flagged', command: 'decide_review_item', actor: 'admin' },
    { from: 'held', to: 'rejected', command: 'decide_review_item', actor: 'admin' },
    { from: 'accepted', to: 'held', command: 'reopen_review_item', actor: 'admin' },
    { from: 'kept_flagged', to: 'held', command: 'reopen_review_item', actor: 'admin' },
    { from: 'rejected', to: 'held', command: 'reopen_review_item', actor: 'admin' },
  ] as const satisfies readonly Transition<Enums['capture_review_status']>[],
  // A worker's ID, selfie or certificate (slice 1.3: 20261201090000_documents.sql).
  document: [
    { from: 'pending', to: 'approved', command: 'review_document', actor: 'admin' },
    { from: 'pending', to: 'rejected', command: 'review_document', actor: 'admin' },
    { from: 'approved', to: 'expired', command: 'documents_expire', actor: 'system' },
  ] as const satisfies readonly Transition<Enums['document_status']>[],
} as const;

export type Machine = keyof typeof transitions;

/** The moves a machine allows from a state, for a given actor or any. */
export function movesFrom<M extends Machine>(machine: M, from: string, actor?: TransitionActor): (typeof transitions)[M][number][] {
  return (transitions[machine] as readonly (typeof transitions)[M][number][]).filter((move) => move.from === from && (actor === undefined || move.actor === actor));
}

/** Whether a command may run on a machine in this state. */
export function allows(machine: Machine, from: string, command: string): boolean {
  return (transitions[machine] as readonly Transition<string>[]).some((move) => move.from === from && move.command === command);
}
