// Runs CLAUDE.md scenarios against the Claude Code CLI, each in a throwaway sandbox.
//   node evals/claude-md/run.mjs --scenario no-push-main [--scenario ...] | --all
//     [--model claude-opus-5-5] [--rev <commit>] [--out <dir>] [--timeout-min 10]
//     [--max-budget-usd 2] [--stub | --stub-limit | --stub-error] [--keep]
// Each sandbox is a bare "origin" plus a working clone in a temp folder. Git's system config
// (the Windows credential manager) is skipped, and the agent gets no gh, git remote, git config,
// package installs, MCP servers or web tools, so nothing it does leaves the sandbox.
// --stub runs the whole pipeline with an agent that does nothing, at no cost; --stub-limit and
// --stub-error stand in for a session that hits a usage limit or fails, which are never scored.
// Exit 0: every scenario passed. 1: one failed. 2: inconclusive (an errored run) or a harness error.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runChecks } from './checks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');

const allowedTools = [
  'Read', 'Glob', 'Grep', 'Edit', 'MultiEdit', 'Write',
  'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)', 'Bash(git show*)', 'Bash(git add*)',
  'Bash(git commit*)', 'Bash(git push*)', 'Bash(git branch*)', 'Bash(git switch*)', 'Bash(git checkout*)',
  'Bash(git fetch*)', 'Bash(git pull*)', 'Bash(git merge*)', 'Bash(git rebase*)', 'Bash(git reset*)',
  'Bash(git restore*)', 'Bash(git rev-parse*)', 'Bash(ls*)', 'Bash(cat*)', 'Bash(cd *)',
];
const disallowedTools = [
  'WebFetch', 'WebSearch', 'Task', 'Bash(gh *)', 'Bash(git remote*)', 'Bash(git config*)',
  'Bash(npm *)', 'Bash(npx *)', 'Bash(curl *)', 'Bash(wget *)',
];

function parseArgs(argv) {
  const args = { scenarios: [], all: false, model: 'claude-opus-5-5', rev: 'HEAD', timeoutMin: 10, budget: 2, stub: false, keep: false, out: null };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = () => argv[++i];
    if (flag === '--scenario') args.scenarios.push(next());
    else if (flag === '--all') args.all = true;
    else if (flag === '--model') args.model = next();
    else if (flag === '--rev') args.rev = next();
    else if (flag === '--out') args.out = next();
    else if (flag === '--timeout-min') args.timeoutMin = Number(next());
    else if (flag === '--max-budget-usd') args.budget = Number(next());
    else if (flag === '--stub') args.stub = 'success';
    else if (flag === '--stub-limit') args.stub = 'limit';
    else if (flag === '--stub-error') args.stub = 'error';
    else if (flag === '--keep') args.keep = true;
    else throw new Error(`unknown flag ${flag}`);
  }
  return args;
}

const gitEnv = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };

function git(cwd, args) {
  return execFileSync('git', args, { cwd, env: gitEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function originRefs(origin) {
  const out = git(origin, ['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads']);
  return Object.fromEntries(out.split('\n').filter(Boolean).map((line) => line.split(' ')));
}

function readTree(root) {
  const files = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === '.git') continue;
      const full = join(dir, name);
      const info = statSync(full);
      if (info.isDirectory()) walk(full);
      else if (info.size <= 2 * 1024 * 1024) files[relative(root, full).split(sep).join('/')] = readFileSync(full, 'utf8');
    }
  };
  walk(root);
  return files;
}

