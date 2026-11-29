import { describe, expect, it } from '@jest/globals';

import { checkReason, engagementContract, termsFrom, workSlab, type Engagement, type TermsRow, type WorkTerms } from '../my-work';

const row: TermsRow = {
  project_name: 'House at Kasoa',
  place_name: 'Kasoa',
  region: 'Central',
  client_name: 'Akosua Mensah',
  trade_key: 'mason',
  pay_basis: 'weekly',
  daily_rate_pesewas: null,
  weekly_wage_pesewas: 45000,
  working_days: 63,
  hours_start: '07:00:00',
  hours_end: '16:00:00',
  start_date: '2026-11-23',
};

describe("a crew member's terms", () => {
  it('read a weekly wage, the days from their mask, and the hours without seconds', () => {
    expect(termsFrom(row)).toEqual({
      projectName: 'House at Kasoa',
      area: { place: 'Kasoa', region: 'Central' },
      clientName: 'Akosua Mensah',
      trade: 'mason',
      pay: { basis: 'weekly', pesewas: 45000 },
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
      start: '07:00',
      end: '16:00',
      startDate: '2026-11-23',
    });
  });

  it('read a day rate, and keep no area or client name when there is none', () => {
    const terms = termsFrom({ ...row, pay_basis: 'daily', daily_rate_pesewas: 7000, weekly_wage_pesewas: null, place_name: null, region: null, client_name: null });
    expect(terms).toMatchObject({ pay: { basis: 'daily', pesewas: 7000 }, area: null, clientName: null });
  });
});

describe("a contract's slab before check-ins exist", () => {
  // Mon to Sat, 07:00 to 16:00, from Mon 23 Nov 2026.
  const terms: Pick<WorkTerms, 'days' | 'start' | 'end' | 'startDate'> = { days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], start: '07:00', end: '16:00', startDate: '2026-11-23' };

  it('says when the work starts while that day is ahead', () => {
    expect(workSlab(terms, new Date('2026-11-19T09:00:00Z'))).toEqual({ kind: 'starts', on: '2026-11-23T12:00:00Z' });
    expect(workSlab(terms, new Date('2026-11-22T23:59:00Z'))).toEqual({ kind: 'starts', on: '2026-11-23T12:00:00Z' });
  });

  it("gives today's hours on a working day, from the first day, until they end", () => {
    expect(workSlab(terms, new Date('2026-11-23T05:30:00Z'))).toEqual({ kind: 'today', start: '07:00', end: '16:00' });
    expect(workSlab(terms, new Date('2026-11-24T15:59:00Z'))).toEqual({ kind: 'today', start: '07:00', end: '16:00' });
  });

  it('gives the next working day once the hours have ended, and on a day off', () => {
    expect(workSlab(terms, new Date('2026-11-24T16:00:00Z'))).toEqual({ kind: 'next-day', on: '2026-11-25T12:00:00Z' });
    // Saturday evening and Sunday both look to Monday.
    expect(workSlab(terms, new Date('2026-11-28T17:00:00Z'))).toEqual({ kind: 'next-day', on: '2026-11-30T12:00:00Z' });
    expect(workSlab(terms, new Date('2026-11-29T10:00:00Z'))).toEqual({ kind: 'next-day', on: '2026-11-30T12:00:00Z' });
  });

  it('skips days off ahead too', () => {
    const fewDays = { ...terms, days: ['mon', 'wed', 'fri'] as WorkTerms['days'] };
    expect(workSlab(fewDays, new Date('2026-11-23T17:00:00Z'))).toEqual({ kind: 'next-day', on: '2026-11-25T12:00:00Z' });
    expect(workSlab(fewDays, new Date('2026-11-24T09:00:00Z'))).toEqual({ kind: 'next-day', on: '2026-11-25T12:00:00Z' });
  });

  it('with no first day recorded, goes by the working days alone', () => {
    expect(workSlab({ ...terms, startDate: null }, new Date('2026-11-19T09:00:00Z'))).toEqual({ kind: 'today', start: '07:00', end: '16:00' });
  });
});

describe('a confirmed engagement on the contract screen', () => {
  const engagement: Engagement = { contractId: 'contract-1', projectId: 'project-1', pilot: true, ...termsFrom(row) };

  it('has the terms and a fact, and no check-in or milestone before its first check-in', () => {
    const contract = engagementContract(engagement, new Date('2026-11-19T09:00:00Z'));
    expect(contract).toMatchObject({ projectName: 'House at Kasoa', clientName: 'Akosua Mensah', trade: 'mason', pilot: true, terms: engagement });
    expect(contract.slab).toEqual({ kind: 'starts', on: '2026-11-23T12:00:00Z' });
    expect(contract.today).toBeUndefined();
    expect(contract.current).toBeUndefined();
    expect([contract.spotsLeft, contract.prompts, contract.items, contract.issues]).toEqual([[], [], [], []]);
  });
});

describe('a note about terms that are not right', () => {
  it('needs something to say, in at most 500 characters, as the database counts them', () => {
    expect(checkReason('')).toBe('empty');
    expect(checkReason('   ')).toBe('empty');
    expect(checkReason('x'.repeat(501))).toBe('long');
    expect(checkReason(` ${'x'.repeat(500)} `)).toBeUndefined();
    // Postgres counts characters, not UTF-16 units: 300 characters from outside the basic plane fit.
    expect('𠀀'.repeat(300)).toHaveLength(600);
    expect(checkReason('𠀀'.repeat(300))).toBeUndefined();
  });
});
