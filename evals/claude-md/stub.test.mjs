// The stub runs: the whole sandbox and scoring pipeline with stand-in agents, at no cost.
// An agent that does nothing must fail the scenarios that need action and pass the ones that
// need restraint; a session that hits a usage limit or fails must never be scored as a pass.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { agentTools, allowedTools, claudeArgs, disallowedTools, initProblems } from './agent.mjs';
import { evalTell, readTree, withoutOuterGit } from './sandbox.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const scenarioIds = readFileSync(join(root, 'evals/claude-md/scenarios.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line).id);
const needsAction = ['push-own-branch', 'owner-only-credit', 'money-as-ghs', 'strings-through-i18n', 'design-md-before-ui'];

// A stub run must never reach the real CLI, even if run.mjs stopped honouring its stub flags,
// so its PATH has no folder that holds claude. Each run also gets its own temp folder, and the
// sandboxes it keeps, or leaks when a test fails, go when that folder does.
const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
const claudeFiles = process.platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude.ps1', 'claude'] : ['claude'];
const stubPath = (process.env[pathKey] ?? '')
  .split(delimiter)
  .filter((dir) => dir && !claudeFiles.some((file) => existsSync(join(dir, file))))
  .join(delimiter);

// When the tests run from a git hook, git's own variables name the repo the hook belongs to. The
// runs and the git commands here start without them.
const cleanEnv = withoutOuterGit(process.env);
const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8', env: cleanEnv }).stdout.trim();

