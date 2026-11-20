// A crew record's status as people read it (P2 build sheet), the same in the client's app and the
// admin panel. An invite whose 14 days have run out counts as ended at once, before the daily
// housekeeping marks it expired. A confirmed record whose contract the admin has ended (the P2
// review's end_contract) reads as ended.
export type CrewStatus = 'invited' | 'joined' | 'ended' | 'something_wrong' | 'withdrawn' | 'ran_out';

/**
 * `contractStatus` is the status of the contract the record started, when it has one: a confirmed
 * record whose contract is no longer active (completed or terminated) has ended.
 */
export function crewStatus(status: string, expiresAt: string, now: Date, contractStatus?: string | null): CrewStatus {
  switch (status) {
    case 'confirmed':
      return contractStatus && contractStatus !== 'active' ? 'ended' : 'joined';
    case 'declined':
      return 'something_wrong';
    case 'withdrawn':
      return 'withdrawn';
    case 'expired':
      return 'ran_out';
    default:
      return new Date(expiresAt).getTime() <= now.getTime() ? 'ran_out' : 'invited';
  }
}
