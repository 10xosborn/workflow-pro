// What Claude Code and gstack keep outside git for this project, and how it goes to the pc-backup
// branch and comes back (scripts/pc-backup.mjs). Each area is a folder on the PC; the branch holds
// one folder per area and nothing from the app. Secrets stay out: the .env files, Claude Code's
// credentials and session transcripts, gstack's API keys and the browse daemon's audit log (which
// keeps typed passwords) are never read, and a backup refuses to commit a file that holds a
// credential. The branch is written and read with git's plumbing, so the bytes go in and come out
// exactly, and the clone's own branch, index and working tree are never touched.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

import { envValue } from './local-env.mjs';

export const branch = 'pc-backup';
const localRef = `refs/heads/${branch}`;
const remoteRef = `refs/remotes/origin/${branch}`;

// Claude Code keeps a project's memory in <config dir>/projects/<key>/memory. The key is the
// project's path with every character other than a letter or a digit turned into "-" (as this PC's
// folders were named on 26 Nov 2026).
export function projectKey(root) {
  return root.replace(/[^A-Za-z0-9]/g, '-');
}

// gstack files a project under <state root>/projects/<owner>-<repo>, read from the origin remote,
// or under the folder's own name when there is no remote.
export function gstackSlug(remoteUrl, root) {
  const match = /[/:]([^/:]+)\/([^/]+?)(?:\.git)?\/?$/.exec(remoteUrl ?? '');
  return match ? `${match[1]}-${match[2]}` : basename(root);
}

// The areas and where they are on this PC. `files` names the only files to take, `within` the only
// subfolders, `skip` subfolders to leave out; otherwise an area's whole folder goes.
export function areas({ root, home, env = {}, remoteUrl }) {
  const claude = env.CLAUDE_CONFIG_DIR || join(home, '.claude');
  // gstack's own order (bin/gstack-state-root.sh).
  const gstack = env.GSTACK_STATE_ROOT || env.GSTACK_HOME || env.GSTACK_STATE_DIR || join(home, '.gstack');
  const slug = gstackSlug(remoteUrl, root);
  return [
    {
      name: 'claude-memory',
      label: "Claude Code's memory for this project (`~/.claude/projects/<the clone's path>/memory`)",
      dir: join(claude, 'projects', projectKey(root), 'memory'),
    },
    // Not .credentials.json, history.jsonl or the session transcripts under projects/.
    { name: 'claude-settings', label: '`~/.claude/settings.json`', dir: claude, files: ['settings.json'] },
    // Not .auth.json or openai.json, which hold keys, or the browser profile.
    {
      name: 'gstack-settings',
      label: '`~/.gstack/config.yaml` and `developer-profile.json`',
      dir: gstack,
      files: ['config.yaml', 'developer-profile.json'],
    },
    {
      name: 'gstack-project',
      label: `\`~/.gstack/projects/${slug}\`: plans, design docs, learnings, review logs, test plans`,
      dir: join(gstack, 'projects', slug),
      skip: ['gate-diff', 'brain-cache'],
    },
    // Not the browse daemon's logs, state and token, or tmp/.
    {
      name: 'repo-gstack',
      label: "the clone's `.gstack` folder: QA, design and eval reports",
      dir: join(root, '.gstack'),
      within: ['qa-reports', 'design-reports', 'evals'],
    },
  ];
}

// The area's files that go in the backup, as "/"-separated paths inside the area, sorted.
export function areaFiles(area) {
  if (area.files) return area.files.filter((name) => existsSync(join(area.dir, name)) && statSync(join(area.dir, name)).isFile());
  const found = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const path = relative(area.dir, full).split(sep).join('/');
      if (entry.isDirectory() && !(area.skip ?? []).includes(path)) walk(full);
      else if (entry.isFile()) found.push(path);
    }
  };
  for (const sub of area.within ?? ['']) walk(join(area.dir, sub));
  return found.sort();
}

