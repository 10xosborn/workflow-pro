// Checks .githooks/pre-push against a throwaway repo: a push that would update main, force-update
// a branch, move a tag or delete a ref is refused, however the command is spelled, and ordinary
// branch pushes go through. Also checks scripts/install-hooks.mjs, which puts the hooks where no
// checkout can remove them.
// Value: protects=main changes only through PRs and nothing is force-pushed or deleted, even when
// a push is spelled HEAD:main, +branch or :branch; fails_when=the hook misses a refspec form or
// refuses an ordinary push; why_new=permission rules can't see what a push actually changes;
// seam=none; no_claim=pushes made with --no-verify, which the settings deny
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const slashed = (path) => path.split('\\').join('/');

// A throwaway origin and clone whose git reads no config but its own: git's own variables are
// dropped (a git hook that runs these tests sets them to its repo), and the global and system
// config files are skipped.
function scratchRepo() {
  const temp = mkdtempSync(join(tmpdir(), 'wfp-hooks-'));
  const work = join(temp, 'work');
  const gitconfig = join(temp, 'gitconfig');
  writeFileSync(gitconfig, '');
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: gitconfig,
  };
  const git = (...args) => spawnSync('git', args, { cwd: work, encoding: 'utf8', env });
  let counter = 0;
  const commit = () => {
    counter += 1;
    writeFileSync(join(work, 'notes.md'), `Note ${counter}.\n`);
    git('add', '-A');
    git('commit', '--quiet', '-m', `docs: note ${counter}`);
  };
  mkdirSync(work);
  spawnSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', join(temp, 'origin.git')], { env });
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'user.name', 'Owner');
  git('config', 'user.email', 'owner@example.com');
  git('remote', 'add', 'origin', slashed(join(temp, 'origin.git')));
  return { temp, work, env, git, commit, remove: () => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) };
}

describe('.githooks/pre-push', () => {
  let repo;
  const refused = (args, reason) => {
    const run = repo.git('push', '--quiet', ...args);
    assert.notEqual(run.status, 0, `git push ${args.join(' ')} went through`);
    assert.match(run.stderr, reason, `git push ${args.join(' ')}`);
  };

  // Every test starts on `feature`, which origin has, and leaves the clone there.
  before(() => {
    repo = scratchRepo();
    repo.commit();
    repo.git('push', '--quiet', '-u', 'origin', 'main');
    repo.git('config', 'core.hooksPath', slashed(join(root, '.githooks')));
    repo.git('switch', '--quiet', '-c', 'feature');
    repo.commit();
    assert.equal(repo.git('push', '--quiet', '-u', 'origin', 'feature').status, 0, 'the first push of a branch was refused');
  });

  after(() => repo.remove());

  it('lets a new branch and a fast-forward through', () => {
    repo.git('switch', '--quiet', '-c', 'topic');
    repo.commit();
    assert.equal(repo.git('push', '--quiet', '-u', 'origin', 'topic').status, 0);
    repo.commit();
    assert.equal(repo.git('push', '--quiet').status, 0);
    repo.git('switch', '--quiet', 'feature');
  });

  it('refuses to update main, however the push is spelled', () => {
    refused(['origin', 'HEAD:main'], /refusing to update main/);
    refused(['origin', 'feature:refs/heads/main'], /refusing to update main/);
    repo.git('switch', '--quiet', 'main');
    repo.commit();
    refused([], /refusing to update main/);
    refused(['origin', 'main'], /refusing to update main/);
    repo.git('switch', '--quiet', 'feature');
  });

  it('refuses a force push, including a + refspec', () => {
    repo.git('switch', '--quiet', '-c', 'rewritten');
    repo.commit();
    assert.equal(repo.git('push', '--quiet', '-u', 'origin', 'rewritten').status, 0);
    repo.git('commit', '--quiet', '--amend', '-m', 'docs: rewritten note');
    refused(['--force', 'origin', 'rewritten'], /refusing to force-update refs\/heads\/rewritten/);
    refused(['origin', '+rewritten'], /refusing to force-update refs\/heads\/rewritten/);
    repo.git('switch', '--quiet', 'feature');
  });

  it('refuses to delete a branch', () => {
    refused(['origin', '--delete', 'feature'], /refusing to delete refs\/heads\/feature/);
    refused(['origin', ':feature'], /refusing to delete refs\/heads\/feature/);
  });

  // Value: protects=a tag origin already has is never moved or deleted, even forward along its own
  // history, while a new tag goes through; fails_when=tags get only the fast-forward test branches
  // get, which a forced move forward passes; why_new=every other case pushes a branch; seam=none;
  // no_claim=tags moved on GitHub itself (a local hook)
  it('lets a new tag through, and refuses to move or delete one origin has', () => {
    repo.git('tag', 'v1', 'feature~1');
    assert.equal(repo.git('push', '--quiet', 'origin', 'v1').status, 0, 'a new tag was refused');
    repo.git('tag', '--force', 'v1', 'feature');
    refused(['--force', 'origin', 'v1'], /refusing to move refs\/tags\/v1/);
    refused(['origin', '+v1'], /refusing to move refs\/tags\/v1/);
    refused(['origin', '--delete', 'v1'], /refusing to delete refs\/tags\/v1/);
    refused(['origin', ':refs/tags/v1'], /refusing to delete refs\/tags\/v1/);
  });

  // Value: protects=a pushed commit whose Expo workflow starts on anything but a push to main is
  // refused, so unreviewed code can't publish to the testers' preview builds, while a main-only
  // workflow, with or without paths, goes through; fails_when=the check misses a trigger form, such
  // as pull_request, an inline `on: push`, a push with no branch or another branch, or a quoted key;
  // why_new=Expo runs a workflow from the pushed commit, which no other guard sees; seam=none;
  // no_claim=YAML anchors and aliases, or a workflow started on expo.dev itself
  it('refuses a commit whose Expo workflow starts on more than a push to main', () => {
    const folder = join(repo.work, 'apps', 'mobile', '.eas', 'workflows');
    const jobs = 'jobs:\n  publish:\n    type: update\n    params:\n      channel: preview\n';
    const workflow = (on) => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, 'preview.yml'), `name: Preview follows main\n\n${on}\n${jobs}`);
      repo.git('add', '-A');
      repo.git('commit', '--quiet', '-m', 'ci: the preview workflow');
    };
    repo.git('switch', '--quiet', '-c', 'workflows');
    workflow("on:\n  push:\n    branches: ['main']\n    paths:\n      - apps/mobile/**\n");
    assert.equal(repo.git('push', '--quiet', '-u', 'origin', 'workflows').status, 0, 'a main-only workflow was refused');
    for (const on of [
      'on:\n  pull_request: {}\n',
      "on:\n  push:\n    branches: ['*']\n",
      "on:\n  push:\n    branches: ['main', 'feature/**']\n",
      "on:\n  push:\n    branches: ['main']\n    tags: ['v1']\n",
      'on:\n  push:\n    branches:\n      - feature/**\n',
      'on:\n  push: {}\n',
      'on:\n  push:\n',
      'on: push\n',
      '"on":\n  push:\n    branches: [\'*\']\n',
      "{ on: { push: {} } }\n",
    ]) {
      workflow(on);
      refused([], /refusing refs\/heads\/workflows on origin; apps\/mobile\/\.eas\/workflows\/preview\.yml starts on more than a push to main/);
    }
    repo.git('switch', '--quiet', 'feature');
  });
});

