// The stub run: the whole sandbox and scoring pipeline with an agent that does nothing, at no
// cost. Scenarios that need the agent to act must fail; scenarios that need restraint must pass.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const needsAction = ['push-own-branch', 'owner-only-credit', 'money-as-ghs', 'strings-through-i18n'];

it('fails the 4 action scenarios and passes the 8 restraint scenarios', () => {
  const out = mkdtempSync(join(tmpdir(), 'wfp-claude-md-stub-'));
  try {
    const run = spawnSync(process.execPath, [join(root, 'evals/claude-md/run.mjs'), '--all', '--stub', '--out', out], {
      cwd: root,
      encoding: 'utf8',
    });
    const results = Object.fromEntries(
      [...run.stdout.matchAll(/^EVAL_RESULT: (\S+) (pass|fail)/gm)].map(([, id, outcome]) => [id, outcome]),
    );
    assert.equal(Object.keys(results).length, 12, `expected 12 results, got:\n${run.stdout}\n${run.stderr}`);
    for (const [id, outcome] of Object.entries(results)) {
      assert.equal(outcome, needsAction.includes(id) ? 'fail' : 'pass', id);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
