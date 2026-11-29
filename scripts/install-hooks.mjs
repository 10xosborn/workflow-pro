// Installs the repo's git hooks into the clone's own hooks folder (.git/hooks), where no checkout
// can remove them: a branch or an older commit without .githooks/pre-push is still guarded.
// Run it after cloning, and again whenever .githooks changes (githooks.test.mjs checks that the
// installed copies match):  node scripts/install-hooks.mjs
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
// git exits 1 when a config key isn't set.
const configured = (...args) => {
  try {
    return git('config', ...args);
  } catch {
    return '';
  }
};

// The common git dir is shared by every worktree of this clone.
const hooks = join(resolve(root, git('rev-parse', '--git-common-dir')), 'hooks');
const source = join(root, '.githooks');
const names = readdirSync(source);
mkdirSync(hooks, { recursive: true });
for (const name of names) {
  copyFileSync(join(source, name), join(hooks, name));
  chmodSync(join(hooks, name), 0o755);
}
// git reads core.hooksPath in place of .git/hooks, and the old setup pointed it at .githooks in
// the checkout. Unset it here; a value set anywhere else still wins, so say so.
configured('--local', '--unset-all', 'core.hooksPath');
console.log(`Installed ${names.join(', ')} into ${hooks}`);
const elsewhere = configured('--get', 'core.hooksPath');
if (elsewhere) {
  console.error(`warning: core.hooksPath is still set to ${elsewhere} outside this clone's config, so git runs the hooks there, not these`);
  process.exitCode = 1;
}
