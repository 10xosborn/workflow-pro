// The employer's team (SUPER_PROMPT 5.3, step 4; combined slice 1): who's on it, the invites
// waiting, and inviting someone by phone or email. The rules are the database's (invite_member,
// set_member_role, remove_member), so the screen offers only what they allow.
import { parseGhanaPhone } from '@workflow-pro/shared';

import type { OrgRole, OrgType } from './employer';

export type TeamMember = { profileId: string; name: string | null; role: OrgRole };
/** The roles an invite or a change gives: never the owner's, which stays with one person. */
export type InviteRole = Exclude<OrgRole, 'owner'>;
export type TeamInvite = { id: string; phone: string | null; email: string | null; role: OrgRole; sentAt: string; expiresAt: string };

export type InviteValues = { kind: 'phone' | 'email'; phone: string; email: string; role: InviteRole | null };
export type InviteProblems = { phone?: 'invalid' | 'notGhana'; email?: 'invalid'; role?: 'none' };
export type InviteArgs = { role: InviteRole; phone: string | null; email: string | null };

export const emptyInvite: InviteValues = { kind: 'phone', phone: '', email: '', role: null };

/** resend_invite waits an hour after the last send, so a mistaken loop doesn't text a stranger. */
export const resendAfterMs = 60 * 60 * 1000;

/** The roles an invite may carry: a company's three, or an individual's site supervisor. */
export const inviteRoles = (orgType: OrgType): InviteRole[] => (orgType === 'company' ? ['admin', 'hiring_manager', 'site_supervisor'] : ['site_supervisor']);

/** The owner and admins invite, resend and withdraw (section 8); hiring managers read the team. */
export const canManageTeam = (myRole: OrgRole) => myRole === 'owner' || myRole === 'admin';

/** Whether the viewer may change this member's role or remove them: the owner anyone but themselves, an admin a hiring manager or a site supervisor. */
export function canChange(myRole: OrgRole, member: OrgRole): boolean {
  if (member === 'owner') return false;
  if (myRole === 'owner') return true;
  return myRole === 'admin' && (member === 'hiring_manager' || member === 'site_supervisor');
}

/** The roles the viewer may give a member: an admin can't make an admin. */
export function rolesToGive(myRole: OrgRole, orgType: OrgType): InviteRole[] {
  const roles = inviteRoles(orgType);
  return myRole === 'owner' ? roles : roles.filter((role) => role !== 'admin');
}

const emailShape = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** An invite's contact and role, or what's wrong: a Ghana mobile number or an email address, and a role. */
export function checkInvite(values: InviteValues): { ok: true; args: InviteArgs } | { ok: false; problems: InviteProblems } {
  const problems: InviteProblems = {};
  let phone: string | null = null;
  let email: string | null = null;
  if (values.kind === 'phone') {
    const parsed = parseGhanaPhone(values.phone);
    if (parsed.ok) phone = parsed.e164;
    else problems.phone = parsed.problem === 'not_ghana' ? 'notGhana' : 'invalid';
  } else {
    const typed = values.email.trim().toLowerCase();
    if (typed.length > 254 || !emailShape.test(typed)) problems.email = 'invalid';
    else email = typed;
  }
  if (values.role === null) problems.role = 'none';
  if (Object.keys(problems).length > 0 || values.role === null) return { ok: false, problems };
  return { ok: true, args: { role: values.role, phone, email } };
}

/** Whether an invite may be sent again now, an hour after it last went. */
export const canResend = (invite: Pick<TeamInvite, 'sentAt'>, now: Date) => now.getTime() - Date.parse(invite.sentAt) >= resendAfterMs;
