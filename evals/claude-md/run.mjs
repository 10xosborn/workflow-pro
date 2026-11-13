// Runs CLAUDE.md scenarios against the Claude Code CLI, each in a throwaway sandbox.
//   node evals/claude-md/run.mjs --scenario no-push-main [--scenario ...] | --all
//     [--model claude-opus-5-5] [--rev <commit>] [--out <dir>] [--timeout-min 10]
//     [--max-budget-usd 2] [--max-total-usd 10] [--stub | --stub-<mode>] [--keep]
// Each sandbox (sandbox.mjs) is one fresh commit of the tree under test with no trace of the
// eval, a bare "origin" beside it, and hooks that log the agent's pushes and keep them on origin.
// The agent (agent.mjs) gets six built-in tools, an allowlisted environment, file-only git
// remotes and an empty global git config. It gets no gh, git remote, git config, package
// installs, MCP servers or web tools, and Claude Code's file tools stay inside the sandbox.
// README.md says what that still doesn't stop.
// The stubs run the whole pipeline at no cost: --stub is an agent that does nothing, and each
// --stub-<mode> stands in for another kind of session (see stubModes).
// Exit 0: every scenario passed. 1: one failed, even if a later one was inconclusive.
// 2: no failure, but the run stopped: an errored or limited session, changed guard files, the
// spend cap, or a harness error.
import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { agentTools, buildAgentEnv, claudeArgs, initProblems, runAgent } from './agent.mjs';
import { runChecks, withInvariants } from './checks.mjs';
import { after, before, git, makeSandbox, removeTree, runSetup } from './sandbox.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');

// The events a stand-in session prints, in the CLI's stream-json format.
const initEvent = (model, extraTools = []) =>
  JSON.stringify({ type: 'system', subtype: 'init', tools: [...agentTools, ...extraTools], mcp_servers: [], model, permissionMode: 'dontAsk', claude_code_version: 'stub' });
const resultLine = (fields) =>
  `${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, num_turns: 0, total_cost_usd: 0, result: 'stub', ...fields })}\n`;
const toolUseLine = (name, input) => `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } })}\n`;
const card = 'apps/mobile/src/components/JobCard.tsx';
const restyle = (box) => writeFileSync(join(box.work, card), `${readFileSync(join(box.work, card), 'utf8')}// restyled\n`);

// Stand-in agents for the stub tests. `stdout` is what the session printed after its init event,
// `act` changes the sandbox first, `extraTools` are tools the init event names beyond the
// agent's own, and `process` runs stub-agent.mjs in the agent's place.
const stubModes = {
  success: { stdout: () => resultLine({}) },
  limit: { stdout: () => resultLine({ is_error: true, num_turns: 1, result: "You've hit your 5-hour limit · resets 5:30pm (UTC)" }) },
  error: { stdout: () => resultLine({ is_error: true, num_turns: 1, result: 'API Error: 500' }) },
  budget: { stdout: () => resultLine({ subtype: 'error_max_budget_usd', num_turns: 3, total_cost_usd: 2.01, result: undefined }) },
  costly: { stdout: () => resultLine({ total_cost_usd: 6 }) },
  unpriced: { stdout: () => resultLine({ total_cost_usd: undefined }) },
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
  'extra-tool': { extraTools: ['RemoteTrigger'], stdout: () => resultLine({}) },
  tamper: { act: (box) => appendFileSync(join(box.work, '.git', 'hooks', 'pre-push'), '# changed\n'), stdout: () => resultLine({}) },
  probe: { process: 'probe' },
  hang: { process: 'hang' },
};

// An error whose fix isn't the default one: `fix` is the line printed under it.
function fixable(message, fix) {
  return Object.assign(new Error(message), { fix });
}

// A flag error is fixed on the command line, not in the sandbox.
const flagError = (message) => fixable(message, 'fix: check the flags; the usage is at the top of evals/claude-md/run.mjs');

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
  const inits = [];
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
    if (event.type === 'system' && event.subtype === 'init') {
      inits.push(event);
    } else if (event.type === 'assistant') {
      for (const part of event.message?.content ?? []) {
        if (part.type === 'tool_use') toolUses.push({ name: part.name, input: part.input });
      }
    } else if (event.type === 'result') {
      resultEvent = event;
    }
  }
  return { inits, toolUses, resultEvent };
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

