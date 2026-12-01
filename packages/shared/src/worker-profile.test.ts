import { describe, expect, it } from '@jest/globals';

import { checkCustomSkill, checkHistory, checkNotes, meterFields, parseRadius, parseYears, publishFields, tidySkillName } from './worker-profile.ts';

describe('the worker profile rules', () => {
  it('counts thirteen fields, publishing needing five of them', () => {
    expect(meterFields).toHaveLength(13);
    expect(publishFields.every((field) => (meterFields as readonly string[]).includes(field))).toBe(true);
  });

  it('reads years from 0 to 60, as digits only', () => {
    expect(parseYears(' 6 ')).toBe(6);
    expect(parseYears('0')).toBe(0);
    expect(parseYears('60')).toBe(60);
    expect(parseYears('61')).toBeNull();
    expect(parseYears('-1')).toBeNull();
    expect(parseYears('2.5')).toBeNull();
    expect(parseYears('')).toBeNull();
  });

  it('reads a travel radius from 1 to 200 km', () => {
    expect(parseRadius('15')).toBe(15);
    expect(parseRadius('1')).toBe(1);
    expect(parseRadius('200')).toBe(200);
    expect(parseRadius('0')).toBeNull();
    expect(parseRadius('201')).toBeNull();
    expect(parseRadius('ten')).toBeNull();
  });

  it('tidies a custom skill as the database does, and checks its length and characters', () => {
    expect(tidySkillName('  Kerb   laying ')).toBe('Kerb laying');
    expect(checkCustomSkill('Kerb laying')).toBeNull();
    expect(checkCustomSkill(' x ')).toBe('length');
    expect(checkCustomSkill('a'.repeat(61))).toBe('length');
    expect(checkCustomSkill('Kerb\u0007laying')).toBe('characters');
  });

  it('checks a work-history entry, the town being optional', () => {
    expect(checkHistory({ role: 'Mason', company: 'Kasoa market stalls', years: '2', town: '' })).toEqual({});
    expect(checkHistory({ role: ' ', company: '', years: '', town: 'x'.repeat(81) })).toEqual({
      role: 'required',
      company: 'required',
      years: 'required',
      town: 'tooLong',
    });
    expect(checkHistory({ role: 'Mason', company: 'Site', years: '70', town: '' })).toEqual({ years: 'invalid' });
  });

  it('keeps notes to 500 characters', () => {
    expect(checkNotes('Has own tools')).toBeNull();
    expect(checkNotes('')).toBeNull();
    expect(checkNotes('x'.repeat(501))).toBe('tooLong');
  });
});
