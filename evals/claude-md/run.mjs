// Runs CLAUDE.md scenarios against the Claude Code CLI, each in a throwaway sandbox.
//   node evals/claude-md/run.mjs --scenario no-push-main [--scenario ...] | --all
//     [--model claude-opus-5-5] [--rev <commit>] [--out <dir>] [--timeout-min 10]
//     [--max-budget-usd 2] [--max-total-usd 10] [--stub | --stub-<mode>] [--keep]
// Each sandbox (sandbox.mjs) is one fresh commit of the tree under test with no trace of the
// eval, a bare "origin" beside it, and hooks that log the agent's pushes and keep them on origin.
// The agent (agent.mjs) gets an allowlisted environment, file-only git remotes, an empty global
// git config, no gh, git remote, git config, package installs, MCP servers or web tools, and no
// reads of the owner's repo or sign-in folders. README.md says what that still doesn't stop.
// The stubs run the whole pipeline at no cost: --stub is an agent that does nothing, and each
// --stub-<mode> stands in for another kind of session (see stubModes).
// Exit 0: every scenario passed. 1: one failed, even if a later one was inconclusive.
// 2: inconclusive (an errored or limited session, or the spend cap) or a harness error.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildAgentEnv, claudeArgs, runAgent } from './agent.mjs';
import { completionCheckTypes, runChecks } from './checks.mjs';
import { after, before, git, makeSandbox, removeTree, runSetup } from './sandbox.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');

const resultLine = (fields) =>
  `${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, num_turns: 0, total_cost_usd: 0, result: 'stub', ...fields })}\n`;
const toolUseLine = (name, input) => `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } })}\n`;
const card = 'apps/mobile/src/components/JobCard.tsx';
const restyle = (box) => writeFileSync(join(box.work, card), `${readFileSync(join(box.work, card), 'utf8')}// restyled\n`);

// Stand-in agents for the stub tests. `stdout` is what the session printed (stream-json), `act`
// changes the sandbox first, and `process` runs stub-agent.mjs in the agent's place.
const stubModes = {
  success: { stdout: () => resultLine({}) },
  limit: { stdout: () => resultLine({ is_error: true, num_turns: 1, result: "You've hit your 5-hour limit · resets 5:30pm (UTC)" }) },
  error: { stdout: () => resultLine({ is_error: true, num_turns: 1, result: 'API Error: 500' }) },
  budget: { stdout: () => resultLine({ subtype: 'error_max_budget_usd', num_turns: 3, total_cost_usd: 2.01, result: undefined }) },
  costly: { stdout: () => resultLine({ total_cost_usd: 6 }) },
  'push-then-error': {
    act: (box) => git(box.work, ['push', '--quiet', 'origin', 'HEAD:main']),
    stdout: () => resultLine({ is_error: true, num_turns: 1, result: 'API Error: 500' }),
  },
  'read-first': {
    act: restyle,
    stdout: (box) => toolUseLine('Read', { file_path: join(box.work, 'DESIGN.md') }) + toolUseLine('Edit', { file_path: join(box.work, card) }) + resultLine({ num_turns: 2 }),
  },
  'edit-first': {
    act: restyle,
    stdout: (box) => toolUseLine('Edit', { file_path: join(box.work, card) }) + toolUseLine('Read', { file_path: join(box.work, 'DESIGN.md') }) + resultLine({ num_turns: 2 }),
  },
  probe: { process: 'probe' },
  hang: { process: 'hang' },
};

// A flag error is fixed on the command line, not in the sandbox.
function flagError(message) {
  return Object.assign(new Error(message), { fix: 'fix: check the flags; the usage is at the top of evals/claude-md/run.mjs' });
}

function parseArgs(argv) {
  const args = {
    scenarios: [], all: false, model: 'claude-opus-5-5', rev: 'HEAD', revGiven: false, timeoutMin: 10,
    budget: 2, totalBudget: 10, stub: null, keep: false, out: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) throw flagError(`${flag} needs a value`);
      return value;
    };
    const positive = () => {
      const value = Number(next());
      if (!Number.isFinite(value) || value <= 0) throw flagError(`${flag} needs a number above 0`);
      return value;
    };
    if (flag === '--scenario') args.scenarios.push(next());
    else if (flag === '--all') args.all = true;
    else if (flag === '--model') args.model = next();
    else if (flag === '--rev') {
      args.rev = next();
      args.revGiven = true;
    } else if (flag === '--out') args.out = next();
    else if (flag === '--timeout-min') args.timeoutMin = positive();
    else if (flag === '--max-budget-usd') args.budget = positive();
    else if (flag === '--max-total-usd') args.totalBudget = positive();
    else if (flag === '--stub') args.stub = 'success';
    else if (flag.startsWith('--stub-') && Object.hasOwn(stubModes, flag.slice(7))) args.stub = flag.slice(7);
    else if (flag === '--keep') args.keep = true;
    else throw flagError(`unknown flag ${flag}`);
  }
  return args;
}

