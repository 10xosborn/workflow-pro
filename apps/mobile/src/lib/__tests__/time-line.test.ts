import { describe, expect, it } from '@jest/globals';

import i18n from '@/i18n';

import { timeLine } from '../time-line';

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