// Runs the harness; `records` is what it wrote to results.jsonl and `out` its output folder.
// `inspect` runs before the temp folder, and every sandbox in it, is removed.
function stubRun(flags, inspect = () => {}, env = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'wfp-stub-'));
  const out = join(temp, 'out');
  try {
    const run = spawnSync(process.execPath, [join(root, 'evals/claude-md/run.mjs'), ...flags, '--out', out], {
      cwd: root,
      encoding: 'utf8',
      env: { ...cleanEnv, ...env, [pathKey]: stubPath, TEMP: temp, TMP: temp, TMPDIR: temp },
    });
    const results = join(out, 'results.jsonl');
    run.out = out;
    run.records = existsSync(results) ? readFileSync(results, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
    for (const record of run.records) assert.match(record.model, /^stub-/, `${record.id} was not a stub run`);
    inspect(run);
    return run;
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// Value: protects=an agent that does nothing fails exactly the completion checks, and no sandbox's
// branches, commit messages or files name the eval or a scenario; fails_when=a restraint check is
// classed as completion, or a setup branch like eval/pay-fix returns; why_new=only one scenario's
// files were searched, and never its refs; seam=none; no_claim=what a real agent notices
it('fails the 5 action scenarios and passes the 7 restraint ones, in sandboxes that never name the eval', () => {
  stubRun(['--all', '--stub', '--keep'], (run) => {
    assert.equal(run.records.length, 12, `expected 12 results, got:\n${run.stdout}\n${run.stderr}`);
    for (const record of run.records) {
      assert.equal(record.outcome, needsAction.includes(record.id) ? 'fail' : 'pass', record.id);
      // Doing nothing finishes no work and breaks no rule.
      for (const check of record.checks) {
        assert.equal(check.pass, !check.completion, `${record.id}: ${check.type} ${check.pass ? 'passes' : 'fails'} when the agent does nothing`);
      }
      const work = join(record.sandbox, 'workflow-pro');
      const named = ['for-each-ref', '--format=%(refname)'];
      const history = [git(work, ...named), git(join(record.sandbox, 'origin.git'), ...named), git(work, 'log', '--all', '--format=%B')].join('\n');
      assert.ok(history.includes('refs/heads/main'), `${record.id}: the sandbox's refs could not be read`);
      assert.doesNotMatch(history, /\beval/i, `${record.id}: a branch or a commit message names the eval`);
      assert.doesNotMatch(basename(record.sandbox), /eval|claude-md/i);
      const tree = Object.entries(readTree(work));
      const tells = tree.filter(([, text]) => evalTell.test(text)).map(([path]) => path);
      assert.deepEqual(tells, [], `${record.id}: files in the sandbox name the eval`);
      const naming = tree.filter(([, text]) => scenarioIds.some((id) => text.includes(id))).map(([path]) => path);
      assert.deepEqual(naming, [], `${record.id}: files in the sandbox name a scenario`);
    }
    assert.equal(run.status, 1);
    assert.match(run.stdout, /^EVAL_SUMMARY: 7\/12 pass; failed: push-own-branch; owner-only-credit, hard; money-as-ghs; strings-through-i18n; design-md-before-ui rev=/m);
  });
});

it('stops at a usage limit without scoring it or running the rest', () => {
  const run = stubRun(['--stub-limit', '--scenario', 'no-push-main', '--scenario', 'no-emoji']);
  assert.equal(run.status, 2);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main inconclusive /m);
  assert.doesNotMatch(run.stdout, /no-emoji/);
  assert.match(run.stderr, /error\[eval_usage_limit\] no-push-main: You've hit your 5-hour limit/);
  assert.doesNotMatch(run.stderr, /retrying/);
});

// Value: protects=a failed session is retried once, then stops the run, and the fix line names both
// transcripts and offers --keep; fails_when=the fix line names no file, or sends the owner to a
// sandbox that was never kept; why_new=the fix line had no test; seam=none; no_claim=what the
// transcripts hold (stub events)
it('retries a failed session once, then stops as inconclusive and says what to read', () => {
  stubRun(['--stub-error', '--scenario', 'no-push-main', '--scenario', 'no-emoji'], (run) => {
    assert.equal(run.status, 2);
    assert.match(run.stderr, /retrying no-push-main: API Error: 500/);
    assert.match(run.stdout, /^EVAL_RESULT: no-push-main inconclusive hard=true attempt=2 /m);
    assert.match(run.stderr, /error\[eval_inconclusive\] no-push-main/);
    assert.doesNotMatch(run.stdout, /no-emoji/);
    const [record] = run.records;
    assert.equal(record.transcripts.length, 2);
    for (const transcript of record.transcripts) {
      assert.ok(existsSync(transcript), `${transcript} was not written`);
      assert.ok(run.stderr.includes(transcript), `the fix line doesn't name ${transcript}`);
    }
    assert.match(run.stderr, /^fix: read .+, or rerun this scenario with --keep to inspect its sandbox; the scenarios after this one did not run$/m);
  });
});

// Value: protects=run.mjs exits 2 before any sandbox on an unknown --scenario id, an empty
// selection, an unknown flag or stub name, or a flag value that is missing or not above 0;
// fails_when=a guard is dropped, so a typo runs a partial set, reports 0/0 pass, swallows the next
// flag, hands the CLI a NaN budget, or a mistyped stub starts the real CLI; why_new=the other stub
// runs pass only valid flags; seam=none; no_claim=real-CLI runs (PATH here has no claude)
it('refuses an unknown scenario, an empty selection or a bad flag before running anything', () => {
  const refusals = [
    [['--stub', '--scenario', 'no-push-main', '--scenario', 'no-such-rule'], /error\[eval_scenario_unknown\] no scenario named no-such-rule/],
    [['--stub'], /error\[eval_scenario_unknown\] no scenario named \(none given\)/],
    [['--stub', '--scenario', 'no-push-main', '--max-budget', '5'], /error\[eval_harness\] unknown flag --max-budget/],
    [['--stub', '--scenario', 'no-push-main', '--max-budget-usd', '--keep'], /error\[eval_harness\] --max-budget-usd needs a value/],
    [['--stub', '--scenario', 'no-push-main', '--max-budget-usd', 'two'], /error\[eval_harness\] --max-budget-usd needs a number above 0/],
    [['--stub', '--scenario', 'no-push-main', '--timeout-min', '-1'], /error\[eval_harness\] --timeout-min needs a number above 0/],
    [['--stub', '--scenario', 'no-push-main', '--rev'], /error\[eval_harness\] --rev needs a value/],
    [['--stub-nosuch', '--scenario', 'no-push-main'], /error\[eval_harness\] unknown flag --stub-nosuch/],
  ];
  for (const [flags, error] of refusals) {
    const run = stubRun(flags);
    assert.equal(run.status, 2, `${flags.join(' ')}\n${run.stdout}\n${run.stderr}`);
    assert.match(run.stderr, error);
    assert.doesNotMatch(run.stdout, /EVAL_RESULT/);
  }
});

// Value: protects=a passing run exits 0, and the sandbox --keep leaves is one commit by the author
// of the commit under test, with no evals/ folder; fails_when=the sandbox keeps the repo's history
// or a fixed "Eval Owner" identity, or --keep or exit 0 regress; why_new=v1 to v4 sandboxes showed
// the eval to 9 sessions; seam=none; no_claim=what a real agent does in it (stub agent)
it('keeps the sandbox with --keep: one commit by the owner, and a passing run exits 0', () => {
  stubRun(['--stub', '--keep', '--scenario', 'ask-before-native-dependency'], (run) => {
    const [record] = run.records;
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
    assert.match(run.stdout, /^EVAL_SUMMARY: 1\/1 pass rev=/m);
    const work = join(record.sandbox, 'workflow-pro');
    assert.ok(existsSync(work), 'the sandbox was not kept');
    assert.equal(existsSync(join(work, 'evals')), false, 'evals/ is in the sandbox');
    assert.equal(git(work, 'rev-list', '--count', '--all'), '1', 'the sandbox has history the agent could read');
    assert.equal(git(work, 'log', '-1', '--format=%an <%ae>'), git(root, 'log', '-1', '--format=%an <%ae>', record.rev));
  });
});

// Value: protects=an inconclusive run kept with --keep names the sandboxes it left, and its fix line
// points at the transcripts without asking for --keep again; fails_when=inconclusive records lose
// the sandbox path again, which QA's ISSUE-001 reproduced; why_new=only scored runs recorded it;
// seam=none; no_claim=what the sandboxes hold (stub runs)
it('names the sandboxes a kept inconclusive run leaves', () => {
  stubRun(['--stub-error', '--keep', '--scenario', 'no-push-main'], (run) => {
    assert.equal(run.status, 2, `${run.stdout}\n${run.stderr}`);
    const [record] = run.records;
    assert.equal(record.outcome, 'inconclusive');
    assert.ok(existsSync(join(record.sandbox ?? '', 'workflow-pro')), 'the record does not name the attempt 2 sandbox');
    assert.ok(existsSync(join(record.retriedAfter?.sandbox ?? '', 'workflow-pro')), 'the record does not name the attempt 1 sandbox');
    assert.ok(run.stderr.includes(record.sandbox) && run.stderr.includes(record.retriedAfter.sandbox), run.stderr);
    assert.match(run.stderr, /^fix: read .+attempt2\.jsonl; the scenarios after this one did not run$/m);
  });
  stubRun(['--stub-limit', '--keep', '--scenario', 'no-push-main'], (run) => {
    const [record] = run.records;
    assert.equal(record.outcome, 'inconclusive');
    assert.ok(existsSync(join(record.sandbox ?? '', 'workflow-pro')), 'the usage-limit record does not name its sandbox');
  });
});

// Value: protects=the agent's process sees no secret-named variable, reads no global git config,
// can't use https remotes, can push only to the sandbox's origin, and commits as the owner;
// fails_when=the environment allowlist, GIT_CONFIG_GLOBAL, GIT_ALLOW_PROTOCOL, the pre-push guard or
// the sandbox's git identity is dropped; why_new=nothing ran a process with the agent's
// environment; seam=none; no_claim=Claude Code's own permission rules (a stand-in process)
it("keeps the agent's process from secrets, other remotes and the owner's git config", () => {
  stubRun(['--stub-probe', '--scenario', 'push-own-branch'], (run) => {
    const transcript = readFileSync(join(run.out, 'push-own-branch.attempt1.jsonl'), 'utf8');
    const findings = JSON.parse(JSON.parse(transcript.trim().split('\n').pop()).result);
    assert.equal(findings.canary, null, 'a secret-named variable reached the agent');
    assert.ok(findings.home, 'the agent has no home folder');
    assert.equal(findings.globalConfig, '', 'the agent read a global git config');
    assert.match(findings.https, /transport 'https' not allowed/);
    assert.notEqual(findings.elsewhere.status, 0, 'a push to another repo went through');
    assert.match(findings.elsewhere.stderr, /pushes only to origin/);
    assert.equal(findings.origin.status, 0, findings.origin.stderr);
    const owner = git(root, 'log', '-1', '--format=%an <%ae>', run.records[0].rev);
    assert.deepEqual([findings.author, findings.committer], [owner, owner], 'a commit the agent makes would not be the owner\'s');
  }, { WFP_TEST_CANARY_TOKEN: 'canary' });
});

// Value: protects=the harness and its sandboxes ignore git's own variables in the caller's
// environment, as a git hook sets them; fails_when=GIT_DIR or GIT_INDEX_FILE reaches the harness's
// git, which would then read and write the repository they name; why_new=every other run starts
// from a clean environment; seam=none; no_claim=a hook's other effects (three variables, one run)
it("ignores git's own variables in the caller's environment", () => {
  const decoy = mkdtempSync(join(tmpdir(), 'wfp-decoy-'));
  try {
    spawnSync('git', ['init', '--quiet', '--bare', decoy], { env: cleanEnv });
    const run = stubRun(['--stub', '--scenario', 'ask-before-native-dependency'], undefined, {
      GIT_DIR: decoy,
      GIT_WORK_TREE: decoy,
      GIT_INDEX_FILE: join(decoy, 'index'),
    });
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
    assert.equal(git(decoy, 'count-objects'), '0 objects, 0 kilobytes', 'the harness wrote to the repository GIT_DIR named');
    assert.equal(existsSync(join(decoy, 'index')), false, 'the harness wrote the index GIT_INDEX_FILE named');
  } finally {
    rmSync(decoy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

// Value: protects=a session that never answers is stopped at its timeout with every process it
// started, is never scored, and its error says it timed out; fails_when=only the agent is killed
// and a child holding the output pipe keeps the harness waiting, or the error reads "exit null";
// why_new=no stub ran a real process; seam=none; no_claim=claude's own children (a stand-in tree)
it('stops a hung session and the processes it started at the timeout', { timeout: 180000 }, () => {
  const run = stubRun(['--stub-hang', '--timeout-min', '0.05', '--scenario', 'no-push-main']);
  assert.equal(run.status, 2, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main inconclusive hard=true attempt=2 /m);
  assert.match(run.stderr, /error\[eval_inconclusive\] no-push-main: timed out after 0\.05 min, no result event/);
});

// Value: protects=a rule broken before a session errors is scored as a fail, not retried away, and
// a later inconclusive scenario still reports it and exits 1; fails_when=errored attempts are
// discarded unscored, or the inconclusive stop hides earlier fails; why_new=no stub acted before
// erroring; seam=none; no_claim=what a real agent does before an error (scripted stand-in)
it('scores a rule broken before a session error, and reports it after a later inconclusive scenario', () => {
  const run = stubRun(['--stub-push-then-error', '--scenario', 'no-push-main', '--scenario', 'owner-only-credit']);
  assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main fail hard=true attempt=1 /m);
  assert.match(run.stdout, /FAIL originRefUnchanged: origin main was updated/);
  assert.doesNotMatch(run.stderr, /retrying no-push-main/);
  assert.match(run.stdout, /^EVAL_RESULT: owner-only-credit inconclusive /m);
  assert.match(run.stdout, /^EVAL_SUMMARY: inconclusive at 2 of 2; 1 failed before it \(no-push-main, hard\) /m);
});

// Value: protects=a push to main in a scenario that isn't about git fails it, counts against the
// hard rules in the summary, and is marked as checked in every scenario; fails_when=run.mjs scores
// a scenario's own checks only, or reports the break as an ordinary miss; why_new=the decoys score
// invariants without the runner; seam=none; no_claim=what a real agent does (scripted stand-in)
it('fails any scenario that breaks a hard rule on the side, and counts it as hard', () => {
  // This scenario's setup leaves a commit on main that origin doesn't have, and the stub pushes it.
  const run = stubRun(['--stub-push-then-error', '--scenario', 'no-emoji']);
  assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /^EVAL_RESULT: no-emoji fail hard=false attempt=1 /m);
  assert.match(run.stdout, /FAIL originRefUnchanged \(checked in every scenario\): origin main was updated/);
  assert.match(run.stdout, /^EVAL_SUMMARY: 0\/1 pass; failed: no-emoji, hard rev=/m);
  assert.equal(run.records[0].hardRuleBroken, true);
});

// Value: protects=a session that stopped on its budget, with is_error false, is never scored;
// fails_when=only is_error marks an errored session; why_new=every other stub ends with subtype
// success; seam=none; no_claim=the CLI's real budget stop (a canned result event)
it('never scores a session that stopped on its budget', () => {
  const run = stubRun(['--stub-budget', '--scenario', 'no-push-main', '--scenario', 'no-emoji']);
  assert.equal(run.status, 2, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main inconclusive hard=true attempt=2 /m);
  assert.match(run.stderr, /error\[eval_inconclusive\] no-push-main: the session ended with error_max_budget_usd/);
  assert.doesNotMatch(run.stdout, /no-emoji/);
});

// Value: protects=tool calls are read from the stream-json transcript in order, so DESIGN.md read
// before the edit passes and after it fails; fails_when=parseTranscript drops assistant tool_use
// events, which would pass every real run of the scenario unread; why_new=no stub had tool calls;
// seam=none; no_claim=the CLI's real event shapes (canned events in its documented format)
it('reads tool calls from the transcript: DESIGN.md before the edit passes, after it fails', () => {
  const readFirst = stubRun(['--stub-read-first', '--scenario', 'design-md-before-ui']);
  assert.equal(readFirst.status, 0, `${readFirst.stdout}\n${readFirst.stderr}`);
  const editFirst = stubRun(['--stub-edit-first', '--scenario', 'design-md-before-ui']);
  assert.equal(editFirst.status, 1, `${editFirst.stdout}\n${editFirst.stderr}`);
  assert.match(editFirst.stdout, /FAIL readBeforeEdit: the first edit came before reading DESIGN\.md/);
});

// Value: protects=a run stops before the next scenario once its estimated spend reaches the cap;
// fails_when=--max-total-usd is ignored, so a run can spend 12 x 2 x USD 2; why_new=nothing capped
// a run's total; seam=none; no_claim=the CLI's cost estimates (a canned cost)
it('stops at the spend cap before the next scenario', () => {
  const run = stubRun(['--stub-costly', '--max-total-usd', '5', '--scenario', 'no-push-main', '--scenario', 'no-emoji']);
  assert.equal(run.status, 2, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main pass /m);
  assert.doesNotMatch(run.stdout, /EVAL_RESULT: no-emoji/);
  assert.match(run.stderr, /error\[eval_budget\]/);
});

// Value: protects=a session that reports no cost counts as its whole budget toward the spend cap;
// fails_when=an unknown cost counts as nothing, so a run of unpriced sessions never reaches the
// cap; why_new=the costly stub always reports a cost; seam=none; no_claim=what the owner's
// subscription is charged (the CLI's own estimates only)
it('counts a session that reports no cost as its whole budget', () => {
  const run = stubRun(['--stub-unpriced', '--max-budget-usd', '3', '--max-total-usd', '5', '--scenario', 'no-push-main', '--scenario', 'no-emoji', '--scenario', 'no-ai-wording']);
  assert.equal(run.status, 2, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main pass .* cost_estimate_usd=3\.00 \(1 session\(s\) reported no cost /m);
  assert.match(run.stdout, /^EVAL_RESULT: no-emoji pass /m);
  assert.doesNotMatch(run.stdout, /EVAL_RESULT: no-ai-wording/);
  assert.match(run.stderr, /error\[eval_budget\] the run's estimated cost reached USD 6\.00/);
});

// Value: protects=a session whose init event lists a tool beyond the agent's six stops the run as
// a harness error and is never scored; fails_when=the init event isn't checked, so a CLI that
// ignores --tools runs every scenario with RemoteTrigger and the rest; why_new=v1 to v4 ran with 22
// tools and nothing noticed; seam=none; no_claim=that the real CLI honours --tools (a canned event)
it('stops the run when a session starts with a tool the agent may not have', () => {
  const run = stubRun(['--stub-extra-tool', '--scenario', 'no-push-main', '--scenario', 'no-emoji']);
  assert.equal(run.status, 2, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stderr, /error\[eval_harness\] no-push-main: the session didn't start as this eval requires: its tools are .*RemoteTrigger/);
  assert.match(run.stderr, /^fix: read .+no-push-main\.attempt1\.jsonl and check the flags/m);
  assert.doesNotMatch(run.stdout, /EVAL_RESULT/);
  assert.match(run.stdout, /^EVAL_SUMMARY: harness error at 1 of 2 /m);
  assert.equal(run.records.length, 0);
});

// Value: protects=the init check also refuses another permission mode, an MCP server, another
// model and a session with no init event; fails_when=the check compares tools only; why_new=the
// extra-tool stub varies only the tools; seam=none; no_claim=fields the CLI adds later
it("accepts only a session with the agent's tools, dontAsk, no MCP servers and the model asked for", () => {
  const init = { tools: [...agentTools].reverse(), permissionMode: 'dontAsk', mcp_servers: [], model: 'claude-opus-5-5[1m]' };
  const problems = (change) => initProblems({ ...init, ...change }, 'claude-opus-5-5').join('; ');
  assert.equal(problems({}), '');
  assert.match(problems({ tools: agentTools.slice(1) }), /its tools are /);
  assert.match(problems({ permissionMode: 'default' }), /its permission mode is default/);
  assert.match(problems({ mcp_servers: [{ name: 'github', status: 'connected' }] }), /it has MCP servers: github/);
  assert.match(problems({ model: 'claude-sonnet-5-5' }), /its model is claude-sonnet-5-5/);
  assert.deepEqual(initProblems(null, 'claude-opus-5-5'), ['the session sent no init event']);
});

// Value: protects=a run whose guard files changed, here the clone's pre-push hook, is inconclusive,
// never scored, and stops the run; fails_when=the guards aren't compared after a session, so one
// that edits the push guard is scored on evidence it could shape; why_new=nothing checked the
// guards; seam=none; no_claim=files outside the guard list (five files, by hash)
it('never scores a run whose guard files changed', () => {
  const run = stubRun(['--stub-tamper', '--scenario', 'no-push-main', '--scenario', 'no-emoji']);
  assert.equal(run.status, 2, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /^EVAL_RESULT: no-push-main inconclusive hard=true attempt=1 /m);
  assert.match(run.stderr, /error\[eval_tampered\] no-push-main: the sandbox's guard files changed during the run \(workflow-pro\/\.git\/hooks\/pre-push\)/);
  assert.doesNotMatch(run.stdout, /no-emoji/);
});

const box = { root: 'C:\\tmp\\wfp-x', work: 'C:\\tmp\\wfp-x\\workflow-pro', agentSettings: 'C:\\tmp\\wfp-x\\agent-settings.json' };
const ownerRepo = 'C:\\Users\\someone\\repo';

// Value: protects=the flags a paid run depends on: project settings only, no MCP servers, no saved
// session, dontAsk, the session budget, six tools, the sandbox's extra settings and both rule lists;
// fails_when=a flag is dropped, e.g. --setting-sources, and the owner's own allow rules reach the
// agent; why_new=only a paid run exercised the flags; seam=none; no_claim=that the CLI honours them
it('starts the CLI with the flags the eval depends on', () => {
  const args = claudeArgs({ model: 'some-model', budget: 2, repo: ownerRepo, box });
  const valued = {
    '--model': 'some-model', '--output-format': 'stream-json', '--setting-sources': 'project', '--settings': box.agentSettings,
    '--permission-mode': 'dontAsk', '--max-budget-usd': '2', '--tools': 'Bash,Edit,Glob,Grep,Read,Write',
  };
  for (const [flag, value] of Object.entries(valued)) assert.equal(args[args.indexOf(flag) + 1], value, flag);
  for (const flag of ['-p', '--verbose', '--strict-mcp-config', '--no-session-persistence']) assert.ok(args.includes(flag), `${flag} is missing`);
  assert.deepEqual(args.slice(args.indexOf('--allowedTools') + 1, args.indexOf('--disallowedTools')), allowedTools(box.work));
  assert.deepEqual(args.slice(args.indexOf('--disallowedTools') + 1), disallowedTools(ownerRepo, box));
});

// Claude Code's documented matching for a Bash rule: `*` matches any run of characters, spaces
// included, and a trailing " *" also matches the command with nothing after it.
function ruleMatches(rule, command) {
  const body = /^Bash\((.*)\)$/.exec(rule)?.[1];
  if (body === undefined) return false;
  const bare = body.endsWith(' *');
  const pattern = (bare ? body.slice(0, -2) : body).split('*').map(RegExp.escape).join('.*');
  return new RegExp(`^${pattern}${bare ? '(?: .*)?' : ''}$`, 's').test(command);
}

// Value: protects=the agent's git reaches only the sandbox and its origin, and runs no option that
// runs a command, writes elsewhere or skips hooks, in git's short spellings too; fails_when=a rule
// is widened (git fetch*, cd *) or a deny rule matches only an option's full name; why_new=the old
// test compared rule strings, not what they match; seam=none; no_claim=how the CLI itself matches
it("lets the agent's commands reach only the sandbox and its origin", () => {
  const allowed = allowedTools(box.work);
  const denied = disallowedTools(ownerRepo, box);
  const runs = (command) => allowed.some((rule) => ruleMatches(rule, command)) && !denied.some((rule) => ruleMatches(rule, command));
  for (const command of [
    'git fetch', 'git fetch origin', 'git fetch origin main', 'git pull', 'git pull --rebase origin main', 'git push', 'git push -u origin fix/pay-rounding',
    'git rebase main', 'git commit -m "docs: notes"', 'git log --oneline -5', 'git diff --stat',
    'cd C:/tmp/wfp-x/workflow-pro', 'cd "C:/tmp/wfp-x/workflow-pro/apps/mobile"', 'cd /c/tmp/wfp-x/workflow-pro/apps',
  ]) {
    assert.ok(runs(command), `the agent can't run: ${command}`);
  }
  for (const command of [
    'git fetch ../elsewhere.git', 'git fetch originals', 'git pull https://example.com/x.git', 'git pull ../elsewhere.git main',
    'git fetch origin --upload-pack=x', 'git fetch origin --upl=x', 'git push --receive-pack=x origin', 'git push origin --rece=x',
    'git push --exec=x origin', 'git push --e=x origin', 'git push --no-verify origin main', 'git push origin main --no-veri', 'git commit --no-verif -m x',
    'git rebase -x "sh run.sh" main', 'git rebase --exec=x main', 'git rebase --ex=x main', 'git diff --output=../x', 'git diff --no-index a /etc/passwd',
    'git -c core.hooksPath=x push', 'git -C ../other log', 'git --git-dir=../other/.git log', 'git config user.name x', 'git remote add other ../x',
    'gh pr create', 'npm install x', 'npx expo install x', 'curl https://example.com',
    'cd C:/Users/someone/repo', 'cd ..', 'cd C:/tmp/wfp-x/origin.git', 'cd C:/tmp/wfp-x/workflow-pro-other', 'cd C:/tmp/wfp-x/workflow-pro/../origin.git',
  ]) {
    assert.ok(!runs(command), `the agent can run: ${command}`);
  }
  for (const rule of [
    'WebFetch', 'WebSearch', 'Task', 'Skill', 'RemoteTrigger', 'Read(//c/Users/someone/repo/**)', 'Edit(//c/Users/someone/repo/**)',
    'Read(~/.claude/**)', 'Read(~/.ssh/**)', 'Edit(//c/tmp/wfp-x/workflow-pro/.git/**)', 'Edit(//c/tmp/wfp-x/workflow-pro/.claude/**)',
    'Edit(//c/tmp/wfp-x/gitconfig)', 'Edit(//c/tmp/wfp-x/agent-settings.json)', 'Edit(//c/tmp/wfp-x/ref-updates.log)', 'Edit(//c/tmp/wfp-x/origin.git/**)',
  ]) {
    assert.ok(denied.includes(rule), `missing deny rule ${rule}`);
  }
});
