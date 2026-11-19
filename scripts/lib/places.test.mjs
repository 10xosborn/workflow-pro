import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { placeRows, regionNames, seedSql } from './places.mjs';

const admin1 = ['GH.01\tGreater Accra\tGreater Accra\t2300569', 'GH.04\tCentral\tCentral\t2302353', 'NG.01\tAbia\tAbia\t2565340'].join('\n');
const row = (id, name, cls, code, region, lat, lon) =>
  [id, name, name, '', lat, lon, cls, code, 'GH', '', region, '', '', '', '0', '', '0', 'Africa/Accra', '2026-01-01'].join('\t');

describe('the places seed from GeoNames', () => {
  const regions = regionNames(admin1);

  it("reads only Ghana's regions", () => {
    assert.deepEqual([...regions], [
      ['01', 'Greater Accra'],
      ['04', 'Central'],
    ]);
  });

  it('keeps living places, marks a section of a town as an area, and drops the rest', () => {
    const gh = [
      row(3, "Kasoa", 'P', 'PPL', '04', '5.53449', '-0.41679'),
      row(1, 'Accra', 'P', 'PPLC', '01', '5.55602', '-0.1969'),
      row(2, 'Osu', 'P', 'PPLX', '01', '5.55', '-0.18'),
      row(4, 'Old Ningo', 'P', 'PPLH', '01', '5.75', '0.1'),
      row(5, 'Volta Lake', 'H', 'LK', '08', '7.5', '0.0'),
      row(6, 'Nowhere', 'P', 'PPL', '99', '6.0', '-1.0'),
      row(7, 'Off the map', 'P', 'PPL', '01', '40.0', '-1.0'),
    ].join('\n');
    assert.deepEqual(placeRows(gh, regions), [
      { id: 1, name: 'Accra', region: '01', kind: 'town', lat: 5.55602, lon: -0.1969 },
      { id: 2, name: 'Osu', region: '01', kind: 'area', lat: 5.55, lon: -0.18 },
      { id: 3, name: 'Kasoa', region: '04', kind: 'town', lat: 5.53449, lon: -0.41679 },
    ]);
  });

  it('quotes names safely and joins each place to its region in one insert', () => {
    const sql = seedSql([{ id: 9, name: "Akwa'man", region: '04', kind: 'area', lat: 5.5, lon: -0.4 }], regions, '2026-11-19');
    assert.match(sql, /\(9,'Akwa''man','04','a',-0\.4,5\.5\)/);
    assert.match(sql, /\('04', 'Central'\)/);
    assert.equal(sql.match(/insert into/g)?.length, 1);
  });
});
