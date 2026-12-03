import { describe, expect, it } from '@jest/globals';

import { checkCompanyName } from '../employer';
import { checkOrgProfile, problemsAfterChange, websiteOf, type OrgProfileValues } from '../employer-profile';

const blank: OrgProfileValues = {
  name: '',
  industry: '',
  size: null,
  addressText: '',
  place: null,
  website: '',
  description: '',
  projectTypes: [],
  registrationNumber: '',
  tin: '',
};
const kasoa = { id: 'kasoa', name: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' };

describe("a company's name", () => {
  it('is tidied, and must be there, short enough and plain', () => {
    expect(checkCompanyName('  Mensah   Builders  Ltd ')).toEqual({ ok: true, name: 'Mensah Builders Ltd' });
    expect(checkCompanyName('   ')).toEqual({ ok: false, problem: 'empty' });
    expect(checkCompanyName('B'.repeat(121))).toEqual({ ok: false, problem: 'long' });
    expect(checkCompanyName('Mensah\u0007Ltd')).toEqual({ ok: false, problem: 'control' });
  });
});

describe('the employer profile', () => {
  it("gives a company's values as update_organization takes them", () => {
    const checked = checkOrgProfile('company', {
      ...blank,
      name: ' Mensah Builders Ltd ',
      industry: ' Building ',
      size: 'eleven_to_fifty',
      addressText: ' 12 Ring Road, Kasoa ',
      place: kasoa,
      website: 'mensahbuilders.com.gh',
      description: '  Houses and shops\naround Kasoa.  ',
      projectTypes: ['houses', 'commercial'],
      registrationNumber: ' cs123456789 ',
      tin: 'c0012345678',
    });
    expect(checked).toEqual({
      ok: true,
      args: {
        name: 'Mensah Builders Ltd',
        industry: 'Building',
        size: 'eleven_to_fifty',
        addressText: '12 Ring Road, Kasoa',
        placeId: 'kasoa',
        website: 'https://mensahbuilders.com.gh',
        description: 'Houses and shops\naround Kasoa.',
        projectTypes: ['houses', 'commercial'],
        registrationNumber: 'CS123456789',
        tin: 'C0012345678',
      },
    });
  });

  it('reports every problem at once, as the database would refuse them', () => {
    expect(
      checkOrgProfile('company', {
        ...blank,
        name: '',
        industry: 'B',
        addressText: 'Ka',
        website: 'not a site',
        description: 'x'.repeat(501),
        registrationNumber: 'CS 12',
        tin: 'C12345',
      }),
    ).toEqual({
      ok: false,
      problems: { name: 'empty', industry: 'short', addressText: 'short', website: 'invalid', description: 'long', registrationNumber: 'invalid', tin: 'invalid' },
    });
  });

  it("takes only an individual's town and note, and leaves the company fields empty", () => {
    expect(checkOrgProfile('individual', { ...blank, name: 'ignored', tin: 'bad', place: kasoa, description: ' Building a house in Kasoa. ' })).toEqual({
      ok: true,
      args: {
        name: null,
        industry: null,
        size: null,
        addressText: null,
        placeId: 'kasoa',
        website: null,
        description: 'Building a house in Kasoa.',
        projectTypes: [],
        registrationNumber: null,
        tin: null,
      },
    });
  });

  it('adds https:// to a website typed without it, and leaves none as none', () => {
    expect(websiteOf(' mensah.com ')).toBe('https://mensah.com');
    expect(websiteOf('http://mensah.com/about')).toBe('http://mensah.com/about');
    expect(websiteOf('  ')).toBeNull();
  });

  it("clears a field's problem once that field changes, and keeps the rest", () => {
    const before = { ...blank, tin: 'C1' };
    expect(problemsAfterChange({ name: 'empty', tin: 'invalid' }, before, { ...before, tin: 'C0012345678' })).toEqual({ name: 'empty' });
  });
});
