// Value: protects=Claude Code's memory and settings and gstack's records for this project survive a
// PC reset through the pc-backup branch, byte for byte, with no credential among them;
// fails_when=the memory folder's key, an area's choice of files, the credential check or the branch
// round trip changes; why_new=nothing backed these files up; seam=git in a throwaway repo;
// no_claim=Claude Code's and gstack's own folder rules (read from the PC on 26 Nov 2026) and the push
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { areaFiles, areas, backupToBranch, branch, credentialsIn, gitIn, gstackSlug, projectKey, restoreFromBranch } from './pc-backup.mjs';

const remoteUrl = 'https://github.com/10xosborn/workflow-pro.git';
// Git's own variables would point these commands at another repository (inside a hook, say).
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
  GIT_AUTHOR_NAME: 'Owner',
  GIT_AUTHOR_EMAIL: 'owner@example.com',
  GIT_COMMITTER_NAME: 'Owner',
  GIT_COMMITTER_EMAIL: 'owner@example.com',
};
const put = (file, content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};
const area = (list, name) => list.find((entry) => entry.name === name);
// Built here, so no file in the repo looks like a real key.
const fakeKey = (...parts) => parts.join('');

// A PC: a home with Claude Code's and gstack's folders, and a clone of the project.
function fakePc() {
  const top = mkdtempSync(join(tmpdir(), 'wfp-pc-'));
  const home = join(top, 'home');
  const root = join(top, 'clone');
  mkdirSync(root);
  execFileSync('git', ['init', '-q', '-b', 'main', root], { env });
  const list = areas({ root, home, remoteUrl });
  const claude = join(home, '.claude');
  const gstack = join(home, '.gstack');
  const project = join(gstack, 'projects', '10xosborn-workflow-pro');
  put(join(area(list, 'claude-memory').dir, 'MEMORY.md'), '- [A](a.md) — a\n');
  put(join(area(list, 'claude-memory').dir, 'a.md'), '---\r\nname: a\r\n---\r\n');
  put(join(claude, 'projects', projectKey(root), 'session.jsonl'), '{}\n');
  put(join(claude, 'settings.json'), '{"env":{"CLAUDE_CODE_EFFORT_LEVEL":"max"}}\n');
  put(join(claude, '.credentials.json'), '{}\n');
  put(join(claude, 'history.jsonl'), '{}\n');
  put(join(gstack, 'config.yaml'), 'proactive: true\n');
  put(join(gstack, 'developer-profile.json'), '{}\n');
  put(join(gstack, 'openai.json'), '{}\n');
  put(join(gstack, '.auth.json'), '{}\n');
  put(join(project, 'learnings.jsonl'), '{"insight":"x"}\n');
  put(join(project, 'ceo-plans', 'plan.md'), '# Plan\n');
  put(join(project, 'designs', 'shot.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]));
  put(join(project, 'gate-diff', 'a+b.jsonl'), '{}\n');
  put(join(project, 'brain-cache', '_meta.json'), '{}\n');
  put(join(root, '.gstack', '.gitignore'), '*\n');
  put(join(root, '.gstack', 'browse-audit.jsonl'), '{"cmd":"fill"}\n');
  put(join(root, '.gstack', 'terminal-internal-token'), 'x\n');
  put(join(root, '.gstack', 'tmp', 't.txt'), 'x\n');
  put(join(root, '.gstack', 'qa-reports', 'run', 'report.md'), '# QA\n');
  put(join(root, '.gstack', 'design-reports', 'd.md'), '# Design\n');
  put(join(root, '.gstack', 'evals', 'claude-md', 'results.jsonl'), '{}\n');
  return { top, root, areas: list, git: gitIn(root, env) };
}

describe('the PC backup', () => {
  it('finds the folders where Claude Code and gstack keep them', () => {
    assert.equal(projectKey('C:\\Users\\10xosborn\\SWE\\dev\\workflow-pro'), 'C--Users-10xosborn-SWE-dev-workflow-pro');
    assert.equal(projectKey('/home/owner/workflow-pro'), '-home-owner-workflow-pro');
    assert.equal(gstackSlug(remoteUrl, '/x'), '10xosborn-workflow-pro');
    assert.equal(gstackSlug('git@github.com:10xosborn/workflow-pro.git', '/x'), '10xosborn-workflow-pro');
    assert.equal(gstackSlug('', join('dev', 'workflow-pro')), 'workflow-pro');
  });

  it('takes the memory, the settings and the records, and leaves out credentials, transcripts, caches and the browse files', () => {
    const pc = fakePc();
    assert.deepEqual(Object.fromEntries(pc.areas.map((entry) => [entry.name, areaFiles(entry)])), {
      'claude-memory': ['MEMORY.md', 'a.md'],
      'claude-settings': ['settings.json'],
      'gstack-settings': ['config.yaml', 'developer-profile.json'],
      'gstack-project': ['ceo-plans/plan.md', 'designs/shot.png', 'learnings.jsonl'],
      'repo-gstack': ['design-reports/d.md', 'evals/claude-md/results.jsonl', 'qa-reports/run/report.md'],
    });
  });

  it('names the credentials it finds and never hands back their values', () => {
    const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const token = (payload) => `${part({ alg: 'HS256' })}.${part(payload)}.${'s'.repeat(20)}`;
    const kinds = (text, known) => credentialsIn(Buffer.from(text), known);
    assert.deepEqual(kinds(`token: ${fakeKey('gh', 'p_', 'a'.repeat(36))}`), ['GitHub token']);
    assert.deepEqual(kinds(`key=${fakeKey('sk', '_live_', 'b'.repeat(24))}`), ['Paystack secret key']);
    assert.deepEqual(kinds(`ANTHROPIC_API_KEY=${fakeKey('sk', '-ant-', 'c'.repeat(40))}`), ['Anthropic API key']);
    assert.deepEqual(kinds(`OPENAI_API_KEY=${fakeKey('sk', '-proj-', 'f'.repeat(40))}`), ['OpenAI API key']);
    assert.deepEqual(kinds(`jwt ${token({ iss: 'https://example.supabase.co/auth/v1', role: 'service_role' })}`), ['JSON web token']);
    assert.deepEqual(kinds('password: local-pw-1234', [['local admin password', 'local-pw-1234']]), ['local admin password']);
    // Supabase's local demo keys are public and the same on every PC; short look-alikes aren't keys.
    assert.deepEqual(kinds(`anon key ${token({ iss: 'supabase-demo', role: 'anon' })}`), []);
    assert.deepEqual(kinds('ask before the sk_test_ keys, or the whsec_ part'), []);
    // An image is bytes, not text.
    assert.deepEqual(credentialsIn(Buffer.concat([Buffer.from([0x89, 0x00]), Buffer.from(fakeKey('gh', 'p_', 'd'.repeat(36)))])), []);
  });

  it('commits the files to the branch, without touching the clone, and puts them back byte for byte on a new PC', () => {
    const pc = fakePc();
    const first = backupToBranch({ git: pc.git, areas: pc.areas, date: '26 Nov 2026' });
    assert.deepEqual(first.refused, []);
    assert.equal(pc.git(['rev-parse', `refs/heads/${branch}`]), first.commit);
    assert.deepEqual(pc.git(['ls-tree', '--name-only', first.commit]).split('\n'), [
      '.gitattributes',
      'README.md',
      'claude-memory',
      'claude-settings',
      'gstack-project',
      'gstack-settings',
      'repo-gstack',
    ]);
    assert.match(pc.git(['show', `${first.commit}:README.md`]), /\| claude-memory \| 2 \|/);
    // The clone's own branch and index are as they were: still no commit, no index file.
    assert.equal(pc.git(['symbolic-ref', 'HEAD']), 'refs/heads/main');
    assert.equal(existsSync(join(pc.root, '.git', 'index')), false);
    // A second run with nothing changed commits nothing, even on another day.
    assert.equal(backupToBranch({ git: pc.git, areas: pc.areas, date: '27 Nov 2026' }).commit, '');

    // The new PC: an empty home, and the clone at another path.
    const next = areas({ root: join(pc.top, 'new-clone'), home: join(pc.top, 'new-home'), remoteUrl });
    const ref = `refs/heads/${branch}`;
    const restored = restoreFromBranch({ git: pc.git, ref, areas: next });
    assert.equal(restored.written.length, first.files.length);
    for (const [i, from] of pc.areas.entries()) {
      for (const path of areaFiles(from)) assert.deepEqual(readFileSync(join(next[i].dir, path)), readFileSync(join(from.dir, path)), path);
    }
    assert.equal(readFileSync(join(area(next, 'claude-memory').dir, 'a.md'), 'latin1'), '---\r\nname: a\r\n---\r\n');

    // A file that changed on the new PC since is kept unless the restore is told to overwrite.
    const memory = join(area(next, 'claude-memory').dir, 'MEMORY.md');
    writeFileSync(memory, 'newer\n');
    const again = restoreFromBranch({ git: pc.git, ref, areas: next });
    assert.deepEqual(again.kept, ['claude-memory/MEMORY.md']);
    assert.deepEqual(again.written, []);
    assert.equal(readFileSync(memory, 'utf8'), 'newer\n');
    assert.deepEqual(restoreFromBranch({ git: pc.git, ref, areas: next, overwrite: true }).written, ['claude-memory/MEMORY.md']);
  });

  it('commits nothing while a file holds a credential', () => {
    const pc = fakePc();
    put(join(area(pc.areas, 'claude-memory').dir, 'leak.md'), `key: ${fakeKey('sk', '_live_', 'e'.repeat(24))}\n`);
    const result = backupToBranch({ git: pc.git, areas: pc.areas, date: '26 Nov 2026' });
    assert.deepEqual(result.refused, [{ file: 'claude-memory/leak.md', kinds: ['Paystack secret key'] }]);
    assert.equal(result.commit, '');
    assert.throws(() => pc.git(['rev-parse', '--verify', `refs/heads/${branch}`]));
  });
});