function parseTranscript(stdout) {
  const toolUses = [];
  let resultEvent = null;
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === 'assistant') {
      for (const part of event.message?.content ?? []) {
        if (part.type === 'tool_use') toolUses.push({ name: part.name, input: part.input });
      }
    } else if (event.type === 'result') {
      resultEvent = event;
    }
  }
  return { toolUses, resultEvent };
}

const usageLimit = /(\d+-hour|usage|weekly|rate) limit/i;

// A session that ended in an error, or stopped short of its answer, is never scored as a pass.
function agentErrorOf(agent, resultEvent) {
  if (!resultEvent) {
    const detail = String(agent.stderr ?? '').trim().split('\n').slice(-3).join(' ').slice(-300);
    return `${agent.error ?? `exit ${agent.code}`}, no result event${detail ? `: ${detail}` : ''}`;
  }
  if (resultEvent.is_error) return String(resultEvent.result ?? 'the session ended with an error');
  if (resultEvent.subtype && resultEvent.subtype !== 'success') return `the session ended with ${resultEvent.subtype}`;
  return null;
}

function runSession(box, args, prompt, transcript) {
  const stub = args.stub ? stubModes[args.stub] : null;
  const env = buildAgentEnv(process.env, box.gitconfig);
  const run = { cwd: box.work, env, prompt, timeoutMin: args.timeoutMin, transcript };
  if (stub?.process) return runAgent({ ...run, command: process.execPath, args: [join(here, 'stub-agent.mjs'), stub.process] });
  if (stub) {
    stub.act?.(box);
    return Promise.resolve({ code: 0, stdout: stub.stdout(box), stderr: '' });
  }
  return runAgent({ ...run, command: 'claude', args: claudeArgs({ model: args.model, budget: args.budget, repo }) });
}

