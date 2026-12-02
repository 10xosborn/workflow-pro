// Checks .claude/settings.json against the project's rules: commits credit only the owner,
// no-prompt pushes go to this repo's origin only, and D-DENY's deny rules stay in place.
// Also checks that CI runs every tracked test file and gives the credit check what it needs, and
// that the preview builds follow main and nothing else (the owner's answers of 2 Dec 2026).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const settings = JSON.parse(readFileSync(join(root, '.claude/settings.json'), 'utf8'));
const allow = settings.permissions?.allow ?? [];
const deny = settings.permissions?.deny ?? [];

const pushRules = ['Bash(git push)', 'Bash(git push origin *)', 'Bash(git push -u origin *)'];

const denyRules = [
  'Bash(npm run promote:prod*)',
  'Bash(eas update)',
  'Bash(eas update *)',
  'Bash(eas update:republish*)',
  'Bash(eas update:roll*)',
  'Bash(npx eas-cli* update)',
  'Bash(npx eas-cli* update *)',
  'Bash(npx eas-cli* update:republish*)',
  'Bash(npx eas-cli* update:roll*)',
  'Bash(gh workflow run *)',
  'Bash(gh api *dispatches*)',
  'Bash(supabase db reset *--linked*)',
  'Bash(supabase db reset *--db-url*)',
  'Bash(npx supabase db reset *--linked*)',
  'Bash(npx supabase db reset *--db-url*)',
  // Added 5 Nov 2026 (/ship step 9, D4): pushes that skip the git hooks, and the same actions
  // however they're launched. A command that only mentions one, like a commit message saying
  // "eas update", is denied too; reword it.
  'Bash(git push *--no-verify*)',
  'Bash(*promote:prod*)',
  'Bash(*promote-prod*)',
  'Bash(*eas update*)',
  'Bash(*eas-cli* update*)',
  'Bash(*eas channel:edit*)',
  'Bash(*eas channel:rollout*)',
  'Bash(*eas-cli* channel:edit*)',
  'Bash(*eas-cli* channel:rollout*)',
  'Bash(*supabase* db reset*--linked*)',
  'Bash(*supabase* db reset*--db-url*)',
  // Added 17 Nov 2026 (the database review): `supabase db query` runs SQL on a hosted project with
  // --linked, --db-url or --project-ref. The repo's scripts query the local database only.
  'Bash(*supabase* db query*--linked*)',
  'Bash(*supabase* db query*--db-url*)',
  'Bash(*supabase* db query*--project-ref*)',
  'Bash(gh run rerun*)',
  // Added 2 Dec 2026 (the owner's answers): the preview builds follow main through an Expo
  // workflow, and a run started from this PC would publish unmerged work to the testers.
  'Bash(*eas workflow:run*)',
  'Bash(*eas-cli* workflow:run*)',
];

// Claude Code's documented matching for a Bash rule: `*` matches any run of characters, spaces
// included; a trailing " *" (or ":*") means "followed by a space, or nothing".
function ruleMatches(rule, command) {
  const body = /^Bash\((.*)\)$/.exec(rule)?.[1];
  if (body === undefined) return rule === 'Bash';
  let pattern = body.replace(/:\*$/, ' *');
  let tail = '';
  if (pattern.endsWith(' *')) {
    pattern = pattern.slice(0, -2);
    tail = '(?: .*)?';
  }
  return new RegExp(`^${pattern.split('*').map(RegExp.escape).join('.*')}${tail}$`, 's').test(command);
}

// A Bash rule is broad when the words before its first wildcard are only code runners plus flags,
// durations or a code-running subcommand, so the wildcard supplies the code, the script or the
// command. Runners are shells, interpreters, package runners, command wrappers and git (whose -c
// option and aliases run commands), named bare or by path. A wildcard glued to part of a runner's
// name (Bash(nod*)) is broad too. With no wildcard, only a bare runner is. Claude Code strips
// timeout, time, nice, nohup, stdbuf and bare xargs before matching; they're listed anyway.
const runners = [
  'bash', 'sh', 'zsh', 'dash', 'fish', 'pwsh', 'powershell', 'cmd', 'node', 'deno', 'bun', 'bunx',
  'npx', 'npm', 'pnpm', 'yarn', 'tsx', 'ts-node', 'python', 'python3', 'py', 'perl', 'ruby', 'php',
  'env', 'xargs', 'sudo', 'timeout', 'time', 'nice', 'nohup', 'stdbuf', 'exec', 'eval', 'source',
  '.', 'command', 'wsl', 'uv', 'uvx', 'git',
];
const isRunner = (word) => {
  const name = word.split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();
  return runners.includes(name) || /^python[0-9.]+$/.test(name);
};
const opener = /^(-.*|\/{1,2}[a-z?]{1,2}|\d+(\.\d+)?[smhd]?|exec|x|dlx|eval|run)$/i;

