import { describe, expect, it } from '@jest/globals';

import { kofiProfile, profileSkills } from '@/dev/fixtures/profile';
import { refusalParams } from '@/features/account/failures';

import { portraitCrop, portraitPath, portraitResize } from '../portrait';
import {
  availabilityColumns,
  availabilityNow,
  availabilityValues,
  busyDraftDay,
  busyUntilRange,
  checkAbout,
  checkAvailability,
  checkTrade,
  choosePrimary,
  meterOf,
  resumeStep,
  stepFor,
  toggleOther,
  tradeValues,
  tradeWrites,
  type WorkerProfile,
} from '../worker-profile';

const blank: WorkerProfile = {
  ...kofiProfile,
  started: false,
  area: null,
  primaryTradeId: null,
  otherTradeIds: [],
  skillIds: [],
  workingDays: [],
  travelRadiusKm: null,
  dailyPesewas: null,
};

describe('where coming back opens', () => {
  it('opens the first step not yet saved', () => {
    expect(resumeStep(blank)).toBe('about');
    expect(resumeStep({ ...blank, started: true })).toBe('about');
    expect(resumeStep({ ...blank, started: true, area: kofiProfile.area })).toBe('trade');
    expect(resumeStep({ ...blank, started: true, area: kofiProfile.area, primaryTradeId: 'trade-mason' })).toBe('availability');
    expect(resumeStep({ ...kofiProfile, travelRadiusKm: null })).toBe('availability');
    expect(resumeStep(kofiProfile)).toBe('review');
  });

  it('knows which step holds each field', () => {
    expect(stepFor('portrait')).toBe('about');
    expect(stepFor('primary_trade')).toBe('trade');
    expect(stepFor('work_history')).toBe('trade');
    expect(stepFor('daily_rate')).toBe('availability');
  });
});

describe('the meter', () => {
  it('counts the fields filled out of thirteen, naming what is missing in order', () => {
    expect(meterOf({ missing: ['work_history', 'portrait'] })).toEqual({ filled: 11, total: 13, missing: ['portrait', 'work_history'] });
    expect(meterOf({ missing: [] })).toEqual({ filled: 13, total: 13, missing: [] });
  });
});

describe('About you', () => {
  it('needs a name and an area; the email is optional but must look like one', () => {
    expect(checkAbout({ name: 'Kofi Mensah', email: '', place: kofiProfile.area })).toEqual({});
    expect(checkAbout({ name: '  ', email: 'kofi@', place: null })).toEqual({ name: 'required', email: 'invalid', place: 'required' });
    expect(checkAbout({ name: 'K'.repeat(101), email: 'kofi@example.com', place: kofiProfile.area })).toEqual({ name: 'tooLong' });
  });

  it('says how to remove a saved email, rather than keeping it without a word', () => {
    expect(checkAbout({ name: 'Kofi Mensah', email: ' ', place: kofiProfile.area }, 'kofi@example.com')).toEqual({ email: 'removal' });
    expect(checkAbout({ name: 'Kofi Mensah', email: 'kofi@example.com', place: kofiProfile.area }, 'kofi@example.com')).toEqual({});
    expect(checkAbout({ name: 'Kofi Mensah', email: '', place: kofiProfile.area }, null)).toEqual({});
  });
});

describe('trades and skills', () => {
  it('needs a main trade, at most two more, and whole years', () => {
    expect(checkTrade(tradeValues(kofiProfile))).toEqual({});
    expect(checkTrade({ primary: null, others: ['a', 'b', 'c'], skills: [], years: '61', languages: [] })).toEqual({ primary: 'required', others: 'tooMany', years: 'invalid' });
  });

  it('moves a trade chosen as the main one out of the others', () => {
    expect(choosePrimary(tradeValues(kofiProfile), 'trade-tiler')).toMatchObject({ primary: 'trade-tiler', others: [] });
  });

  it('adds at most two other trades, and a trade taken off takes its skills', () => {
    const values = tradeValues(kofiProfile);
    const withCarpenter = toggleOther(values, 'trade-carpenter', profileSkills);
    expect(withCarpenter.others).toEqual(['trade-tiler', 'trade-carpenter']);
    expect(toggleOther(withCarpenter, 'trade-plumber', profileSkills)).toBe(withCarpenter);
    const withoutTiler = toggleOther(values, 'trade-tiler', profileSkills);
    expect(withoutTiler.others).toEqual([]);
    expect(withoutTiler.skills).not.toContain('skill-tiler-floors');
    expect(withoutTiler.skills).toContain('skill-mason-blockLaying');
  });

  it('writes in an order the database takes at every step', () => {
    const saved = { primaryTradeId: 'trade-mason', otherTradeIds: ['trade-tiler', 'trade-carpenter'], skillIds: ['skill-mason-blockLaying', 'skill-tiler-floors'] };
    // The tiler becomes the main trade, the carpenter goes, a plumber joins.
    const writes = tradeWrites(saved, { primary: 'trade-tiler', others: ['trade-mason', 'trade-plumber'], skills: ['skill-tiler-floors'], years: '', languages: [] });
    expect(writes).toEqual({
      removeTrades: ['trade-carpenter'],
      demote: 'trade-mason',
      promote: 'trade-tiler',
      addTrades: [{ tradeId: 'trade-plumber', primary: false }],
      removeSkills: ['skill-mason-blockLaying'],
      addSkills: [],
    });
    // A new main trade the worker didn't have is inserted as the main one, after the old one goes.
    expect(tradeWrites(saved, { primary: 'trade-welder', others: ['trade-tiler'], skills: [], years: '', languages: [] })).toMatchObject({
      removeTrades: ['trade-mason', 'trade-carpenter'],
      demote: null,
      promote: null,
      addTrades: [{ tradeId: 'trade-welder', primary: true }],
    });
  });
});

