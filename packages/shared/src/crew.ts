// A crew record's status as people read it (P2 build sheet), the same in the client's app and the
// admin panel. An invite whose 14 days have run out counts as ended at once, before the daily
// housekeeping marks it expired.
export type CrewStatus = 'invited' | 'joined' | 'something_wrong' | 'withdrawn' | 'ran_out';

export function crewStatus(status: string, expiresAt: string, now: Date): CrewStatus {
  switch (status) {
    case 'confirmed':
      return 'joined';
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
