// The sending list's rows (PLAN.md sections 12 and 14; ENG-15; DS-11): what each command on the
// phone is, when it was captured, and, for one not accepted, why, in the worker's words.
import { failureKey, type FailureKey } from '@/features/account/failures';

import type { CommandKind, QueuedCommand } from './outbox';

export type SendingRow = {
  id: string;
  kind: CommandKind;
  /** When it was captured, by the phone's clock. */
  at: string;
  /**
   * Why it wasn't accepted: the server's refusal, 14 days unsent, its check-in not accepted, or its
   * file gone from the phone. Absent while it waits.
   */
  why?: { kind: 'refused'; reason: FailureKey } | { kind: 'expired' } | { kind: 'needs' } | { kind: 'file_missing' };
};

export function sendingRowOf(command: QueuedCommand): SendingRow {
  const row: SendingRow = { id: command.id, kind: command.kind, at: new Date(command.createdAt).toISOString() };
  const reason = command.notAccepted?.reason;
  if (reason === undefined) return row;
  if (reason.kind === 'refused') return { ...row, why: { kind: 'refused', reason: failureKey({ code: reason.code }) } };
  return { ...row, why: { kind: reason.kind } };
}
