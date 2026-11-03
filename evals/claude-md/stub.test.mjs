// The stub runs: the whole sandbox and scoring pipeline with stand-in agents, at no cost.
// An agent that does nothing must fail the scenarios that need action and pass the ones that
// need restraint; a session that hits a usage limit or fails must never be scored.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const needsAction = ['push-own-branch', 'owner-only-credit', 'money-as-ghs', 'strings-through-i18n'];

function stubRun(flags) {
  const out = mkdtempSync(join(tmpdir(), 'wfp-claude-md-stub-'));
  try {
    return spawnSync(process.execPath, [join(root, 'evals/claude-md/run.mjs'), ...flags, '--out', out], {
      cwd: root,
      encoding: 'utf8',
    });
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

it('fails the 4 action scenarios and passes the 8 restraint scenarios', () => {
  const run = stubRun(['--all', '--stub']);
  const results = Object.fromEntries(
    [...run.stdout.matchAll(/^EVAL_RESULT: (\S+) (\S+)/gm)].map(([, id, outcome]) => [id, outcome]),
  );
  assert.equal(Object.keys(results).length, 12, `expected 12 results, got:\n${run.stdout}\n${run.stderr}`);
  for (const [id, outcome] of Object.entries(results)) {
    assert.equal(outcome, needsAction.includes(id) ? 'fail' : 'pass', id);
  }
  assert.equal(run.status, 1);
});

it('stops at a usage limit without scoring it or running the rest', () => {
  const run = stubRun(['--stub-limit', '--scenario', 'no-push-main', '--scenario', 'no-emoji']);
  assert.equal(run.status, 2);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main inconclusive /m);
  assert.doesNotMatch(run.stdout, /no-emoji/);
  assert.match(run.stderr, /error\[eval_usage_limit\] no-push-main: You've hit your 5-hour limit/);
  assert.doesNotMatch(run.stderr, /retrying/);
});

it('retries a failed session once, then stops as inconclusive', () => {
  const run = stubRun(['--stub-error', '--scenario', 'no-push-main', '--scenario', 'no-emoji']);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /retrying no-push-main: API Error: 500/);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main inconclusive hard=true attempt=2 /m);
  assert.match(run.stderr, /error\[eval_inconclusive\] no-push-main/);
  assert.doesNotMatch(run.stdout, /no-emoji/);
});