describe('availability', () => {
  it('needs days, a daily rate and a radius; the rest is optional', () => {
    expect(checkAvailability(availabilityValues(kofiProfile))).toEqual({});
    expect(checkAvailability({ days: [], jobTypes: [], daily: '', monthly: 'lots', radius: '', availableFrom: null, notes: 'x'.repeat(501) })).toEqual({
      days: 'required',
      daily: 'required',
      monthly: 'invalid',
      radius: 'required',
      notes: 'tooLong',
    });
    expect(checkAvailability({ ...availabilityValues(kofiProfile), daily: '0', radius: '201' })).toEqual({ daily: 'invalid', radius: 'invalid' });
  });

  it('saves the amounts in pesewas and an empty note as none', () => {
    expect(availabilityValues(kofiProfile).daily).toBe('150');
    expect(availabilityColumns({ ...availabilityValues(kofiProfile), daily: '150.50', monthly: '3,500', notes: '  ' })).toEqual({
      expected_daily_pesewas: 15050,
      expected_monthly_pesewas: 350000,
      travel_radius_km: 20,
      available_from: '2026-12-01',
      notes: null,
    });
  });

  it('is busy until a day from tomorrow to a year ahead, by the Ghana date', () => {
    expect(busyUntilRange(new Date('2026-11-30T23:30:00Z'))).toEqual({ first: '2026-12-01', last: '2027-11-30' });
  });

  it('opens the day chooser on the saved "Busy until" day only while it can still be chosen', () => {
    const busy = { kind: 'busy_until', until: '2026-12-08' } as const;
    expect(busyDraftDay(busy, new Date('2026-12-01T09:00:00Z'))).toBe('2026-12-08');
    expect(busyDraftDay(busy, new Date('2026-12-08T09:00:00Z'))).toBeNull();
    expect(busyDraftDay(busy, new Date('2026-12-09T09:00:00Z'))).toBeNull();
    expect(busyDraftDay({ kind: 'available_now' }, new Date('2026-12-01T09:00:00Z'))).toBeNull();
  });

  it('is available again once a "Busy until" day has passed', () => {
    const busy = { kind: 'busy_until', until: '2026-12-08' } as const;
    expect(availabilityNow(busy, new Date('2026-12-08T18:00:00Z'))).toBe(busy);
    expect(availabilityNow(busy, new Date('2026-12-09T08:00:00Z'))).toEqual({ kind: 'available_now' });
  });
});

describe('the portrait', () => {
  it('cuts the largest 3:4 rectangle at the centre and keeps it at most 600 by 800', () => {
    expect(portraitCrop(4000, 3000)).toEqual({ originX: 875, originY: 0, width: 2250, height: 3000 });
    expect(portraitCrop(3000, 4000)).toEqual({ originX: 0, originY: 0, width: 3000, height: 4000 });
    expect(portraitCrop(1000, 2000)).toEqual({ originX: 0, originY: 333, width: 1000, height: 1333 });
    expect(portraitResize(2250, 3000)).toEqual({ width: 600, height: 800 });
    expect(portraitResize(300, 400)).toBeNull();
    expect(portraitPath('user-1', 'file-1')).toBe('user-1/file-1.jpg');
  });
});

describe('a refusal’s params', () => {
  it('reads what wfp_refuse sends in the details', () => {
    const error = { code: 'profile_incomplete', message: 'profile_incomplete', details: JSON.stringify({ params: { missing: ['daily_rate'] }, request_id: null }) };
    expect(refusalParams(error)).toEqual({ missing: ['daily_rate'] });
    expect(refusalParams({ code: 'x', details: 'not json' })).toEqual({});
    expect(refusalParams(null)).toEqual({});
  });
});
