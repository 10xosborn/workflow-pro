// Writes the migration that gives each seeded place its district and population, from GeoNames'
// Ghana files (the owner's answer of 20 Nov 2026 in docs/DECISIONS.md, "Ranking and districts
// now"). GeoNames data is CC BY 4.0 (https://www.geonames.org/), so the app's legal screen credits
// it.
//
// Usage: node scripts/places-districts-from-geonames.mjs <GH.txt> <admin1CodesASCII.txt> <admin2Codes.txt> <out.sql>
// First download GH.zip (and unzip it), admin1CodesASCII.txt and admin2Codes.txt from
// https://download.geonames.org/export/dump/. The places are chosen by the seed's own rules
// (scripts/places-from-geonames.mjs) and matched by GeoNames id. Run once: the migration it writes
// is immutable after it is applied, and a later update goes in a new migration.
import { readFileSync, writeFileSync } from 'node:fs';

import { districtNames, districtsSql, placeRows, regionNames } from './lib/places.mjs';

const [ghPath, admin1Path, admin2Path, outPath] = process.argv.slice(2);
if (!ghPath || !admin1Path || !admin2Path || !outPath) {
  console.error('error[places_args]: node scripts/places-districts-from-geonames.mjs <GH.txt> <admin1CodesASCII.txt> <admin2Codes.txt> <out.sql>');
  process.exit(1);
}

const regions = regionNames(readFileSync(admin1Path, 'utf8'));
const districts = districtNames(readFileSync(admin2Path, 'utf8'));
const rows = placeRows(readFileSync(ghPath, 'utf8'), regions);
let sql;
try {
  sql = districtsSql(rows, districts, new Date().toISOString().slice(0, 10));
} catch (error) {
  console.error(error.message);
  console.error("fix: pass GeoNames' GH.txt, admin1CodesASCII.txt and admin2Codes.txt, in that order");
  process.exit(1);
}
writeFileSync(outPath, sql);
const withDistrict = rows.filter((r) => districts.has(r.district));
const withPopulation = rows.filter((r) => r.population !== null);
const named = new Set(withDistrict.map((r) => r.district));
console.log(
  `wrote ${withDistrict.length} of ${rows.length} places with a district (${named.size} districts) and ${withPopulation.length} with a population to ${outPath}`,
);
