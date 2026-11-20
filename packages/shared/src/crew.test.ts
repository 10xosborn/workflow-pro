import { describe, expect, it } from '@jest/globals';

import { crewStatus } from './crew.ts';

describe('crewStatus', () => {
  it("reads a crew record's status as the client and the admin read it", () => {
    const now = new Date('2026-11-20T12:00:00Z');
    expect(crewStatus('sent', '2026-11-30T12:00:00Z', now)).toBe('invited');
    expect(crewStatus('confirmed', '2026-11-19T12:00:00Z', now)).toBe('joined');
    expect(crewStatus('declined', '2026-11-30T12:00:00Z', now)).toBe('something_wrong');
    expect(crewStatus('withdrawn', '2026-11-30T12:00:00Z', now)).toBe('withdrawn');
    expect(crewStatus('expired', '2026-11-19T12:00:00Z', now)).toBe('ran_out');
  });

  it('reads a confirmed record whose contract has ended as ended, and an active one as joined', () => {
    const now = new Date('2026-11-20T12:00:00Z');
    expect(crewStatus('confirmed', '2026-11-19T12:00:00Z', now, 'active')).toBe('joined');
    expect(crewStatus('confirmed', '2026-11-19T12:00:00Z', now, 'completed')).toBe('ended');
    expect(crewStatus('confirmed', '2026-11-19T12:00:00Z', now, 'terminated')).toBe('ended');
    expect(crewStatus('confirmed', '2026-11-19T12:00:00Z', now, null)).toBe('joined');
  });

  it('counts an invite whose 14 days have run out as ended, before housekeeping marks it', () => {
    const now = new Date('2026-11-20T12:00:00Z');
    expect(crewStatus('sent', '2026-11-20T12:00:00Z', now)).toBe('ran_out');
    expect(crewStatus('sent', '2026-11-19T12:00:00Z', now)).toBe('ran_out');
  });
});
