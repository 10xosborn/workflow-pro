// GeoNames' Ghana file into the `places` seed (scripts/places-from-geonames.mjs) and the later
// migration that gives each place its district and population
// (scripts/places-districts-from-geonames.mjs). Pure functions, so a test can feed them a few lines.

// Feature codes in class P (populated places) that no longer name a place someone lives in.
const gone = new Set(['PPLH', 'PPLQ', 'PPLW', 'PPLCH']);

// The longest district name places_district_check allows.
const districtMax = 80;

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

// Ghana's districts by region and district code ("04.220" -> "Awutu Senya East Municipal"), from
// admin2Codes.txt's ASCII names. A name places_district_check would refuse (empty, longer than 80
// characters) or with a control character is left out.
export function districtNames(admin2Text) {
  const districts = new Map();
  for (const line of admin2Text.split(/\r?\n/)) {
    const [key, , asciiName] = line.split('\t');
    const match = /^GH\.(\d{2})\.([0-9A-Za-z]+)$/.exec(key ?? '');
    const name = asciiName?.trim() ?? '';
    if (!match || !name || [...name].length > districtMax || /\p{Cc}/u.test(name)) continue;
    districts.set(`${match[1]}.${match[2]}`, name);
  }
  return districts;
}

// GeoNames gives a population as whole digits, and 0 when it doesn't know one, so 0, an empty field
// or anything else is unknown (null). So is a number too big for the column's integer.
function population(field) {
  const text = field?.trim() ?? '';
  const value = /^\d+$/.test(text) ? Number(text) : 0;
  return value > 0 && value <= 2147483647 ? value : null;
}

// The populated places in GH.txt, each with its GeoNames id, name, region code, kind ("area" for a
// section of a town, PPLX; otherwise "town"), point, district code ("<admin1>.<admin2>", which
// districtNames() names; null when GeoNames gives none) and population (null when unknown). Rows
// without a known region or a usable point are left out.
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
    const admin2 = f[11]?.trim();
    rows.push({
      id,
      name,
      region,
      kind: f[7] === 'PPLX' ? 'area' : 'town',
      lat,
      lon,
      district: admin2 ? `${region}.${admin2}` : null,
      population: population(f[14]),
    });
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

const byCode = new Intl.Collator('en', { numeric: true }).compare;

// The update that gives the seeded places their district and population, in a migration of its own
// because the seed is applied and immutable: the population column, then one update by GeoNames id
// from compact (geonames_id, district code, population) rows joined to one list of district names.
// A place whose code admin2Codes.txt doesn't list under its region gets no district, and a place
// with neither a district nor a population is left out, as there is nothing to set.
export function districtsSql(rows, districts, generatedOn) {
  const updates = rows
    .map((r) => ({ id: r.id, code: districts.has(r.district) ? r.district : null, population: r.population }))
    .filter((u) => u.code !== null || u.population !== null);
  const codes = [...new Set(updates.map((u) => u.code).filter((code) => code !== null))].sort(byCode);
  if (codes.length === 0) {
    throw new Error("error[places_no_districts]: no place has a district, so the files may not be GeoNames' GH.txt and admin2Codes.txt");
  }
  const placeValues = updates.map((u) => `(${u.id},${u.code === null ? 'null' : quote(u.code)},${u.population ?? 'null'})`).join(',\n');
  const districtValues = codes.map((code) => `(${quote(code)}, ${quote(districts.get(code))})`).join(',\n  ');
  return `-- Each place's district and population (the owner's answer of 20 Nov 2026 in docs/DECISIONS.md,
-- "Ranking and districts now"), from GeoNames (https://www.geonames.org/, CC BY 4.0; the app's legal
-- screen credits it). Generated on ${generatedOn} by scripts/places-districts-from-geonames.mjs from
-- GH.txt, admin1CodesASCII.txt and admin2Codes.txt, with the seed's rules for which places there
-- are (20261119090100_places_seed.sql), matched by GeoNames id. A district is admin2Codes.txt's
-- ASCII name for the place's region and district codes, so towns with the same name can be told
-- apart. GeoNames gives 0 for a population it doesn't know, which stays empty; a place with neither
-- is left out. Generated once; an update goes in a new migration.
alter table public.places add column population integer check (population is null or population >= 0);

update public.places p
set district = d.name, population = v.population::integer
from (values
${placeValues}
) as v (geonames_id, district_code, population)
left join (values
  ${districtValues}
) as d (code, name) on d.code = v.district_code
where p.geonames_id = v.geonames_id;
`;
}