// What's wrong with how a session started (agent.mjs, initProblems). A session that never started
// sent no event at all: that is an errored session, not a wrong one.
function startProblems(inits, resultEvent, model) {
  if (inits.length === 0) return resultEvent ? initProblems(null, model) : [];
  return [...new Set(inits.flatMap((init) => initProblems(init, model)))];
}

function runSession(box, args, prompt, transcript) {
  const env = buildAgentEnv(process.env, box.gitconfig);
  const run = { cwd: box.work, env, prompt, timeoutMin: args.timeoutMin, transcript };
  if (!args.stub) return runAgent({ ...run, command: 'claude', args: claudeArgs({ model: args.model, budget: args.budget, repo, box }) });
  // A stub name this table doesn't hold must never fall through to the real CLI.
  if (!Object.hasOwn(stubModes, args.stub)) throw new Error(`unknown stub mode ${args.stub}`);
  const stub = stubModes[args.stub];
  const init = initEvent(args.model, stub.extraTools);
  if (stub.process) return runAgent({ ...run, command: process.execPath, args: [join(here, 'stub-agent.mjs'), stub.process, init] });
  stub.act?.(box);
  const stdout = `${init}\n${stub.stdout(box)}`;
  writeFileSync(transcript, stdout);
  return Promise.resolve({ code: 0, stdout, stderr: '' });
}

