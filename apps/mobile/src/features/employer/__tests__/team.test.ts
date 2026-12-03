import { describe, expect, it } from '@jest/globals';

import { canChange, canManageTeam, canResend, checkInvite, emptyInvite, inviteRoles, rolesToGive } from '../team';

describe('who may do what on the team (invite_member, set_member_role, remove_member)', () => {
  it('lets the owner and admins invite, and hiring managers only read', () => {
    expect(canManageTeam('owner')).toBe(true);
    expect(canManageTeam('admin')).toBe(true);
    expect(canManageTeam('hiring_manager')).toBe(false);
    expect(canManageTeam('site_supervisor')).toBe(false);
  });

  it('lets the owner change anyone but the owner, and an admin a hiring manager or a site supervisor', () => {
    expect(canChange('owner', 'admin')).toBe(true);
    expect(canChange('owner', 'owner')).toBe(false);
    expect(canChange('admin', 'admin')).toBe(false);
    expect(canChange('admin', 'hiring_manager')).toBe(true);
    expect(canChange('admin', 'site_supervisor')).toBe(true);
    expect(canChange('hiring_manager', 'site_supervisor')).toBe(false);
  });

  it("gives a company's three roles, an individual's site supervisor, and no admin from an admin", () => {
    expect(inviteRoles('company')).toEqual(['admin', 'hiring_manager', 'site_supervisor']);
    expect(inviteRoles('individual')).toEqual(['site_supervisor']);
    expect(rolesToGive('owner', 'company')).toEqual(['admin', 'hiring_manager', 'site_supervisor']);
    expect(rolesToGive('admin', 'company')).toEqual(['hiring_manager', 'site_supervisor']);
  });

  it('sends an invite again only an hour after it went', () => {
    const sentAt = '2026-12-03T10:00:00Z';
    expect(canResend({ sentAt }, new Date('2026-12-03T10:59:00Z'))).toBe(false);
    expect(canResend({ sentAt }, new Date('2026-12-03T11:00:00Z'))).toBe(true);
  });
});

describe('an invite', () => {
  it('takes a Ghana mobile number as the database keeps it', () => {
    expect(checkInvite({ ...emptyInvite, phone: '024 123 4567', role: 'hiring_manager' })).toEqual({
      ok: true,
      args: { role: 'hiring_manager', phone: '+233241234567', email: null },
    });
  });

  it('takes an email address in lower case', () => {
    expect(checkInvite({ ...emptyInvite, kind: 'email', email: ' Kojo.Asante@Example.com ', role: 'admin' })).toEqual({
      ok: true,
      args: { role: 'admin', phone: null, email: 'kojo.asante@example.com' },
    });
  });

  it("says what's wrong: the number, a foreign number, the address, the role", () => {
    expect(checkInvite({ ...emptyInvite, phone: '024 123' })).toEqual({ ok: false, problems: { phone: 'invalid', role: 'none' } });
    expect(checkInvite({ ...emptyInvite, phone: '+44 7700 900123', role: 'admin' })).toEqual({ ok: false, problems: { phone: 'notGhana' } });
    expect(checkInvite({ ...emptyInvite, kind: 'email', email: 'kojo@', role: 'admin' })).toEqual({ ok: false, problems: { email: 'invalid' } });
  });
});
