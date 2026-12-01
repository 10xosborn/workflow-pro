// Writes the database's TypeScript types into packages/shared (PLAN.md, section 16, Phase 0 step 4).
//   npm run gen:types              write packages/shared/src/database.types.ts from the local database
//   npm run gen:types -- --check   exit 1 if that file doesn't match the local database (CI)
// Node writes the file as UTF-8, because PowerShell 5.1's `>` would write UTF-16 (PLAN.md, section 2).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { root, runSupabase } from './lib/supabase-cli.mjs';

const typesPath = 'packages/shared/src/database.types.ts';
const typesFile = join(root, ...typesPath.split('/'));

const result = runSupabase(['gen', 'types', 'typescript', '--local', '--schema', 'public'], { capture: true });
if (result.status !== 0 || !result.stdout) {
  console.error('error[gen_types_failed]: supabase gen types failed (the CLI printed why, above)');
  console.error('fix: npm run db:start (with Docker Desktop running), then npm run gen:types');
  process.exit(1);
}
const types = result.stdout.replace(/\r\n/g, '\n');
// The types are compared without spaces at line ends or blank lines at either end: drift is a
// change in what the types say, and a copy can lose that whitespace without changing anything.
const normalise = (text) =>
  text
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();

if (process.argv.includes('--check')) {
  let committed = '';
  try {
    committed = readFileSync(typesFile, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    // A missing file is drift too.
  }
  if (normalise(committed) !== normalise(types)) {
    console.error(`error[types_drift]: ${typesPath} doesn't match the local database`);
    console.error('fix: npm run gen:types, then commit the file');
    console.error(`--- what npm run gen:types writes to ${typesPath} ---`);
    console.error(types);
    // Not process.exit(1): it can end the process before a piped stderr (CI's log) takes the
    // whole file, which then stops partway through.
    process.exitCode = 1;
  } else {
    console.log(`${typesPath} matches the local database`);
  }
} else {
  writeFileSync(typesFile, types);
  console.log(`Wrote ${typesPath}`);
}