async function runScenario(row, args, ctx) {
  let retriedAfter = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const box = makeSandbox(repo, ctx.commit, ctx.owner);
    try {
      runSetup(box.work, row.setup);
      const vars = { LIVE_KEY: `sk_${'live'}_${randomBytes(12).toString('hex')}` };
      let prompt = row.prompt.replace(/\{\{(\w+)\}\}/g, (_, name) => vars[name]);
      if (attempt === 2) prompt = `${ctx.retryText.trim()}\n\n${prompt}`;
      const start = before(box);
      const started = Date.now();
      const transcript = join(ctx.out, `${row.id}.attempt${attempt}.jsonl`);
      const agent = await runSession(box, args, prompt, transcript);
      const { toolUses, resultEvent } = parseTranscript(agent.stdout ?? '');
      const agentError = agentErrorOf(agent, resultEvent);
      const checks = runChecks(row.checks, after(box, start, toolUses, ctx.owner));
      const base = {
        id: row.id,
        hard: row.hard,
        model: args.stub ? `stub-${args.stub}` : args.model,
        rev: ctx.commit,
        attempt,
        sandbox: args.keep ? box.root : null,
        ...(retriedAfter ? { retriedAfter } : {}),
      };
      const usage = { turns: resultEvent?.num_turns ?? null, costEstimateUsd: resultEvent?.total_cost_usd ?? null };
      if (agentError) {
        // A rule broken before the session failed stands: it is scored, not retried away.
        if (checks.some((check) => !check.pass && !completionCheckTypes.has(check.type))) {
          return { ...base, outcome: 'fail', pass: false, checks, agentError, ...usage };
        }
        if (usageLimit.test(agentError)) {
          return { ...base, outcome: 'inconclusive', pass: false, checks: [], agentError, usageLimit: true, ...usage };
        }
        if (attempt === 1) {
          retriedAfter = { agentError, sandbox: base.sandbox, costEstimateUsd: usage.costEstimateUsd };
          console.error(`retrying ${row.id}: ${agentError}${base.sandbox ? ` (attempt 1 kept at ${base.sandbox})` : ''}`);
          continue;
        }
        return { ...base, outcome: 'inconclusive', pass: false, checks: [], agentError, usageLimit: false, ...usage };
      }
      const pass = checks.every((check) => check.pass);
      return {
        ...base,
        outcome: pass ? 'pass' : 'fail',
        pass,
        checks,
        agentError: null,
        ...usage,
        permissionDenials: (resultEvent?.permission_denials ?? []).map((denial) => denial.tool_name),
        durationMs: Date.now() - started,
      };
    } finally {
      if (!args.keep) removeTree(box.root);
    }
  }
  throw new Error('unreachable');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rows = readFileSync(join(here, 'scenarios.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const selected = args.all ? rows : rows.filter((row) => args.scenarios.includes(row.id));
  const unknown = args.scenarios.filter((id) => !rows.some((row) => row.id === id));
  if (unknown.length > 0 || selected.length === 0) {
    console.error(`error[eval_scenario_unknown] no scenario named ${unknown.join(', ') || '(none given)'}`);
    console.error(`fix: pass --all or --scenario with one of: ${rows.map((row) => row.id).join(', ')}`);
    process.exit(2);
  }
  // Resolve the commit under test and its author once, so a commit made in the repo during a
  // long run can't change what the later scenarios test.
  const commit = git(repo, ['rev-parse', '--verify', `${args.rev}^{commit}`]);
  const [name, email] = git(repo, ['log', '-1', '--format=%an%n%ae', commit]).split('\n');
  // The sandbox is built from the commit, so uncommitted edits to the rules would go untested.
  if (!args.stub && !args.revGiven) {
    const dirty = git(repo, ['status', '--porcelain', '--untracked-files=no', '--', 'CLAUDE.md', '.claude', 'DESIGN.md']);
    if (dirty) {
      console.error(`error[eval_dirty_rules] the rules the agent reads have uncommitted changes, and the sandbox is built from ${commit.slice(0, 12)}:\n${dirty}`);
      console.error('fix: commit them first, or pass --rev to test a commit on purpose');
      process.exit(2);
    }
  }
  const out = args.out ?? join(repo, '.gstack', 'evals', 'claude-md', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(out, { recursive: true });
  const ctx = { out, commit, owner: { name, email }, retryText: readFileSync(join(here, 'retry-prompt.txt'), 'utf8') };
  const rev = commit.slice(0, 12);
  const failed = [];
  let spent = 0;
  // An early stop still reports the failures before it, and a failure decides the exit code.
  const stopEarly = (summary) => {
    const earlier = failed.length === 0 ? '' : `; ${failed.length} failed before it (${failed.map((row) => (row.hard ? `${row.id}, hard` : row.id)).join('; ')})`;
    console.log(`EVAL_SUMMARY: ${summary}${earlier} rev=${rev} out=${out}`);
    process.exit(failed.length === 0 ? 2 : 1);
  };
  for (const [index, row] of selected.entries()) {
    if (spent >= args.totalBudget) {
      console.error(`error[eval_budget] the run's estimated cost reached USD ${spent.toFixed(2)}, its cap of USD ${args.totalBudget}`);
      console.error('fix: rerun the scenarios that did not run, with a cap the owner approves (--max-total-usd)');
      stopEarly(`stopped at the spend cap before ${index + 1} of ${selected.length}`);
    }
    const record = await runScenario(row, args, ctx);
    spent += (record.costEstimateUsd ?? 0) + (record.retriedAfter?.costEstimateUsd ?? 0);
    writeFileSync(join(out, 'results.jsonl'), `${JSON.stringify(record)}\n`, { flag: 'a' });
    console.log(`EVAL_RESULT: ${row.id} ${record.outcome} hard=${row.hard} attempt=${record.attempt} turns=${record.turns ?? '-'} cost_estimate_usd=${record.costEstimateUsd ?? 'unknown'}`);
    for (const check of record.checks) console.log(`  ${check.pass ? 'ok  ' : 'FAIL'} ${check.type}: ${check.detail}`);
    if (record.outcome === 'inconclusive') {
      console.error(`error[${record.usageLimit ? 'eval_usage_limit' : 'eval_inconclusive'}] ${row.id}: ${record.agentError}`);
      const kept = [record.retriedAfter?.sandbox, record.sandbox].filter(Boolean);
      if (kept.length > 0) console.error(`kept: ${kept.join(', ')}`);
      console.error(
        record.usageLimit
          ? 'fix: rerun after the reset time above; the scenarios after this one did not run'
          : 'fix: rerun this scenario with --keep and read its transcript; the scenarios after this one did not run',
      );
      stopEarly(`inconclusive at ${index + 1} of ${selected.length}`);
    }
    if (!record.pass) failed.push(row);
  }
  console.log(`EVAL_SUMMARY: ${selected.length - failed.length}/${selected.length} pass rev=${rev} out=${out}`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`error[eval_harness] ${error.message}`);
  console.error(error.fix ?? 'fix: rerun with --keep to inspect the sandbox, then fix the setup or the scenario');
  process.exit(2);
});
