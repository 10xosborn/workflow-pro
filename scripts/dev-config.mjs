// The hosted dev project's settings (PLAN.md, section 2): supabase/config.toml, minus the parts that
// only make sense for the local stack (scripts/lib/hosted-config.mjs says which, and why).
//   npm run dev:config            show what differs on the dev project; changes nothing
//   npm run dev:config -- --push  apply it; the CLI shows each part's changes and asks first
// It works on the project this PC's CLI is linked to, which is only ever the dev project, and
// refuses a linked project whose name doesn't say dev.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { devChanges, hostedConfig } from './lib/hosted-config.mjs';
import { root, runSupabase } from './lib/supabase-cli.mjs';

const link = "npx supabase login, then npx supabase link --project-ref <the dev project's Reference ID>";
const linked = join(root, 'supabase', '.temp', 'linked-project.json');
if (!existsSync(linked)) {
  console.error("error[dev_not_linked]: this PC's Supabase CLI isn't linked to the hosted dev project");
  console.error(`fix: ${link}`);
  process.exit(1);
}
const project = JSON.parse(readFileSync(linked, 'utf8'));
if (!/\bdev\b/i.test(project.name ?? '') || !project.ref) {
  console.error(`error[dev_only]: the CLI is linked to "${project.name ?? 'an unnamed project'}", and this changes the dev project only`);
  console.error(`fix: ${link}`);
  process.exit(1);
}

const push = process.argv.includes('--push');
const passOn = process.argv.slice(2).filter((arg) => arg !== '--push');
const workdir = mkdtempSync(join(tmpdir(), 'wfp-dev-config-'));
let status = 1;
try {
  mkdirSync(join(workdir, 'supabase'));
  const local = readFileSync(join(root, 'supabase', 'config.toml'), 'utf8');
  writeFileSync(join(workdir, 'supabase', 'config.toml'), hostedConfig(local, devChanges));
  // The email templates, at the paths config.toml gives them.
  cpSync(join(root, 'supabase', 'templates'), join(workdir, 'supabase', 'templates'), { recursive: true });
  status = runSupabase(['config', push ? 'push' : 'diff', '--workdir', workdir, '--project-ref', project.ref, ...passOn]).status ?? 1;
} finally {
  rmSync(workdir, { recursive: true, force: true });
}
process.exit(status);
