import { describe, expect, it } from '@jest/globals';

import i18n from '@/i18n';

import { hoursLine, timeLine } from '../time-line';

const t = i18n.t.bind(i18n);

describe('the time line', () => {
  it('says how far Ghana time is ahead of the viewer, in whole hours', () => {
    expect(timeLine(t, 'America/Detroit', new Date('2026-10-30T16:45:00Z'))).toBe('Times are Ghana time, 4 hours ahead of Detroit');
    expect(timeLine(t, 'America/Detroit', new Date('2026-11-16T16:45:00Z'))).toBe('Times are Ghana time, 5 hours ahead of Detroit');
  });

  it('uses the singular for one hour, and says when Ghana time is behind', () => {
    expect(timeLine(t, 'Europe/London', new Date('2026-07-15T12:00:00Z'))).toBe('Times are Ghana time, 1 hour behind London');
  });

  it('says when the viewer\'s time is the same as Ghana time, and says less to a viewer in Ghana', () => {
    expect(timeLine(t, 'Europe/London', new Date('2026-11-16T12:00:00Z'))).toBe('Times are Ghana time, the same as London now');
    expect(timeLine(t, 'Africa/Accra', new Date('2026-11-16T12:00:00Z'))).toBe('Times are Ghana time');
  });

  it('keeps the minutes of a half-hour zone', () => {
    expect(timeLine(t, 'Asia/Kolkata', new Date('2026-11-16T12:00:00Z'))).toBe('Times are Ghana time, 5 h 30 min behind Kolkata');
  });
});

// DESIGN.md, Copy Voice: Ghana time, with the viewer's own time beside it when it differs.
describe('the working hours line', () => {
  const hours = { start: '07:00', end: '16:00' };

  it("gives a viewer abroad the hours on their own clock that day", () => {
    expect(hoursLine(t, 'America/Detroit', hours, new Date('2026-11-16T09:00:00Z'))).toBe("Hours are Ghana time. That's 02:00 to 11:00 in Detroit today.");
    expect(hoursLine(t, 'America/Detroit', hours, new Date('2026-07-15T09:00:00Z'))).toBe("Hours are Ghana time. That's 03:00 to 12:00 in Detroit today.");
    expect(hoursLine(t, 'Europe/London', hours, new Date('2026-07-15T09:00:00Z'))).toBe("Hours are Ghana time. That's 08:00 to 17:00 in London today.");
    expect(hoursLine(t, 'Asia/Kolkata', { start: '07:30', end: '16:00' }, new Date('2026-11-16T09:00:00Z'))).toBe("Hours are Ghana time. That's 13:00 to 21:30 in Kolkata today.");
  });

  it("says when the viewer's clock matches Ghana's, and says less in Ghana or with no zone", () => {
    expect(hoursLine(t, 'Europe/London', hours, new Date('2026-11-16T09:00:00Z'))).toBe('Hours are Ghana time, the same as London today.');
    expect(hoursLine(t, 'Africa/Accra', hours, new Date('2026-11-16T09:00:00Z'))).toBe('Hours are Ghana time.');
    expect(hoursLine(t, null, hours, new Date('2026-11-16T09:00:00Z'))).toBe('Hours are Ghana time.');
    expect(hoursLine(t, 'Not/AZone', hours, new Date('2026-11-16T09:00:00Z'))).toBe('Hours are Ghana time.');
  });
});
