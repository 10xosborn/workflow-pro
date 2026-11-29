// Fails when a pull request changes or removes an RPC its base branch has (PLAN.md section 15,
// rule 7: old app versions keep working). CI runs it on pull requests:
//   node scripts/rpc-signatures.mjs --base <git ref>
// It compares the committed generated types at that ref with the working tree's, which the
// database job has already checked against the migrations.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { signatureChanges } from './lib/rpc-signatures.mjs';
import { root } from './lib/supabase-cli.mjs';

const typesPath = 'packages/shared/src/database.types.ts';
const at = process.argv.indexOf('--base');
const base = at === -1 ? undefined : process.argv[at + 1];
if (!base) {
  console.error('error[rpc_base_missing]: no base to compare with');
  console.error('fix: node scripts/rpc-signatures.mjs --base origin/main');
  process.exit(1);
}

const shown = spawnSync('git', ['show', `${base}:${typesPath}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
// A base without the types file has no RPCs to keep.
const baseText = shown.status === 0 ? shown.stdout : '';
const headText = readFileSync(join(root, ...typesPath.split('/')), 'utf8');

const changes = signatureChanges(baseText, headText);
if (changes.length > 0) {
  for (const { name, kind } of changes) {
    console.error(`error[rpc_signature_${kind}]: ${name} is ${kind === 'changed' ? 'changed in place' : 'removed'}, and app versions in the field may still call it`);
    console.error(`fix: add ${name}_v2 and keep ${name} until min_app_version retires it`);
  }
  process.exit(1);
}
console.log(`No RPC changed in place since ${base}.`);
