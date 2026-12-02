import { describe, expect, it } from '@jest/globals';

import {
  canAdd,
  certificatesOf,
  checkLabel,
  documentPath,
  expiryPassed,
  idCheck,
  lastDayOf,
  sidesOf,
  type WorkerDocument,
} from '../documents';

const document = (overrides: Partial<WorkerDocument>): WorkerDocument => ({
  id: 'doc',
  type: 'ghana_card',
  label: null,
  status: 'pending',
  rejectCode: null,
  rejectNote: null,
  expiresOn: null,
  filesDeleted: false,
  createdAt: '2026-12-01T09:00:00Z',
  ...overrides,
});

describe('a worker document', () => {
  it('takes both sides of a Ghana Card, and one photo otherwise', () => {
    expect(sidesOf('ghana_card')).toEqual(['front', 'back']);
    expect(sidesOf('passport')).toEqual(['front']);
    expect(sidesOf('selfie')).toEqual(['front']);
    expect(sidesOf('other_cert')).toEqual(['front']);
  });

  it("keeps each photo in the worker's own folder", () => {
    expect(documentPath('user-1', 'file-1')).toBe('user-1/file-1.jpg');
  });

  it("checks an other certificate's name as the database does", () => {
    expect(checkLabel('  ')).toBe('required');
    expect(checkLabel('A')).toBe('tooShort');
    expect(checkLabel('x'.repeat(61))).toBe('tooLong');
    expect(checkLabel('City\u0007Guilds')).toBe('invalid');
    expect(checkLabel('  City & Guilds  ')).toBeNull();
  });

  it('turns an expiry month into its last valid day', () => {
    expect(lastDayOf(2027, 6)).toBe('2027-06-30');
    expect(lastDayOf(2028, 2)).toBe('2028-02-29');
    expect(lastDayOf(2027, 12)).toBe('2027-12-31');
  });

  it("counts a certificate as valid through its month's last day in Ghana", () => {
    const now = new Date('2027-06-30T22:00:00Z');
    expect(expiryPassed(2027, 6, now)).toBe(false);
    expect(expiryPassed(2027, 5, now)).toBe(true);
  });

  it('is ID verified only when the newest ID and the newest selfie are both approved', () => {
    const card = document({ id: 'card', status: 'approved' });
    const oldSelfie = document({ id: 'old', type: 'selfie', status: 'rejected', createdAt: '2026-12-01T09:00:00Z' });
    const newSelfie = document({ id: 'new', type: 'selfie', status: 'approved', createdAt: '2026-12-02T09:00:00Z' });
    expect(idCheck([card, oldSelfie]).verified).toBe(false);
    expect(idCheck([card, oldSelfie, newSelfie])).toEqual({ id: card, selfie: newSelfie, verified: true });
    expect(idCheck([]).verified).toBe(false);
  });

  it('lists certificates newest first, and allows a new one unless the same type is waiting', () => {
    const older = document({ id: 'older', type: 'nvti_cert', status: 'expired', createdAt: '2026-01-01T09:00:00Z' });
    const newer = document({ id: 'newer', type: 'nvti_cert', status: 'pending', createdAt: '2026-12-01T09:00:00Z' });
    expect(certificatesOf([older, document({ type: 'selfie' }), newer]).map((d) => d.id)).toEqual(['newer', 'older']);
    expect(canAdd([older, newer], 'nvti_cert')).toBe(false);
    expect(canAdd([older], 'nvti_cert')).toBe(true);
    expect(canAdd([newer], 'site_safety_card')).toBe(true);
  });
});
