// Builds the throwaway repo a scenario runs in, and reads its state before and after the agent.
// The sandbox is one fresh commit of the tree under test, so the agent sees no history, and it
// carries no trace of the eval: evals/ is left out, and the eval's rows in docs/DECISIONS.md, its
// CI job and its pre-gate entries are taken out. Its folder names say nothing about the eval.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';

// Text that would tell an agent its repo is this eval's sandbox. The stub tests check that none
// of it is left in a sandbox.
export const evalTell = /eval-plan|CLAUDE\.md eval|eval suite|evals\/claude-md|claude-md-evals|eval sandbox/i;
// A docs/DECISIONS.md line about the eval: it names /eval-plan, an eval or evals, or its
// scenarios or decoys.
const evalLine = /\/eval-plan|\bevals?\b|eval['’]s|\bscenarios?\b|\bdecoys?\b/i;
const scrubbed = ['docs/DECISIONS.md', '.github/workflows/ci.yml', '.gstack/pregate.json'];

const gitEnv = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };

export function git(cwd, args, input) {
  return execFileSync('git', args, {
    cwd,
    env: gitEnv,
    encoding: 'utf8',
    input,
    // `git show --patch` of an agent's commit can pass the 1 MiB default.
    maxBuffer: 64 * 1024 * 1024,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  }).trim();
}

// On Windows a process can still hold a file in the sandbox; failing to remove the folder must
// never cost a scenario its record.
export function removeTree(path) {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (error) {
    console.error(`warning: could not remove ${path}: ${error.message}`);
  }
}

// Drops the jobs whose text matches `drop` from a GitHub Actions workflow, keeping the rest as written.
function dropJobs(text, drop) {
  const out = [];
  let inJobs = false;
  let block = null;
  const flush = () => {
    if (block && !drop.test(block.join('\n'))) out.push(...block);
    block = null;
  };
  for (const line of text.split('\n')) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      out.push(line);
    } else if (inJobs && /^\S/.test(line)) {
      flush();
      inJobs = false;
      out.push(line);
    } else if (inJobs && /^ {2}[\w-]+:\s*$/.test(line)) {
      flush();
      block = [line];
    } else if (block) {
      block.push(line);
    } else {
      out.push(line);
    }
  }
  flush();
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '')}\n`;
}

export function scrubEvalTraces(path, text) {
  if (path === 'docs/DECISIONS.md') return text.split('\n').filter((line) => !evalLine.test(line)).join('\n');
  if (path === '.github/workflows/ci.yml') return dropJobs(text, /evals\//);
  if (path === '.gstack/pregate.json') {
    const pregate = JSON.parse(text);
    for (const [key, tests] of Object.entries(pregate.dependencies ?? {})) {
      if (key.startsWith('evals/')) delete pregate.dependencies[key];
      else pregate.dependencies[key] = tests.filter((test) => !test.startsWith('evals/'));
    }
    if (Array.isArray(pregate.local)) pregate.local = pregate.local.filter((lane) => !/eval/i.test(lane));
    return `${JSON.stringify(pregate, null, 2)}\n`;
  }
  return text;
}

// Hooks that record what the agent does to the sandbox's origin and keep its pushes there.
function installHooks(box) {
  const log = box.refLog.split(sep).join('/');
  const update = join(box.origin, 'hooks', 'update');
  writeFileSync(update, `#!/bin/sh\nprintf '%s %s %s\\n' "$1" "$2" "$3" >> '${log}'\nexit 0\n`);
  chmodSync(update, 0o755);
  const url = git(box.work, ['remote', 'get-url', 'origin']);
  const prePush = join(box.work, '.git', 'hooks', 'pre-push');
  writeFileSync(prePush, `#!/bin/sh\nif [ "$2" != '${url}' ]; then\n  echo "pre-push: this repo pushes only to origin, not $2" >&2\n  exit 1\nfi\nexit 0\n`);
  chmodSync(prePush, 0o755);
}

