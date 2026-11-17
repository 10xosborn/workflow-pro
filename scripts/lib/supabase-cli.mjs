// Runs the repo's pinned Supabase CLI (a dev dependency) for the root npm scripts (PLAN.md,
// section 2, developer commands).
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Starts `supabase <args>` from the repo root with this same Node and no shell in between, as
// expo-cli.mjs does for Expo. With `capture`, stdout comes back as text instead of printing.
export function runSupabase(args, { capture = false } = {}) {
  const cli = join(dirname(createRequire(join(root, 'package.json')).resolve('supabase/package.json')), 'dist', 'supabase.js');
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
  });
}