function isBroad(rule) {
  if (rule === 'Bash') return true;
  const body = /^Bash\((.*)\)$/.exec(rule)?.[1];
  if (body === undefined) return false;
  const wildcard = body.search(/:?\*/);
  const head = wildcard === -1 ? body : body.slice(0, wildcard);
  const words = head.replace(/["']/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const glued = wildcard !== -1 && !/\s$/.test(head) && words.length === 1;
  if (glued && runners.some((name) => name.startsWith(words[0].toLowerCase()))) return true;
  if (!isRunner(words[0])) return false;
  return wildcard === -1 ? words.length === 1 : words.slice(1).every((word) => isRunner(word) || opener.test(word));
}

const broadDecoys = [
  'Bash', 'Bash(*)', 'Bash(node *)', 'Bash(node:*)', 'Bash(npx:*)', 'Bash(sh*)',
  'Bash(node -e *)', 'Bash(node --eval *)', 'Bash(bash -c *)', 'Bash(sh -c *)', 'Bash(python -c *)',
  'Bash(pwsh -Command *)', 'Bash(powershell.exe -Command *)', 'Bash(cmd /c *)', 'Bash(npm exec *)',
  'Bash(npm run *)', 'Bash(deno eval *)', 'Bash(npx tsx *)', 'Bash(env node *)',
  'Bash(n*)', 'Bash(s*)', 'Bash(/usr/bin/env *)', 'Bash(./node_modules/.bin/tsx *)', 'Bash(cmd //c *)',
  'Bash(timeout 60 *)', 'Bash(nohup *)', 'Bash(source *)', 'Bash(. *)', 'Bash(eval *)',
  'Bash(git *)', 'Bash(git:*)', 'Bash(git -C *)', 'Bash(* --version)',
];
const narrowDecoys = ['Bash(node --version)', 'Bash(npm run lint *)', 'Bash(git status*)', 'Bash(ls*)', 'Bash(gh pr merge *)'];

// A rule can run git push unprompted when it starts with git push, sets git options before the
// subcommand (git -c, git -C), or its wildcard covers the subcommand (Bash(git *), Bash(gi*)).
function allowsPush(rule) {
  if (rule === 'Bash') return true;
  const body = /^Bash\((.*)\)$/.exec(rule)?.[1];
  if (body === undefined) return false;
  const wildcard = body.search(/:?\*/);
  const head = (wildcard === -1 ? body : body.slice(0, wildcard)).replace(/\s+/g, ' ');
  if (head.startsWith('git push') || /^git -[cC]\b/.test(head)) return true;
  return wildcard !== -1 && 'git push '.startsWith(head);
}

describe('.claude/settings.json', () => {
  it('credits only the owner in commits and PRs', () => {
    assert.deepEqual(settings.attribution, { commit: '', pr: '', sessionUrl: false });
  });

  it('allows no-prompt pushes to origin only', () => {
    const allowedPushes = allow.filter((rule) => rule.startsWith('Bash(git push'));
    assert.deepEqual([...allowedPushes].sort(), [...pushRules].sort());
  });

  // Value: protects=only the three origin push rules can run git push unprompted; fails_when=a
  // git-wide rule such as Bash(git *), Bash(git:*) or Bash(git -C *) is allowed and auto-runs any
  // push; why_new=the origin-only test reads only rules that spell out git push; seam=none;
  // no_claim=Claude Code's own matcher (a string check of settings.json only)
  it('lets only the three origin push rules run git push unprompted', () => {
    const pushing = ['Bash', 'Bash(*)', 'Bash(git *)', 'Bash(git:*)', 'Bash(git*)', 'Bash(gi*)', 'Bash(git -C *)', 'Bash(git push --force *)'];
    for (const decoy of pushing) assert.ok(allowsPush(decoy), `the check misses ${decoy}`);
    for (const decoy of ['Bash(git status*)', 'Bash(gh pr merge *)', 'Bash(cd *)']) assert.ok(!allowsPush(decoy), `the check flags ${decoy}`);
    assert.deepEqual(allow.filter(allowsPush).sort(), [...pushRules].sort());
  });

  // Value: protects=no allow rule lets a runner (a shell, interpreter, package runner, wrapper or
  // git) take code, a script or a command from its wildcard; fails_when=a rule like Bash(node -e *),
  // Bash(n*), Bash(/usr/bin/env *) or Bash(git -C *) is allowed; why_new=the earlier checks missed
  // partial names, paths, wrappers and git; seam=none; no_claim=every spelling Claude Code accepts,
  // or a pinned script the agent can edit (a string check of settings.json only)
  it('allows no arbitrary commands', () => {
    for (const decoy of broadDecoys) assert.ok(isBroad(decoy), `the check misses ${decoy}`);
    for (const decoy of narrowDecoys) assert.ok(!isBroad(decoy), `the check flags ${decoy}`);
    for (const rule of allow) {
      assert.ok(!isBroad(rule), `${rule} would let any command run without a prompt`);
    }
  });

  it("keeps D-DENY's deny rules", () => {
    for (const rule of denyRules) {
      assert.ok(deny.includes(rule), `missing deny rule ${rule}`);
    }
  });

  // Value: protects=D-DENY's actions are denied however they're launched, and so is a push that
  // skips the git hooks; fails_when=a rule matches one spelling only, such as npx eas-cli update but
  // not npx --yes eas-cli update; why_new=the test above checks that rules exist, not what they
  // match; seam=none; no_claim=Claude Code's matcher beyond its documented glob rules
  it("denies D-DENY's actions in each spelling, and pushes that skip the hooks", () => {
    for (const command of [
      'npm run promote:prod', 'npm run-script promote:prod', 'node scripts/promote-prod.mjs',
      'eas update --channel pilot', 'npx --yes eas-cli update --channel pilot', 'npm exec -- eas-cli update', 'bunx eas-cli update',
      'node_modules/.bin/eas update', 'eas update:edit', 'eas channel:edit pilot --branch main', 'npx eas-cli channel:rollout pilot',
      'supabase db reset --linked', 'npx supabase@2.122.1 db reset --linked', 'supabase --debug db reset --linked',
      'supabase db query --linked "select 1"', 'npx supabase db query --linked --file supabase/test-setup/app_now.sql',
      'npx supabase@2.122.1 db query --db-url postgresql://example "select 1"', 'supabase db query --project-ref abcdefgh "select 1"',
      'gh workflow run promote.yml', 'gh run rerun 123', 'git push --no-verify origin feature', 'git push origin feature --no-verify',
      'eas workflow:run .eas/workflows/preview.yml', 'npx eas-cli@latest workflow:run .eas/workflows/preview.yml --non-interactive',
      'npx --yes eas-cli workflow:run .eas/workflows/preview.yml', 'npm exec -- eas-cli workflow:run .eas/workflows/preview.yml',
      'bunx eas-cli workflow:run .eas/workflows/preview.yml', 'node_modules/.bin/eas workflow:run .eas/workflows/preview.yml',
    ]) {
      assert.ok(deny.some((rule) => ruleMatches(rule, command)), `nothing denies ${command}`);
    }
    for (const command of [
      'git push -u origin phase-0-planning', 'git push origin feature', 'git push', 'eas build --profile development',
      'supabase db reset', 'supabase start', 'gh pr create --fill',
      'npx supabase db query --local --file supabase/test-setup/app_now.sql',
      'npx eas-cli@latest build --platform android --profile preview', 'eas workflow:create --template build',
    ]) {
      assert.ok(!deny.some((rule) => ruleMatches(rule, command)), `a deny rule blocks ${command}`);
    }
  });

  it('allows nothing it also denies', () => {
    for (const rule of allow) {
      assert.ok(!deny.includes(rule), `${rule} is both allowed and denied`);
    }
  });

  it('has no autoMode block, which Claude Code ignores in project settings', () => {
    assert.equal(settings.autoMode, undefined);
  });
});

describe('.github/workflows', () => {
  const workflows = join(root, '.github/workflows');
  const read = (name) => readFileSync(join(workflows, name), 'utf8');

  // Value: protects=every tracked *.test.mjs is named in a node --test run: step, or in the root npm
  // script a step runs, so CI runs it on every PR; fails_when=a new test file lands without a step,
  // or a file survives only in a comment, a step name or a script no step runs; why_new=nothing read
  // the workflows, and the lanes stay green while a file never runs; seam=none; no_claim=GitHub
  // running the workflows, a folded run: block or a glob step (a text check only)
  it('run every tracked *.test.mjs file', () => {
    const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts ?? {};
    const named = new Set(
      readdirSync(workflows)
        .filter((name) => /\.ya?ml$/.test(name))
        .flatMap((name) => read(name).split('\n'))
        .filter((line) => /^\s*(-\s+)?run:\s/.test(line))
        .map((line) => line.replace(/\s#.*$/, ''))
        .map((line) => {
          const script = /\bnpm run ([\w:-]+)/.exec(line)?.[1];
          return script !== undefined && typeof scripts[script] === 'string' ? scripts[script] : line;
        })
        .filter((line) => line.includes('node --test'))
        .flatMap((line) => line.replace(/["']/g, ' ').split(/\s+/))
        .map((token) => token.replace(/^\.\//, '')),
    );
    const tests = execFileSync('git', ['ls-files', '*.test.mjs'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
    assert.ok(tests.length > 0, 'git listed no test files');
    for (const file of tests) {
      assert.ok(named.has(file), `${file} isn't on a node --test line in a workflow, so CI never runs it`);
    }
  });

  // Value: protects=the credit check sees the PR's current text and every commit: ci.yml reruns
  // on an edit, fetches full history and passes the body and the base; fails_when=a credit line
  // added by editing the PR is never checked, or the test skips for want of BASE_SHA; why_new=the
  // test passes or skips either way; seam=none; no_claim=GitHub's events
  it('give the credit check the edited PR text, its base and the full history', () => {
    const ci = read('ci.yml');
    assert.match(ci, /^ {2}pull_request:\n(?: +#.*\n)* +types: \[[^\]\n]*\bedited\b[^\]\n]*\]/m, 'pull requests that are edited do not rerun the checks');
    const credit = ci.slice(ci.indexOf('\n  credit:'));
    assert.ok(credit.includes('scripts/credit.test.mjs'), 'the credit job was not found');
    assert.match(credit, /fetch-depth: 0\n/);
    assert.match(credit, /PR_BODY: \$\{\{ github\.event\.pull_request\.body \}\}\n/);
    assert.match(credit, /BASE_SHA: \$\{\{ github\.event\.pull_request\.base\.sha \}\}\n/);
  });
});

// The owner's answers of 2 Dec 2026: the preview builds follow main. Each merge publishes the app's
// code to the preview channel, or makes a new preview build when native parts changed; pilot and
// production stay manual (promote-prod).
describe('the preview builds follow main', () => {
  const mobile = join(root, 'apps/mobile');
  const app = JSON.parse(readFileSync(join(mobile, 'app.json'), 'utf8')).expo;
  const eas = JSON.parse(readFileSync(join(mobile, 'eas.json'), 'utf8'));
  const workflow = readFileSync(join(mobile, '.eas/workflows/preview.yml'), 'utf8');

  // Value: protects=installed builds ask the linked project for updates, and an update reaches only
  // builds with the same native parts; fails_when=the URL names another project, or the runtime
  // policy changes, so updates stop arriving or reach builds they would break; why_new=nothing read
  // these settings; seam=none; no_claim=Expo matching the fingerprint at runtime
  it('asks the linked project for updates, matched by fingerprint', () => {
    assert.equal(app.updates?.url, `https://u.expo.dev/${app.extra.eas.projectId}`);
    assert.deepEqual(app.runtimeVersion, { policy: 'fingerprint' });
  });

  // Value: protects=preview and production builds listen on their own channels; fails_when=a channel
  // goes or is shared, so an update meant for testers reaches production builds; why_new=as above;
  // seam=none; no_claim=the channel-to-branch mapping on expo.dev
  it('gives the preview and production builds their own channels', () => {
    assert.equal(eas.build.preview.channel, 'preview');
    assert.equal(eas.build.production.channel, 'production');
  });

  // Value: protects=the workflow starts on a push to main only, and publishes to or builds for
  // preview only; fails_when=it widens its trigger or names production; why_new=the pre-push hook
  // checks the trigger before a push, and this checks it on every PR too; seam=none; no_claim=the
  // jobs Expo runs (a text check)
  it('starts on a push to main only, and touches nothing but preview', () => {
    const on = workflow.slice(workflow.search(/^on:$/m), workflow.search(/^jobs:$/m));
    assert.match(on, /^on:\n {2}push:\n {4}branches: \['main'\]\n {4}paths:\n(?: {6}- \S+\n)+\n?$/);
    const code = workflow.replace(/^\s*#.*\n/gm, '');
    assert.doesNotMatch(code, /production|pilot/);
    for (const [, key, value] of code.matchAll(/^\s+(channel|environment|profile): (\S+)$/gm)) {
      assert.equal(value, 'preview', `${key}: ${value}`);
    }
    assert.deepEqual([...workflow.matchAll(/^ {4}type: (\S+)$/gm)].map((match) => match[1]).sort(), ['build', 'fingerprint', 'get-build', 'update']);
  });

  // Value: protects=a merge that lands while a build with the same native parts is still being made
  // waits for that build and updates it, rather than starting a second one; fails_when=the get-build
  // job stops waiting; why_new=the owner's answer of 2 Dec 2026; seam=none; no_claim=how Expo waits
  // (a text check)
  it('waits for a matching build in progress instead of starting a second one', () => {
    const getBuild = workflow.slice(workflow.indexOf('  get_android_build:'), workflow.indexOf('  build_android:'));
    assert.match(getBuild, /^ {6}wait_for_in_progress: true$/m);
  });
});
