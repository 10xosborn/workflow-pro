import { describe, expect, it } from '@jest/globals';

import { formatGhanaPhone, parseGhanaPhone } from './phone';

describe('parseGhanaPhone', () => {
  it.each([
    ['024 123 4567'],
    ['0241234567'],
    ['+233 24 123 4567'],
    ['+233241234567'],
    ['233241234567'],
    ['00233241234567'],
    ['+233 024 123 4567'],
    ['024-123-4567'],
    ['(024) 123 4567'],
    ['241234567'],
  ])('reads %s as +233241234567', (input) => {
    expect(parseGhanaPhone(input)).toEqual({ ok: true, e164: '+233241234567' });
  });

  it('takes every mobile range, 2x and 5x', () => {
    expect(parseGhanaPhone('020 000 0001')).toEqual({ ok: true, e164: '+233200000001' });
    expect(parseGhanaPhone('059 876 5432')).toEqual({ ok: true, e164: '+233598765432' });
  });

  it('says what is wrong with anything else', () => {
    expect(parseGhanaPhone('   ')).toEqual({ ok: false, problem: 'empty' });
    expect(parseGhanaPhone('024 123 456')).toEqual({ ok: false, problem: 'wrong_length' });
    expect(parseGhanaPhone('024 123 45678')).toEqual({ ok: false, problem: 'wrong_length' });
    expect(parseGhanaPhone('024 ABC 4567')).toEqual({ ok: false, problem: 'not_digits' });
    expect(parseGhanaPhone('+44 7700 900123')).toEqual({ ok: false, problem: 'not_ghana' });
    expect(parseGhanaPhone('0044 7700 900123')).toEqual({ ok: false, problem: 'not_ghana' });
    expect(parseGhanaPhone('030 212 3456')).toEqual({ ok: false, problem: 'not_mobile' });
  });
});

describe('formatGhanaPhone', () => {
  it('writes a Ghana number the way people write it at home', () => {
    expect(formatGhanaPhone('+233241234567')).toBe('024 123 4567');
  });

  it('shows any other number as given', () => {
    expect(formatGhanaPhone('+447700900123')).toBe('+447700900123');
  });
});