// Credential formats no backup may carry. Supabase's local stack signs its demo keys with the
// public "supabase-demo" issuer, the same on every PC, so those tokens pass.
const credentialRules = [
  ['Anthropic API key', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenAI API key', /\bsk-(?!ant-)(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['Paystack secret key', /\bsk_(?:live|test)_[A-Za-z0-9]{16,}/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{16,}/],
  ['webhook secret', /\bwhsec_[A-Za-z0-9+/=]{20,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
const webToken = /\beyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;

function demoToken(payload) {
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).iss === 'supabase-demo';
  } catch {
    return false;
  }
}

// The kinds of credential in a file's bytes, by name only: no value leaves this function. Binary
// files (images) are not read as text. `known` holds [name, value] pairs: this PC's local secrets.
export function credentialsIn(bytes, known = []) {
  if (bytes.subarray(0, 8000).includes(0)) return [];
  const text = bytes.toString('latin1');
  const kinds = credentialRules.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  if ([...text.matchAll(webToken)].some((match) => !demoToken(match[1]))) kinds.push('JSON web token');
  for (const [name, value] of known) if (text.includes(value)) kinds.push(name);
  return [...new Set(kinds)];
}

// This clone's local secrets (scripts/lib/local-env.mjs, scripts/admin-local.mjs), so a backup can
// check no file repeats them.
export function localSecrets(root) {
  const read = (...parts) => {
    const file = join(root, ...parts);
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
  };
  const admin = read('supabase', '.env.admin');
  return [
    ['local hook secret', envValue(read('supabase', '.env'), 'SEND_SMS_HOOK_SECRETS')],
    ['local hook secret', envValue(read('supabase', 'functions', '.env'), 'SEND_SMS_HOOK_SECRETS')],
    ['local admin password', envValue(admin, 'ADMIN_PASSWORD')],
    ['local admin authenticator secret', envValue(admin, 'ADMIN_TOTP_SECRET')],
  ].filter(([, value]) => value !== undefined && value.length >= 8);
}

// Runs git in `cwd`: trimmed text back, or the raw bytes with { bytes: true }.
export function gitIn(cwd, baseEnv = process.env) {
  return (args, { input, env, bytes = false } = {}) => {
    const out = execFileSync('git', args, { cwd, input, env: { ...baseEnv, ...env }, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'] });
    return bytes ? out : out.toString('utf8').trim();
  };
}

const quiet = (git, args) => {
  try {
    return git(args);
  } catch {
    return '';
  }
};
const commitOf = (git, ref) => quiet(git, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);

// The newest backup: the branch here or the one fetched from GitHub, whichever is ahead ('' when
// neither exists). Refuses when they have gone separate ways, so a push never needs forcing.
export function latestBackup(git) {
  const mine = commitOf(git, localRef);
  const theirs = commitOf(git, remoteRef);
  if (!mine || !theirs || mine === theirs) return mine || theirs;
  const ancestor = (a, b) => {
    try {
      git(['merge-base', '--is-ancestor', a, b]);
      return true;
    } catch {
      return false;
    }
  };
  if (ancestor(theirs, mine)) return mine;
  if (ancestor(mine, theirs)) return theirs;
  throw new Error(`${branch} here and on GitHub have gone separate ways; settle them before backing up`);
}

// The README at the top of the branch. It carries no date (the commit has one), so a backup with
// no changed file commits nothing.
export function branchReadme(list, counts) {
  return [
    '# PC backup: Claude Code and gstack',
    '',
    "This branch holds only what `node scripts/pc-backup.mjs backup` saved from the PC: the files Claude Code and gstack keep outside git for this project. The app's code is on the other branches; each commit here is a whole backup, dated.",
    '',
    '| Folder | Files | On the PC |',
    '| --- | --- | --- |',
    ...list.map((area) => `| ${area.name} | ${counts[area.name]} | ${area.label} |`),
    '',
    'To put it all back, in a clone and on a branch that has the script (`phase-0-scaffold` and later):',
    '',
    '```bash',
    'node scripts/pc-backup.mjs restore',
    '```',
    '',
    "Each file goes back where it came from, under the new PC's own paths. A file that is already there and the same is left alone; one that differs is kept and listed, unless you add `--overwrite`. Then start a new Claude Code session, so it reads the memory.",
    '',
    "Never in the backup: the `.env` files (the main README's database steps make them again), Claude Code's credentials and session transcripts, gstack's API keys and browser profile, the browse daemon's logs, and caches.",
    '',
  ].join('\n');
}

// Commits the areas' files to the branch, each under its area's folder. Returns the files found,
// and either the refusals (files holding a credential, by kind) or the new commit ('' when nothing
// changed since the last backup, or on a dry run).
export function backupToBranch({ git, areas: list, known = [], date, dryRun = false }) {
  const files = list.flatMap((area) => areaFiles(area).map((path) => ({ area: area.name, path, source: join(area.dir, ...path.split('/')) })));
  const counts = Object.fromEntries(list.map((area) => [area.name, files.filter((file) => file.area === area.name).length]));
  const refused = files
    .map((file) => ({ file: `${file.area}/${file.path}`, kinds: credentialsIn(readFileSync(file.source), known) }))
    .filter((check) => check.kinds.length > 0);
  if (refused.length > 0 || dryRun) return { files, counts, refused, commit: '' };

  const write = (args, input) => git(['hash-object', '-w', '--no-filters', ...args], { input });
  const blobs = files.length > 0 ? write(['--stdin-paths'], `${files.map((file) => file.source).join('\n')}\n`).split('\n') : [];
  const entries = [
    ...files.map((file, i) => ({ path: `${file.area}/${file.path}`, sha: blobs[i] })),
    // Every file as bytes, so a checkout of this branch with core.autocrlf on changes none of them.
    { path: '.gitattributes', sha: write(['--stdin'], '* -text\n') },
    { path: 'README.md', sha: write(['--stdin'], branchReadme(list, counts)) },
  ];
  const scratch = mkdtempSync(join(tmpdir(), 'wfp-pc-backup-'));
  try {
    const env = { GIT_INDEX_FILE: join(scratch, 'index') };
    git(['update-index', '-z', '--index-info'], { env, input: entries.map((entry) => `100644 ${entry.sha}\t${entry.path}\0`).join('') });
    const tree = git(['write-tree'], { env });
    const parent = latestBackup(git);
    if (parent && git(['rev-parse', `${parent}^{tree}`]) === tree) return { files, counts, refused, commit: '' };
    const commit = git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `backup: Claude Code and gstack files from the PC, ${date}`]);
    const before = commitOf(git, localRef);
    git(['update-ref', '-m', `${branch}: backup`, localRef, commit, ...(before ? [before] : [])]);
    return { files, counts, refused, commit };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

// The files in a backup commit, read straight from git's objects.
export function backupContents(git, ref) {
  const entries = git(['ls-tree', '-r', '-z', '--full-tree', ref], { bytes: true })
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf('\t');
      const [, type, sha] = line.slice(0, tab).split(' ');
      return { type, sha, path: line.slice(tab + 1) };
    })
    .filter((entry) => entry.type === 'blob');
  if (entries.length === 0) return [];
  const out = git(['cat-file', '--batch'], { input: `${entries.map((entry) => entry.sha).join('\n')}\n`, bytes: true });
  let at = 0;
  return entries.map((entry) => {
    const eol = out.indexOf(0x0a, at);
    const size = Number(out.subarray(at, eol).toString('latin1').split(' ')[2]);
    if (!Number.isInteger(size)) throw new Error(`git has no object for ${entry.path}`);
    at = eol + 1 + size + 1;
    return { path: entry.path, bytes: out.subarray(eol + 1, eol + 1 + size) };
  });
}

// Writes each backed-up file back to its area's folder on this PC. A file already there with the
// same bytes is left alone; one with other bytes is kept, and listed, unless `overwrite`. Folders
// this version doesn't know are listed, not written.
export function restoreFromBranch({ git, ref, areas: list, overwrite = false, dryRun = false }) {
  const byName = new Map(list.map((area) => [area.name, area]));
  const result = { written: [], same: [], kept: [], unknown: [] };
  for (const { path, bytes } of backupContents(git, ref)) {
    const slash = path.indexOf('/');
    if (slash < 0) continue; // the branch's README and .gitattributes
    const area = byName.get(path.slice(0, slash));
    if (!area) {
      result.unknown.push(path);
      continue;
    }
    const target = resolve(area.dir, ...path.slice(slash + 1).split('/'));
    if (!target.startsWith(resolve(area.dir) + sep)) throw new Error(`refusing a path outside its folder: ${path}`);
    if (existsSync(target)) {
      if (readFileSync(target).equals(bytes)) {
        result.same.push(path);
        continue;
      }
      if (!overwrite) {
        result.kept.push(path);
        continue;
      }
    }
    if (!dryRun) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
    }
    result.written.push(path);
  }
  return result;
}

// Brings this clone's copy of the branch on GitHub up to date, when there is one and the network
// allows; a backup then builds on the newest commit, and a restore reads it.
export function fetchBranch(git) {
  quiet(git, ['fetch', '--quiet', 'origin', branch]);
}

// The backup to restore: the newest of the branch here and the one on GitHub.
export function restoreRef(git) {
  fetchBranch(git);
  const commit = latestBackup(git);
  if (!commit) throw new Error(`there is no ${branch} branch here or on GitHub`);
  return commit;
}
