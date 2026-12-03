// The notices a person can turn off (combined slice 1, part 4; PLAN.md section 11): each row is one
// kind of notice, made of the types notify sends for it (supabase/functions/_shared/messages.ts).
// Sign-in codes and security notices are critical and always come, so they aren't here; neither are
// admins' alerts. Push is the notices' channel; only a team invite also comes by email.

export type NoticeChannel = 'push' | 'email';
export type NoticeRowId =
  | 'teamInvite'
  | 'documents'
  | 'crewInvited'
  | 'contractEnded'
  | 'siteLead'
  | 'pinDecided'
  | 'spots'
  | 'reviews'
  | 'crewJoined'
  | 'pinProposed'
  | 'spotProposed'
  | 'consentWithdrawn'
  | 'siteLeadNeeded'
  | 'inviteAccepted';

export type NoticeRow = {
  id: NoticeRowId;
  types: readonly string[];
  /** Who receives these: everyone, people who work, or people who hire. */
  for: 'everyone' | 'worker' | 'employer';
  channels: readonly NoticeChannel[];
};

export const noticeRows: readonly NoticeRow[] = [
  { id: 'teamInvite', types: ['org_invite.received'], for: 'everyone', channels: ['push', 'email'] },
  { id: 'documents', types: ['document.approved', 'document.rejected', 'document.expired', 'org.verified'], for: 'everyone', channels: ['push'] },
  { id: 'crewInvited', types: ['crew.invited'], for: 'worker', channels: ['push'] },
  { id: 'contractEnded', types: ['contract.ended'], for: 'worker', channels: ['push'] },
  { id: 'siteLead', types: ['site_lead.assigned', 'site_lead.removed'], for: 'worker', channels: ['push'] },
  { id: 'pinDecided', types: ['site_pin.confirmed', 'site_pin.rejected'], for: 'worker', channels: ['push'] },
  { id: 'spots', types: ['photo_spot.live', 'photo_spot.rebased', 'photo_spot.retired', 'photo_spot.rejected'], for: 'worker', channels: ['push'] },
  { id: 'reviews', types: ['capture.held', 'review.decided'], for: 'worker', channels: ['push'] },
  { id: 'crewJoined', types: ['crew.joined'], for: 'employer', channels: ['push'] },
  { id: 'pinProposed', types: ['site_pin.proposed', 'site_pin.moved'], for: 'employer', channels: ['push'] },
  { id: 'spotProposed', types: ['photo_spot.proposed'], for: 'employer', channels: ['push'] },
  { id: 'consentWithdrawn', types: ['consent.withdrawn'], for: 'employer', channels: ['push'] },
  { id: 'siteLeadNeeded', types: ['project.site_lead_needed'], for: 'employer', channels: ['push'] },
  { id: 'inviteAccepted', types: ['org_invite.accepted'], for: 'employer', channels: ['push'] },
];

/** A stored choice: no row for a type and channel means it's on. */
export type NoticePref = { type: string; channel: NoticeChannel; enabled: boolean };

/** The rows for the person's roles, in the screen's order: theirs and everyone's. */
export function rowsFor(roles: { worker: boolean; employer: boolean }): NoticeRow[] {
  return noticeRows.filter((row) => row.for === 'everyone' || (row.for === 'worker' && roles.worker) || (row.for === 'employer' && roles.employer));
}

/** A row is on for a channel unless one of its types is turned off there. */
export function isOn(row: NoticeRow, channel: NoticeChannel, prefs: readonly NoticePref[]): boolean {
  return !prefs.some((pref) => pref.channel === channel && !pref.enabled && row.types.includes(pref.type));
}

/** The choices to store when a row is turned on or off on a channel: one for each of its types. */
export const prefsFor = (row: NoticeRow, channel: NoticeChannel, enabled: boolean): NoticePref[] => row.types.map((type) => ({ type, channel, enabled }));