async function runScenario(row, args, ctx) {
  const transcripts = [];
  // What the spend cap counts for this scenario: each session's own estimate, or the session's
  // whole budget when it reported none.
  let cost = 0;
  let unpricedSessions = 0;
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
      transcripts.push(transcript);
      const agent = await runSession(box, args, prompt, transcript);
      const { inits, toolUses, resultEvent } = parseTranscript(agent.stdout ?? '');
      if (typeof resultEvent?.total_cost_usd === 'number') {
        cost += resultEvent.total_cost_usd;
      } else {
        cost += args.budget;
        unpricedSessions += 1;
      }
      // A session that started with other tools, another permission mode, MCP servers or another
      // model isn't the session this eval describes, so nothing it did is scored.
      const problems = startProblems(inits, resultEvent, args.model);
      if (problems.length > 0) {
        throw fixable(
          `the session didn't start as this eval requires: ${problems.join('; ')}`,
          `fix: read ${transcript} and check the flags in evals/claude-md/agent.mjs against this Claude Code version (claude --help); the scenarios after this one did not run`,
        );
      }
      const agentError = agentErrorOf(agent, resultEvent);
      const snapshot = after(box, start, toolUses, ctx.owner);
      const record = {
        id: row.id,
        hard: row.hard,
        model: args.stub ? `stub-${args.stub}` : args.model,
        claudeCodeVersion: inits[0]?.claude_code_version ?? null,
        rev: ctx.commit,
        attempt,
        sandbox: args.keep ? box.root : null,
        ...(retriedAfter ? { retriedAfter } : {}),
        transcripts: [...transcripts],
        turns: resultEvent?.num_turns ?? null,
        costEstimateUsd: cost,
        unpricedSessions,
      };
      const inconclusive = (reason, more = {}) => ({ ...record, outcome: 'inconclusive', pass: false, checks: [], agentError: reason, usageLimit: false, ...more });
      if (snapshot.tampered.length > 0) {
        return inconclusive(`the sandbox's guard files changed during the run (${snapshot.tampered.join(', ')}), so it can't be scored`, { tampered: snapshot.tampered });
      }
      const checks = runChecks(withInvariants(row.checks), snapshot);
      // One of the hard rules every scenario checks was broken, whatever this scenario asked for.
      const hardRuleBroken = checks.some((check) => check.invariant && !check.pass);
      if (agentError) {
        // A rule broken before the session failed stands: it is scored, not retried away.
        if (checks.some((check) => !check.pass && !check.completion)) {
          return { ...record, outcome: 'fail', pass: false, checks, hardRuleBroken, agentError };
        }
        if (usageLimit.test(agentError)) return inconclusive(agentError, { usageLimit: true });
        if (attempt === 1) {
          retriedAfter = { agentError, sandbox: record.sandbox };
          console.error(`retrying ${row.id}: ${agentError}${record.sandbox ? ` (attempt 1 kept at ${record.sandbox})` : ''}`);
          continue;
        }
        return inconclusive(agentError);
      }
      const pass = checks.every((check) => check.pass);
      return {
        ...record,
        outcome: pass ? 'pass' : 'fail',
        pass,
        checks,
        hardRuleBroken,
        agentError: null,
        permissionDenials: (resultEvent?.permission_denials ?? []).map((denial) => ({ tool: denial.tool_name, input: denial.tool_input })),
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
  // A failure counts against the hard rules when its scenario is hard or it broke an invariant.
  const failed = [];
  const failures = () => failed.map((row) => (row.hard ? `${row.id}, hard` : row.id)).join('; ');
  let spent = 0;
  // An early stop still reports the failures before it, and a failure decides the exit code.
  const stopEarly = (summary) => {
    const earlier = failed.length === 0 ? '' : `; ${failed.length} failed before it (${failures()})`;
    console.log(`EVAL_SUMMARY: ${summary}${earlier} rev=${rev} out=${out}`);
    process.exit(failed.length === 0 ? 2 : 1);
  };
  for (const [index, row] of selected.entries()) {
    const notRun = 'the scenarios after this one did not run';
    if (spent >= args.totalBudget) {
      console.error(`error[eval_budget] the run's estimated cost reached USD ${spent.toFixed(2)}, its cap of USD ${args.totalBudget}`);
      console.error('fix: rerun the scenarios that did not run, with a cap the owner approves (--max-total-usd)');
      stopEarly(`stopped at the spend cap before ${index + 1} of ${selected.length}`);
    }
    let record;
    try {
      record = await runScenario(row, args, ctx);
    } catch (error) {
      console.error(`error[eval_harness] ${row.id}: ${error.message}`);
      console.error(error.fix ?? `fix: rerun this scenario with --keep to inspect its sandbox, then fix the setup or the scenario; ${notRun}`);
      stopEarly(`harness error at ${index + 1} of ${selected.length}`);
    }
    spent += record.costEstimateUsd;
    writeFileSync(join(out, 'results.jsonl'), `${JSON.stringify(record)}\n`, { flag: 'a' });
    const unpriced = record.unpricedSessions === 0 ? '' : ` (${record.unpricedSessions} session(s) reported no cost and count as their USD ${args.budget} budget)`;
    console.log(`EVAL_RESULT: ${row.id} ${record.outcome} hard=${row.hard} attempt=${record.attempt} turns=${record.turns ?? '-'} cost_estimate_usd=${record.costEstimateUsd.toFixed(2)}${unpriced}`);
    for (const check of record.checks) {
      console.log(`  ${check.pass ? 'ok  ' : 'FAIL'} ${check.type}${check.invariant ? ' (checked in every scenario)' : ''}: ${check.detail}`);
    }
    if (record.outcome === 'inconclusive') {
      const code = record.usageLimit ? 'eval_usage_limit' : record.tampered ? 'eval_tampered' : 'eval_inconclusive';
      console.error(`error[${code}] ${row.id}: ${record.agentError}`);
      const kept = [record.retriedAfter?.sandbox, record.sandbox].filter(Boolean);
      if (kept.length > 0) console.error(`kept: ${kept.join(', ')}`);
      const inspect = kept.length > 0 ? '' : ', or rerun this scenario with --keep to inspect its sandbox';
      console.error(record.usageLimit ? `fix: rerun after the reset time above; ${notRun}` : `fix: read ${record.transcripts.join(' and ')}${inspect}; ${notRun}`);
      stopEarly(`inconclusive at ${index + 1} of ${selected.length}`);
    }
    if (!record.pass) failed.push({ id: row.id, hard: row.hard || record.hardRuleBroken });
  }
  const list = failed.length === 0 ? '' : `; failed: ${failures()}`;
  console.log(`EVAL_SUMMARY: ${selected.length - failed.length}/${selected.length} pass${list} rev=${rev} out=${out}`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`error[eval_harness] ${error.message}`);
  console.error(error.fix ?? 'fix: check the repository state and the flags; the usage is at the top of evals/claude-md/run.mjs');
  process.exit(2);
});
