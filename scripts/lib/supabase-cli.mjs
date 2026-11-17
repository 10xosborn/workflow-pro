// Runs the repo's pinned Supabase CLI (a dev dependency) for the root npm scripts (PLAN.md,
// section 2, developer commands).
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ensureLocalEnv } from './local-env.mjs';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function cliPath() {
  try {
    return join(dirname(createRequire(join(root, 'package.json')).resolve('supabase/package.json')), 'dist', 'supabase.js');
  } catch {
    console.error('error[supabase_cli_missing]: the Supabase CLI (the `supabase` dev dependency) is not installed');
    console.error('fix: npm ci');
    process.exit(1);
  }
}

// Starts `supabase <args>` from the repo root with this same Node and no shell in between, as
// expo-cli.mjs does for Expo. With `capture`, stdout comes back as text instead of printing.
export function runSupabase(args, { capture = false } = {}) {
  // The CLI won't load supabase/config.toml without the local hook secret (local-env.mjs).
  ensureLocalEnv(root);
  const result = spawnSync(process.execPath, [cliPath(), ...args], {
    cwd: root,
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    // The generated types grow with the schema; Node's default 1 MiB would cut them off.
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) console.error(result.error.message);
  return result;
}
