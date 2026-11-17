import { describe, expect, it } from '@jest/globals';

import { formatGhanaDay, formatGhanaTime, formatTimeIn, ghanaTimeAgainst, ghanaTimeZone, zoneOffsetMinutes } from './time.ts';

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
  });
});
