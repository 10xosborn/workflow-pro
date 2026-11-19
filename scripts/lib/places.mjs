// GeoNames' Ghana file into the `places` seed (scripts/places-from-geonames.mjs). Pure functions,
// so a test can feed them a few lines.

// Feature codes in class P (populated places) that no longer name a place someone lives in.
const gone = new Set(['PPLH', 'PPLQ', 'PPLW', 'PPLCH']);

// Ghana's regions by admin1 code ("01" -> "Greater Accra"), from admin1CodesASCII.txt.
export function regionNames(admin1Text) {
  const regions = new Map();
  for (const line of admin1Text.split(/\r?\n/)) {
    const [key, , asciiName] = line.split('\t');
    const match = /^GH\.(\d{2})$/.exec(key ?? '');
    if (match && asciiName) regions.set(match[1], asciiName.trim());
  }
  return regions;
}

// The populated places in GH.txt, each with its GeoNames id, name, region code, kind ("area" for a
// section of a town, PPLX; otherwise "town") and point. Rows without a known region or a usable
// point are left out.
export function placeRows(ghText, regions) {
  const rows = [];
  for (const line of ghText.split(/\r?\n/)) {
    const f = line.split('\t');
    if (f.length < 11 || f[6] !== 'P' || gone.has(f[7])) continue;
    const id = Number(f[0]);
    const name = f[1].trim();
    const lat = Number(f[4]);
    const lon = Number(f[5]);
    const region = f[10];
    if (!Number.isInteger(id) || !name || !regions.has(region)) continue;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 4 || lat > 12 || lon < -4 || lon > 2) continue;
    rows.push({ id, name, region, kind: f[7] === 'PPLX' ? 'area' : 'town', lat, lon });
  }
  rows.sort((a, b) => a.id - b.id);
  return rows;
}

const quote = (text) => `'${text.replaceAll("'", "''")}'`;

// One insert: the places as compact value rows, joined to the region names, with the point built in
// SQL, so the file stays small enough to read.
export function seedSql(rows, regions, generatedOn) {
  const regionValues = [...regions].map(([code, name]) => `(${quote(code)}, ${quote(name)})`).join(',\n  ');
  const placeValues = rows
    .map((r) => `(${r.id},${quote(r.name)},${quote(r.region)},${r.kind === 'area' ? "'a'" : "'t'"},${r.lon},${r.lat})`)
    .join(',\n');
  return `-- Ghana's populated places (PLAN.md section 4.2; P2 build sheet, step 1), from GeoNames
-- (https://www.geonames.org/, CC BY 4.0; the app's legal screen credits it). Generated on
-- ${generatedOn} by scripts/places-from-geonames.mjs from GH.txt and admin1CodesASCII.txt: feature
-- class P, without historical, abandoned or destroyed places. A section of a town (PPLX) is an
-- area; the rest are towns. Generated once; an update goes in a new migration.
insert into public.places (geonames_id, name, region, kind, point)
select v.geonames_id, v.name, r.name, (case v.kind when 'a' then 'area' else 'town' end)::public.place_kind,
       extensions.st_setsrid(extensions.st_makepoint(v.lon, v.lat), 4326)::extensions.geography
from (values
${placeValues}
) as v (geonames_id, name, region_code, kind, lon, lat)
join (values
  ${regionValues}
) as r (code, name) on r.code = v.region_code;
`;
}
