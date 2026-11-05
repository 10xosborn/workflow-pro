// Checks .githooks/pre-push against a throwaway repo: a push that would update main, force-update
// or delete a branch is refused, however the command is spelled; ordinary branch pushes go through.
// Value: protects=main changes only through PRs and nothing is force-pushed or deleted, even when
// a push is spelled HEAD:main, +branch or :branch; fails_when=the hook misses a refspec form or
// refuses an ordinary push; why_new=permission rules can't see what a push actually changes;
// seam=none; no_claim=pushes made with --no-verify, which the settings deny
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hooks = join(root, '.githooks').split('\\').join('/');

describe('.githooks/pre-push', () => {
  let temp;
  let work;
  let counter = 0;
  const git = (...args) => spawnSync('git', args, { cwd: work, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
  const commit = () => {
    counter += 1;
    writeFileSync(join(work, 'notes.md'), `Note ${counter}.\n`);
    git('add', '-A');
    git('commit', '--quiet', '-m', `docs: note ${counter}`);
  };
  const refused = (args, reason) => {
    const run = git('push', '--quiet', ...args);
    assert.notEqual(run.status, 0, `git push ${args.join(' ')} went through`);
    assert.match(run.stderr, reason, `git push ${args.join(' ')}`);
  };

  before(() => {
    temp = mkdtempSync(join(tmpdir(), 'wfp-hooks-'));
    work = join(temp, 'work');
    const origin = join(temp, 'origin.git');
    spawnSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', origin]);
    spawnSync('git', ['init', '--quiet', '--initial-branch=main', work]);
    git('config', 'user.name', 'Owner');
    git('config', 'user.email', 'owner@example.com');
    git('remote', 'add', 'origin', origin.split('\\').join('/'));
    commit();
    git('push', '--quiet', '-u', 'origin', 'main');
    git('config', 'core.hooksPath', hooks);
    git('switch', '--quiet', '-c', 'feature');
    commit();
  });

  after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  it('lets a new branch and a fast-forward through', () => {
    assert.equal(git('push', '--quiet', '-u', 'origin', 'feature').status, 0);
    commit();
    assert.equal(git('push', '--quiet').status, 0);
  });

  it('refuses to update main, however the push is spelled', () => {
    refused(['origin', 'HEAD:main'], /refusing to update main/);
    refused(['origin', 'feature:refs/heads/main'], /refusing to update main/);
    git('switch', '--quiet', 'main');
    commit();
    refused([], /refusing to update main/);
    refused(['origin', 'main'], /refusing to update main/);
    git('switch', '--quiet', 'feature');
  });

  it('refuses a force push, including a + refspec', () => {
    git('commit', '--quiet', '--amend', '-m', 'docs: rewritten note');
    refused(['--force', 'origin', 'feature'], /refusing to force-update refs\/heads\/feature/);
    refused(['origin', '+feature'], /refusing to force-update refs\/heads\/feature/);
  });

  it('refuses to delete a branch', () => {
    refused(['origin', '--delete', 'feature'], /refusing to delete refs\/heads\/feature/);
    refused(['origin', ':feature'], /refusing to delete refs\/heads\/feature/);
  });
});
