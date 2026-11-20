import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { districtNames, districtsSql, placeRows, regionNames, seedSql } from './places.mjs';

const admin1 = ['GH.01\tGreater Accra\tGreater Accra\t2300569', 'GH.04\tCentral\tCentral\t2302353', 'NG.01\tAbia\tAbia\t2565340'].join('\n');
const row = (id, name, cls, code, region, lat, lon, admin2 = '', population = '0') =>
  [id, name, name, '', lat, lon, cls, code, 'GH', '', region, admin2, '', '', population, '', '0', 'Africa/Accra', '2026-01-01'].join('\t');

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
      { id: 1, name: 'Accra', region: '01', kind: 'town', lat: 5.55602, lon: -0.1969, district: null, population: null },
      { id: 2, name: 'Osu', region: '01', kind: 'area', lat: 5.55, lon: -0.18, district: null, population: null },
      { id: 3, name: 'Kasoa', region: '04', kind: 'town', lat: 5.53449, lon: -0.41679, district: null, population: null },
    ]);
  });

  it('quotes names safely and joins each place to its region in one insert', () => {
    const sql = seedSql([{ id: 9, name: "Akwa'man", region: '04', kind: 'area', lat: 5.5, lon: -0.4 }], regions, '2026-11-19');
    assert.match(sql, /\(9,'Akwa''man','04','a',-0\.4,5\.5\)/);
    assert.match(sql, /\('04', 'Central'\)/);
    assert.equal(sql.match(/insert into/g)?.length, 1);
  });
});

describe("the places' districts and populations from GeoNames", () => {
  const regions = regionNames(admin1);
  const admin2 = [
    'GH.04.220\tAwutu Senya East Municipal\tAwutu Senya East Municipal\t11789123',
    'GH.04.13609040\tGomoa Central\t  Gomoa Central District \t13609040',
    'GH.01.304\tAccra\tAccra\t7647121',
    `GH.01.305\tLong\t${'x'.repeat(80)}\t1`,
    `GH.01.306\tLonger\t${'x'.repeat(81)}\t2`,
    'GH.01.307\tBell\tBe\u0007ll\t3',
    'GH.01.308\tBlank\t \t4',
    'GH.01\tGreater Accra\tGreater Accra\t2300569',
    'GH.01.3 09\tSpaced\tSpaced\t5',
    'NG.01.101\tAba North\tAba North\t6',
  ].join('\n');
  const districts = districtNames(admin2);

  it('names districts by region and district code, from the ASCII name, trimmed', () => {
    assert.equal(districts.get('04.220'), 'Awutu Senya East Municipal');
    assert.equal(districts.get('04.13609040'), 'Gomoa Central District');
    assert.equal(districts.get('01.304'), 'Accra');
  });

  it("leaves out a name the places' district rule refuses and lines that aren't a Ghana district", () => {
    assert.equal(districts.get('01.305'), 'x'.repeat(80));
    assert.deepEqual([...districts.keys()].sort(), ['01.304', '01.305', '04.13609040', '04.220']);
  });

  it("gives each place its district code and its population, unknown for GeoNames' 0", () => {
    const gh = [
      row(1, 'Kasoa', 'P', 'PPL', '04', '5.53449', '-0.41679', '220', '86753'),
      row(2, 'Village', 'P', 'PPL', '04', '5.5', '-0.5', '13609040', '0'),
      row(3, 'Osu', 'P', 'PPLX', '01', '5.55', '-0.18', '', ''),
      row(4, 'Big', 'P', 'PPL', '01', '5.6', '-0.2', ' 304 ', '1.5e3'),
      ['5', 'Short', 'Short', '', '5.6', '-0.2', 'P', 'PPL', 'GH', '', '01'].join('\t'),
    ].join('\n');
    assert.deepEqual(
      placeRows(gh, regions).map(({ id, district, population }) => ({ id, district, population })),
      [
        { id: 1, district: '04.220', population: 86753 },
        { id: 2, district: '04.13609040', population: null },
        { id: 3, district: null, population: null },
        { id: 4, district: '01.304', population: null },
        { id: 5, district: null, population: null },
      ],
    );
  });

  const place = (id, district, population) => ({ id, name: `Place ${id}`, region: district?.slice(0, 2) ?? '04', kind: 'town', lat: 5.5, lon: -0.4, district, population });
  const sql = districtsSql(
    [
      place(9, '04.220', 86753),
      place(10, '04.999', 120),
      place(11, '04.221', null),
      place(12, null, null),
      place(13, '04.999', null),
      place(14, '04.220', null),
    ],
    new Map([...districts, ['04.221', "Akwa'man"]]),
    '2026-11-20',
  );
  const lines = sql.split('\n');
  const between = (start, end) => lines.slice(lines.indexOf(start) + 1, lines.indexOf(end));

  it('credits GeoNames and says when, how and from what it was made', () => {
    assert.match(sql, /^-- /);
    assert.match(sql, /GeoNames \(https:\/\/www\.geonames\.org\/, CC BY 4\.0/);
    for (const fact of ['2026-11-20', 'scripts/places-districts-from-geonames.mjs', 'GH.txt', 'admin1CodesASCII.txt', 'admin2Codes.txt']) {
      assert.ok(sql.includes(fact), `the header doesn't say ${fact}`);
    }
  });

  it('adds the population column, then sets both in one update by GeoNames id', () => {
    assert.ok(sql.includes('\nalter table public.places add column population integer check (population is null or population >= 0);\n'));
    assert.equal(sql.match(/^update /gm)?.length, 1);
    assert.match(sql, /^update public\.places p\nset district = d\.name, population = v\.population::integer\nfrom \(values$/m);
    assert.ok(sql.endsWith(') as d (code, name) on d.code = v.district_code\nwhere p.geonames_id = v.geonames_id;\n'));
  });

  it('lists the places as (GeoNames id, district code, population) rows, without a code that names no district or a place with neither', () => {
    assert.deepEqual(between('from (values', ') as v (geonames_id, district_code, population)'), [
      "(9,'04.220',86753),",
      '(10,null,120),',
      "(11,'04.221',null),",
      "(14,'04.220',null)",
    ]);
  });

  it('lists each district a place has once, by code, its name quoted safely', () => {
    assert.deepEqual(between('left join (values', ') as d (code, name) on d.code = v.district_code'), [
      "  ('04.220', 'Awutu Senya East Municipal'),",
      "  ('04.221', 'Akwa''man')",
    ]);
  });

  it('refuses to write an update that gives no place a district', () => {
    assert.throws(() => districtsSql([place(1, '04.999', 10)], districts, '2026-11-20'), /error\[places_no_districts\]/);
    assert.throws(() => districtsSql([], districts, '2026-11-20'), /error\[places_no_districts\]/);
  });
});
