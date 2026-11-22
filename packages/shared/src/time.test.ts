import { describe, expect, it } from '@jest/globals';

import {
  autoCheckOutKind,
  checkInWindowEnd,
  formatGhanaDay,
  formatGhanaDayMonth,
  formatGhanaTime,
  formatTimeIn,
  ghanaDate,
  ghanaInstant,
  ghanaTimeAgainst,
  ghanaTimeZone,
  ghanaWeekday,
  sentLater,
  workingHoursEnd,
  zoneOffsetMinutes,
} from './time.ts';

describe('Ghana time', () => {
  it('is UTC all year', () => {
    expect(zoneOffsetMinutes(ghanaTimeZone, new Date('2026-01-15T12:00:00Z'))).toBe(0);
    expect(zoneOffsetMinutes(ghanaTimeZone, new Date('2026-07-15T12:00:00Z'))).toBe(0);
  });

  it('is 4 hours ahead of Detroit before the clocks go back on 1 Nov 2026, and 5 hours after', () => {
    expect(ghanaTimeAgainst('America/Detroit', new Date('2026-10-26T16:40:00Z'))).toEqual({ minutes: 240, city: 'Detroit', inGhana: false });
    expect(ghanaTimeAgainst('America/Detroit', new Date('2026-11-02T16:40:00Z')).minutes).toBe(300);
  });

  it('is the same as London in winter and an hour behind it in summer', () => {
    expect(ghanaTimeAgainst('Europe/London', new Date('2026-11-02T12:00:00Z')).minutes).toBe(0);
    expect(ghanaTimeAgainst('Europe/London', new Date('2026-07-15T12:00:00Z')).minutes).toBe(-60);
  });

  it('keeps the half hour of zones that have one, and names cities with spaces', () => {
    expect(ghanaTimeAgainst('Asia/Kolkata', new Date('2026-07-15T12:00:00Z')).minutes).toBe(-330);
    expect(ghanaTimeAgainst('America/Los_Angeles', new Date('2026-07-15T12:00:00Z')).city).toBe('Los Angeles');
  });

  it('treats a phone with no zone, or a zone it does not know, as being on Ghana time', () => {
    const at = new Date('2026-07-15T12:00:00Z');
    expect(ghanaTimeAgainst(null, at)).toEqual({ minutes: 0, city: 'Accra', inGhana: true });
    expect(ghanaTimeAgainst('Mars/Olympus_Mons', at)).toEqual({ minutes: 0, city: 'Accra', inGhana: true });
  });

  it("knows when the viewer is in Ghana's own zone", () => {
    expect(ghanaTimeAgainst(ghanaTimeZone, new Date('2026-07-15T12:00:00Z'))).toEqual({ minutes: 0, city: 'Accra', inGhana: true });
  });

  it("writes the time of day in the viewer's own zone", () => {
    expect(formatTimeIn('America/Detroit', new Date('2026-10-26T16:40:00Z'))).toBe('12:40');
    expect(formatTimeIn('America/Detroit', new Date('2026-11-02T16:40:00Z'))).toBe('11:40');
  });

  it('writes the time of day and the date the way DESIGN.md does', () => {
    const at = new Date('2026-10-26T07:05:59Z');
    expect(formatGhanaTime(at)).toBe('07:05');
    expect(formatGhanaDay(at)).toBe('Mon 26 Oct');
    // Just after midnight in Ghana is still the next day there, whatever the viewer's zone.
    expect(formatGhanaDay(new Date('2026-10-27T00:10:00Z'))).toBe('Tue 27 Oct');
    expect(formatGhanaDayMonth(at)).toBe('26 Oct');
  });
});

describe('the Ghana date', () => {
  it("turns at midnight Ghana time, as the database's does", () => {
    expect(ghanaDate(new Date('2026-11-23T23:59:59Z'))).toBe('2026-11-23');
    expect(ghanaDate(new Date('2026-11-24T00:00:01Z'))).toBe('2026-11-24');
    expect(ghanaDate(new Date('2026-01-05T08:00:00Z'))).toBe('2026-01-05');
  });

  it("gives the instant Ghana's clocks show a date and time", () => {
    expect(ghanaInstant('2026-11-23', '07:00').toISOString()).toBe('2026-11-23T07:00:00.000Z');
    expect(formatGhanaTime(ghanaInstant('2026-07-15', '16:30'))).toBe('16:30');
  });

  it('gives the weekday as working days are kept', () => {
    expect(ghanaWeekday(new Date('2026-11-23T12:00:00Z'))).toBe('mon');
    expect(ghanaWeekday(new Date('2026-11-29T23:30:00Z'))).toBe('sun');
    expect(ghanaWeekday(new Date('2026-11-30T00:30:00Z'))).toBe('mon');
  });
});

describe('a capture sent later (R3-11)', () => {
  it('says nothing for one sent within 2 minutes', () => {
    expect(sentLater(new Date('2026-11-23T07:40:00Z'), new Date('2026-11-23T07:42:00Z'))).toEqual({ kind: 'at-once' });
  });

  it('gives both times on the same Ghana day', () => {
    expect(sentLater(new Date('2026-11-23T07:40:00Z'), new Date('2026-11-23T09:55:00Z'))).toEqual({ kind: 'same-day', taken: '07:40', sent: '09:55' });
  });

  it('gives both dates when it arrived on a later day', () => {
    expect(sentLater(new Date('2026-10-23T15:00:00Z'), new Date('2026-10-24T07:30:00Z'))).toEqual({ kind: 'other-day', taken: '23 Oct', received: '24 Oct' });
  });
});

describe("a check-in's window (section 5.10; R3-44)", () => {
  // Monday to Friday, 07:00 to 16:00, as 18_check_ins_test.sql has it; 23 Nov 2026 is a Monday.
  const window = (at: string) => {
    const start = new Date(at);
    return `${checkInWindowEnd(31, '16:00:00', start).toISOString()} ${autoCheckOutKind(31, '16:00:00', start)}`;
  };

  it('ends at the end of working hours or 12 hours after the check-in, whichever is first', () => {
    expect(window('2026-11-23T03:00:00Z')).toBe('2026-11-23T15:00:00.000Z auto_12h');
    expect(window('2026-11-23T07:05:00Z')).toBe('2026-11-23T16:00:00.000Z auto_end_of_hours');
    expect(window('2026-11-23T17:00:00Z')).toBe('2026-11-24T05:00:00.000Z auto_12h');
  });

  it('gets the 12 hours on a day the contract does not work', () => {
    expect(workingHoursEnd(31, '16:00', new Date('2026-11-28T09:00:00Z'))).toBeNull();
    expect(window('2026-11-28T09:00:00Z')).toBe('2026-11-28T21:00:00.000Z auto_12h');
    expect(workingHoursEnd(31, '16:00', new Date('2026-11-23T09:00:00Z'))?.toISOString()).toBe('2026-11-23T16:00:00.000Z');
  });
});
