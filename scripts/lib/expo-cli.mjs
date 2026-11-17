// Runs the app's Expo CLI for the root npm scripts (PLAN.md, section 2, developer commands).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const mobileDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'mobile');

// Starts `expo <args>` in apps/mobile with this same Node and no shell in between. npm runs scripts
// through cmd.exe on Windows, where `npx` is a .cmd file that needs a shell, and a shell brings its
// own quoting rules (and Node's DEP0190 warning).
export function runExpo(args, env = process.env) {
  const cli = createRequire(join(mobileDir, 'package.json')).resolve('expo/bin/cli');
  return spawn(process.execPath, [cli, ...args], { cwd: mobileDir, stdio: 'inherit', env });
}