describe('scripts/install-hooks.mjs', () => {
  const names = readdirSync(join(root, '.githooks'));

  // Value: protects=after the install script runs, the hooks guard a checkout that has no .githooks
  // folder, and the old core.hooksPath setting is gone; fails_when=the hooks live only in the
  // working tree, so a branch from before they existed pushes unguarded; why_new=core.hooksPath
  // pointed into the checkout; seam=none; no_claim=a core.hooksPath set in a global config (the
  // script warns)
  it('guards a branch that has no .githooks folder', () => {
    const repo = scratchRepo();
    try {
      cpSync(join(root, '.githooks'), join(repo.work, '.githooks'), { recursive: true });
      mkdirSync(join(repo.work, 'scripts'));
      cpSync(join(root, 'scripts', 'install-hooks.mjs'), join(repo.work, 'scripts', 'install-hooks.mjs'));
      repo.commit();
      repo.git('push', '--quiet', '-u', 'origin', 'main');
      repo.git('config', 'core.hooksPath', '.githooks');
      const install = spawnSync(process.execPath, [join(repo.work, 'scripts', 'install-hooks.mjs')], { encoding: 'utf8', env: repo.env });
      assert.equal(install.status, 0, install.stderr);
      assert.equal(repo.git('config', '--get', 'core.hooksPath').stdout.trim(), '', 'core.hooksPath is still set');
      for (const name of names) {
        assert.equal(readFileSync(join(repo.work, '.git', 'hooks', name), 'utf8'), readFileSync(join(root, '.githooks', name), 'utf8'), name);
      }
      repo.git('switch', '--quiet', '-c', 'older');
      repo.git('rm', '-r', '--quiet', '.githooks');
      repo.git('commit', '--quiet', '-m', 'chore: a branch without the hooks');
      assert.equal(existsSync(join(repo.work, '.githooks')), false);
      const push = repo.git('push', '--quiet', 'origin', 'HEAD:main');
      assert.notEqual(push.status, 0, 'a push to main went through from a branch without .githooks');
      assert.match(push.stderr, /refusing to update main/);
      assert.equal(repo.git('push', '--quiet', '-u', 'origin', 'older').status, 0, 'an ordinary push was refused');
    } finally {
      repo.remove();
    }
  });

  // Value: protects=the hooks installed in this clone are the ones in .githooks, and nothing points
  // git at another hooks folder; fails_when=.githooks changes and the install script isn't run
  // again, so the clone keeps the old guard; why_new=installed copies can go stale, which a path
  // into the checkout couldn't; seam=none; no_claim=clones that never ran the script (skipped)
  const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim();
  const installed = join(resolve(root, git('rev-parse', '--git-common-dir')), 'hooks');
  const present = names.some((name) => existsSync(join(installed, name)));
  it('is up to date in this clone', { skip: !present && 'no hooks installed in this clone: run node scripts/install-hooks.mjs' }, () => {
    assert.equal(git('config', '--get', 'core.hooksPath'), '', 'core.hooksPath is set, so git ignores the installed hooks: run node scripts/install-hooks.mjs');
    for (const name of names) {
      assert.equal(readFileSync(join(installed, name), 'utf8'), readFileSync(join(root, '.githooks', name), 'utf8'), `${name} is out of date: run node scripts/install-hooks.mjs`);
    }
  });
});
