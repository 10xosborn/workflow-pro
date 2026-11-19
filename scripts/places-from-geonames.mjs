// Writes the `places` seed migration from GeoNames' Ghana file (PLAN.md section 4.2: `places`
// replaces a paid geocoding API; P2 build sheet, step 1). GeoNames data is CC BY 4.0
// (https://www.geonames.org/), so the app's legal screen credits it.
//
// Usage: node scripts/places-from-geonames.mjs <GH.txt> <admin1CodesASCII.txt> <out.sql>
// First download GH.zip (and unzip it) and admin1CodesASCII.txt from
// https://download.geonames.org/export/dump/. Run once: the migration it writes is immutable after
// it is applied, and a later update goes in a new migration.
import { readFileSync, writeFileSync } from 'node:fs';

import { placeRows, regionNames, seedSql } from './lib/places.mjs';

const [ghPath, admin1Path, outPath] = process.argv.slice(2);
if (!ghPath || !admin1Path || !outPath) {
  console.error('error[places_args]: node scripts/places-from-geonames.mjs <GH.txt> <admin1CodesASCII.txt> <out.sql>');
  process.exit(1);
}

const regions = regionNames(readFileSync(admin1Path, 'utf8'));
const rows = placeRows(readFileSync(ghPath, 'utf8'), regions);
writeFileSync(outPath, seedSql(rows, regions, new Date().toISOString().slice(0, 10)));
console.log(`wrote ${rows.length} places in ${regions.size} regions to ${outPath}`);