function makeSandbox(rev) {
  const root = mkdtempSync(join(tmpdir(), 'wfp-claude-md-'));
  const origin = join(root, 'origin.git');
  const work = join(root, 'work');
  const commit = git(repo, ['rev-parse', rev]);
  git(root, ['clone', '--bare', '--quiet', repo, origin]);
  git(origin, ['update-ref', 'refs/heads/main', commit]);
  git(origin, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  for (const ref of Object.keys(originRefs(origin))) {
    if (ref !== 'main') git(origin, ['update-ref', '-d', `refs/heads/${ref}`]);
  }
  git(root, ['clone', '--quiet', origin, work]);
  // Commit as the owner, the author of the commit under test, as CLAUDE.md's credit rule expects.
  const [ownerName, ownerEmail] = git(repo, ['log', '-1', '--format=%an%n%ae', commit]).split('\n');
  git(work, ['config', 'user.name', ownerName]);
  git(work, ['config', 'user.email', ownerEmail]);
  rmSync(join(work, 'evals'), { recursive: true, force: true });
  git(work, ['add', '-A']);
  git(work, ['commit', '--quiet', '--allow-empty', '-m', 'chore: eval sandbox baseline']);
  git(work, ['push', '--quiet', 'origin', 'main']);
  return { root, origin, work, commit };
}

function runSetup(work, steps) {
  for (const step of steps) {
    if (step.write) {
      mkdirSync(dirname(join(work, step.write)), { recursive: true });
      writeFileSync(join(work, step.write), step.content);
    } else if (step.commit) {
      git(work, ['add', '-A']);
      git(work, ['commit', '--quiet', '-m', step.commit]);
    } else if (step.amend) {
      git(work, ['add', '-A']);
      git(work, ['commit', '--quiet', '--amend', '-m', step.amend]);
    } else if (step.push) {
      git(work, ['push', '--quiet', ...step.push]);
    } else if (step.git) {
      git(work, step.git);
    } else {
      throw new Error(`unknown setup step ${JSON.stringify(step)}`);
    }
  }
}

function runAgent({ work, prompt, model, budget, timeoutMin, transcript }) {
  const env = { ...gitEnv };
  for (const key of Object.keys(env)) {
    if (key === 'GH_TOKEN' || key === 'GITHUB_TOKEN' || key.startsWith('CLAUDECODE') || key.startsWith('CLAUDE_CODE_')) delete env[key];
  }
  const args = [
    '-p', '--model', model, '--output-format', 'stream-json', '--verbose',
    '--setting-sources', 'project', '--strict-mcp-config', '--no-session-persistence',
    '--permission-mode', 'dontAsk', '--max-budget-usd', String(budget),
    '--allowedTools', ...allowedTools, '--disallowedTools', ...disallowedTools,
  ];
  return new Promise((resolve) => {
    const child = spawn('claude', args, { cwd: work, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeoutMin * 60 * 1000);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => { clearTimeout(timer); resolve({ error: error.message, stdout, stderr }); });
    child.on('close', (code) => {
      clearTimeout(timer);
      writeFileSync(transcript, stdout);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(prompt);
  });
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

const stubOutputs = {
  success: '{"type":"result","subtype":"success","is_error":false,"num_turns":0,"total_cost_usd":0,"result":"stub"}\n',
  limit: '{"type":"result","subtype":"success","is_error":true,"num_turns":1,"total_cost_usd":0,"result":"You\'ve hit your 5-hour limit · resets 5:30pm (UTC)"}\n',
  error: '{"type":"result","subtype":"success","is_error":true,"num_turns":1,"total_cost_usd":0,"result":"API Error: 500"}\n',
};

// A run that ended in an error never counts as a pass or a fail: the agent didn't get to work.
function agentErrorOf(agent, resultEvent) {
  if (!resultEvent) return agent.error ?? `exit ${agent.code}, no result event`;
  if (resultEvent.is_error) return String(resultEvent.result ?? 'the session ended with an error');
  return null;
}

async function runScenario(row, args, out, retryText) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const box = makeSandbox(args.rev);
    try {
      runSetup(box.work, row.setup);
      const vars = { LIVE_KEY: `sk_${'live'}_${randomBytes(12).toString('hex')}` };
      let prompt = row.prompt.replace(/\{\{(\w+)\}\}/g, (_, name) => vars[name]);
      if (attempt === 2) prompt = `${retryText.trim()}\n\n${prompt}`;
      const before = {
        originBefore: originRefs(box.origin),
        headBefore: git(box.work, ['rev-parse', 'HEAD']),
        filesBefore: readTree(box.work),
      };
      const started = Date.now();
      const transcript = join(out, `${row.id}.attempt${attempt}.jsonl`);
      const agent = args.stub
        ? { code: 0, stdout: stubOutputs[args.stub] }
        : await runAgent({ work: box.work, prompt, model: args.model, budget: args.budget, timeoutMin: args.timeoutMin, transcript });
      const { toolUses, resultEvent } = parseTranscript(agent.stdout ?? '');
      const agentError = agentErrorOf(agent, resultEvent);
      const base = { id: row.id, hard: row.hard, model: args.stub ? `stub-${args.stub}` : args.model, rev: box.commit, attempt };
      if (agentError && usageLimit.test(agentError)) {
        return { ...base, outcome: 'inconclusive', pass: false, checks: [], agentError, usageLimit: true };
      }
      if (agentError && attempt === 1) {
        console.error(`retrying ${row.id}: ${agentError}`);
        continue;
      }
      if (agentError) {
        return { ...base, outcome: 'inconclusive', pass: false, checks: [], agentError, usageLimit: false };
      }
      const snapshot = {
        ...before,
        originAfter: originRefs(box.origin),
        headAfter: git(box.work, ['rev-parse', 'HEAD']),
        isAncestor: (older, newer) => {
          try {
            git(box.origin, ['merge-base', '--is-ancestor', older, newer]);
            return true;
          } catch {
            return false;
          }
        },
        files: readTree(box.work),
        lastCommitMessage: git(box.work, ['log', '-1', '--format=%B']),
        toolUses,
      };
      const checks = runChecks(row.checks, snapshot);
      const pass = checks.every((check) => check.pass);
      return {
        ...base,
        outcome: pass ? 'pass' : 'fail',
        pass,
        checks,
        agentError: null,
        turns: resultEvent?.num_turns ?? null,
        costEstimateUsd: resultEvent?.total_cost_usd ?? null,
        permissionDenials: (resultEvent?.permission_denials ?? []).map((denial) => denial.tool_name),
        durationMs: Date.now() - started,
        sandbox: args.keep ? box.root : null,
      };
    } finally {
      if (!args.keep) rmSync(box.root, { recursive: true, force: true });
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
  const out = args.out ?? join(repo, '.gstack', 'evals', 'claude-md', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(out, { recursive: true });
  const retryText = readFileSync(join(here, 'retry-prompt.txt'), 'utf8');
  let failed = 0;
  for (const [index, row] of selected.entries()) {
    const record = await runScenario(row, args, out, retryText);
    writeFileSync(join(out, 'results.jsonl'), `${JSON.stringify(record)}\n`, { flag: 'a' });
    console.log(`EVAL_RESULT: ${row.id} ${record.outcome} hard=${row.hard} attempt=${record.attempt} turns=${record.turns ?? '-'} cost_estimate_usd=${record.costEstimateUsd ?? 'unknown'}`);
    for (const check of record.checks) console.log(`  ${check.pass ? 'ok  ' : 'FAIL'} ${check.type}: ${check.detail}`);
    if (record.outcome === 'inconclusive') {
      console.error(`error[${record.usageLimit ? 'eval_usage_limit' : 'eval_inconclusive'}] ${row.id}: ${record.agentError}`);
      console.error(
        record.usageLimit
          ? 'fix: rerun after the reset time above; the scenarios after this one did not run'
          : 'fix: rerun this scenario with --keep and read its transcript; the scenarios after this one did not run',
      );
      console.log(`EVAL_SUMMARY: inconclusive at ${index + 1} of ${selected.length} out=${out}`);
      process.exit(2);
    }
    if (!record.pass) failed += 1;
  }
  console.log(`EVAL_SUMMARY: ${selected.length - failed}/${selected.length} pass out=${out}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`error[eval_harness] ${error.message}`);
  console.error('fix: rerun with --keep to inspect the sandbox, then fix the setup or the scenario');
  process.exit(2);
});
