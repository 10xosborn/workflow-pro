import { describe, expect, it } from '@jest/globals';

import { checkProject, dayParts, minutesOf, parseGhanaPost, stepTime, workingDaysFrom, workingDaysMask, type ProjectInput } from './project.ts';

const form: ProjectInput = {
  name: 'House at Kasoa',
  placeId: 'place-1',
  address: '',
  ghanaPost: '',
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  start: '07:00',
  end: '16:00',
  yourName: null,
  endDate: null,
};

describe('working days', () => {
  it('counts Monday as 1 up to Sunday as 64, as the database does', () => {
    expect(workingDaysMask(['mon', 'tue', 'wed', 'thu', 'fri'])).toBe(31);
    expect(workingDaysMask(['mon', 'tue', 'wed', 'thu', 'fri', 'sat'])).toBe(63);
    expect(workingDaysMask(['sun'])).toBe(64);
    expect(workingDaysFrom(63)).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
  });
});

describe('times of day', () => {
  it('reads Postgres times with or without seconds', () => {
    expect(minutesOf('07:30')).toBe(450);
    expect(minutesOf('15:30:00')).toBe(930);
  });

  it('steps by half hours and stays within the day', () => {
    expect(stepTime('07:00', 1)).toBe('07:30');
    expect(stepTime('07:00', -2)).toBe('06:00');
    expect(stepTime('00:00', -1)).toBe('00:00');
    expect(stepTime('23:30', 1)).toBe('23:30');
  });
});

describe('GhanaPost GPS codes', () => {
  it('tidies the ways people type one', () => {
    expect(parseGhanaPost('GA-543-0125')).toEqual({ ok: true, code: 'GA-543-0125' });
    expect(parseGhanaPost('ga5430125')).toEqual({ ok: true, code: 'GA-543-0125' });
    expect(parseGhanaPost(' cg 0397 5028 ')).toEqual({ ok: true, code: 'CG-0397-5028' });
  });

  it('refuses what isn\'t one', () => {
    expect(parseGhanaPost('GA-54-0125')).toEqual({ ok: false });
    expect(parseGhanaPost('12-345-6789')).toEqual({ ok: false });
    expect(parseGhanaPost('Kasoa')).toEqual({ ok: false });
  });
});

describe('the project form', () => {
  it('gives the values the database takes', () => {
    expect(checkProject({ ...form, name: '  House  at Kasoa ', address: ' Behind the school ', ghanaPost: 'ga5430125', endDate: '2027-03-31' })).toEqual({
      ok: true,
      value: {
        name: 'House at Kasoa',
        placeId: 'place-1',
        addressText: 'Behind the school',
        ghanapostGps: 'GA-543-0125',
        workingDays: 31,
        start: '07:00',
        end: '16:00',
        yourName: null,
        endDate: '2027-03-31',
      },
    });
  });

  it('reports every problem at once', () => {
    expect(checkProject({ ...form, name: ' ', ghanaPost: 'nope', days: [], start: '16:00', end: '07:00', yourName: '' })).toEqual({
      ok: false,
      problems: { name: 'empty', ghanaPost: 'invalid', days: 'none_chosen', hours: 'end_before_start', yourName: 'empty' },
    });
  });

  it('holds the database\'s lengths', () => {
    expect(checkProject({ ...form, name: 'x'.repeat(81) })).toEqual({ ok: false, problems: { name: 'long' } });
    expect(checkProject({ ...form, address: 'x'.repeat(201) })).toEqual({ ok: false, problems: { address: 'long' } });
    expect(checkProject({ ...form, yourName: 'x'.repeat(101) })).toEqual({ ok: false, problems: { yourName: 'long' } });
    expect(checkProject({ ...form, name: 'x'.repeat(80) }).ok).toBe(true);
  });

  it('counts characters as the database does, not UTF-16 units', () => {
    // 41 characters from outside the basic plane are 82 UTF-16 units, and fit in 80 characters.
    expect('𠀀'.repeat(41)).toHaveLength(82);
    expect(checkProject({ ...form, name: '𠀀'.repeat(41) }).ok).toBe(true);
    expect(checkProject({ ...form, name: '𠀀'.repeat(81) })).toEqual({ ok: false, problems: { name: 'long' } });
  });

  it('names a control character as its own problem, not as length', () => {
    expect(checkProject({ ...form, name: 'House\u0007' })).toEqual({ ok: false, problems: { name: 'control' } });
    expect(checkProject({ ...form, address: 'Behind\u0000the school' })).toEqual({ ok: false, problems: { address: 'control' } });
    expect(checkProject({ ...form, yourName: 'Akosua\u001b' })).toEqual({ ok: false, problems: { yourName: 'control' } });
    // Tabs and line breaks are spacing, tidied to one space.
    expect(checkProject({ ...form, name: 'House\tat\nKasoa' })).toMatchObject({ ok: true, value: { name: 'House at Kasoa' } });
  });

  it('asks for the name only when told to', () => {
    const result = checkProject({ ...form, yourName: ' Akosua  Mensah ' });
    expect(result.ok && result.value.yourName).toBe('Akosua Mensah');
  });
});

describe('dayParts', () => {
  it('writes the working days as a run only when three or more follow on', () => {
    expect(dayParts(['mon', 'tue', 'wed', 'thu', 'fri'])).toEqual({ kind: 'range', from: 'mon', to: 'fri' });
    expect(dayParts(['sat', 'mon', 'tue', 'wed', 'thu', 'fri'])).toEqual({ kind: 'range', from: 'mon', to: 'sat' });
    expect(dayParts(['mon', 'wed', 'fri'])).toEqual({ kind: 'list', days: ['mon', 'wed', 'fri'] });
    expect(dayParts(['sat', 'sun'])).toEqual({ kind: 'list', days: ['sat', 'sun'] });
  });
});