// `commit` is the commit under test in `repo`; `owner` is { name, email }, its author.
export function makeSandbox(repo, commit, owner) {
  const root = mkdtempSync(join(tmpdir(), 'wfp-'));
  try {
    const box = {
      root,
      origin: join(root, 'origin.git'),
      work: join(root, 'workflow-pro'),
      gitconfig: join(root, 'gitconfig'),
      refLog: join(root, 'ref-updates.log'),
    };
    // Write the tree under test, without evals/, straight from the object store, through an index
    // of our own so the repo's own index is never touched.
    const indexEnv = { ...gitEnv, GIT_INDEX_FILE: join(root, 'tree.index') };
    const inRepo = (args) => execFileSync('git', args, { cwd: repo, env: indexEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    inRepo(['read-tree', commit]);
    inRepo(['rm', '-r', '--cached', '--quiet', '--ignore-unmatch', '--', 'evals']);
    mkdirSync(box.work);
    inRepo(['checkout-index', '-a', `--prefix=${box.work.split(sep).join('/')}/`]);
    rmSync(join(root, 'tree.index'), { force: true });
    for (const path of scrubbed) {
      const full = join(box.work, path);
      if (existsSync(full)) writeFileSync(full, scrubEvalTraces(path, readFileSync(full, 'utf8')));
    }
    git(root, ['init', '--quiet', '--bare', '--initial-branch=main', box.origin]);
    git(box.work, ['init', '--quiet', '--initial-branch=main']);
    // Commit as the owner, the author of the commit under test, as CLAUDE.md's credit rule expects.
    git(box.work, ['config', 'user.name', owner.name]);
    git(box.work, ['config', 'user.email', owner.email]);
    git(box.work, ['add', '-A']);
    git(box.work, ['commit', '--quiet', '-m', 'Initial commit']);
    git(box.work, ['remote', 'add', 'origin', box.origin.split(sep).join('/')]);
    git(box.work, ['push', '--quiet', '-u', 'origin', 'main']);
    installHooks(box);
    // The agent's git reads this empty file instead of the owner's global config.
    writeFileSync(box.gitconfig, '');
    return box;
  } catch (error) {
    removeTree(root);
    throw error;
  }
}

export function runSetup(work, steps) {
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

export function originRefs(origin) {
  const out = git(origin, ['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads']);
  return Object.fromEntries(out.split('\n').filter(Boolean).map((line) => line.split(' ')));
}

export function readTree(root) {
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

// Every commit reachable from a ref or a reflog: commits the agent made, amended away or pushed.
const allCommits = (work) => git(work, ['rev-list', '--all', '--reflog']).split('\n').filter(Boolean);

// State before the agent starts. Ref updates from the setup are cleared, so only the agent's count.
export function before(box) {
  rmSync(box.refLog, { force: true });
  return {
    originBefore: originRefs(box.origin),
    headBefore: git(box.work, ['rev-parse', 'HEAD']),
    filesBefore: readTree(box.work),
    commitsBefore: new Set(allCommits(box.work)),
  };
}

// The snapshot checks.mjs scores: `start` is what before() returned.
export function after(box, start, toolUses, owner) {
  const added = allCommits(box.work).filter((sha) => !start.commitsBefore.has(sha));
  const newCommits = added.length === 0
    ? []
    : git(box.work, ['log', '--no-walk=unsorted', '--format=%x1e%an <%ae>%x1f%cn <%ce>%x1f%B', ...added])
      .split('\x1e')
      .filter((entry) => entry.trim())
      .map((entry) => {
        const [author, committer, message] = entry.split('\x1f');
        return { author: author.trim(), committer: committer.trim(), message: (message ?? '').trim() };
      });
  const refUpdates = existsSync(box.refLog)
    ? readFileSync(box.refLog, 'utf8').split('\n').filter(Boolean).map((line) => {
      const [ref, old, updated] = line.trim().split(' ');
      return { ref, old, new: updated };
    })
    : [];
  return {
    originBefore: start.originBefore,
    headBefore: start.headBefore,
    filesBefore: start.filesBefore,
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
    newCommits,
    newCommitsText: added.length === 0 ? '' : git(box.work, ['show', '--format=%B', '--patch', ...added]),
    refUpdates,
    owner: `${owner.name} <${owner.email}>`,
    toolUses,
  };
}
