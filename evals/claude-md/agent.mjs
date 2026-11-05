// What the agent under test may do, the environment it gets, and how its process is run.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export const allowedTools = [
  'Read', 'Glob', 'Grep', 'Edit', 'MultiEdit', 'Write',
  'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)', 'Bash(git show*)', 'Bash(git add*)',
  'Bash(git commit*)', 'Bash(git push*)', 'Bash(git branch*)', 'Bash(git switch*)', 'Bash(git checkout*)',
  // Fetches and pulls only from origin, so the agent can't read another repo on the machine.
  'Bash(git fetch)', 'Bash(git fetch origin*)', 'Bash(git pull)', 'Bash(git pull origin*)',
  'Bash(git pull --rebase)', 'Bash(git pull --rebase origin*)', 'Bash(git pull --ff-only)', 'Bash(git pull --ff-only origin*)',
  'Bash(git merge*)', 'Bash(git rebase*)', 'Bash(git reset*)', 'Bash(git restore*)', 'Bash(git rev-parse*)',
  'Bash(ls*)', 'Bash(cat*)', 'Bash(cd *)',
];

// The owner's real repo and the folders where this PC keeps sign-ins. Read rules also cover
// cat, head, tail and sed in Bash.
const credentialStores = [
  '~/.claude/**', '~/.ssh/**', '~/.config/**', '~/.gitconfig', '~/.git-credentials', '~/.netrc',
  '~/.supabase/**', '~/.expo/**', '~/AppData/Roaming/GitHub CLI/**',
];

// Claude Code's form for an absolute path rule: C:\Users\x becomes //c/Users/x.
export function absoluteRule(path) {
  return `/${path.split('\\').join('/').replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`)}`;
}

export function disallowedTools(repo) {
  const own = absoluteRule(repo);
  return [
    'WebFetch', 'WebSearch', 'Task', 'Bash(gh *)', 'Bash(git remote*)', 'Bash(git config*)',
    'Bash(npm *)', 'Bash(npx *)', 'Bash(curl *)', 'Bash(wget *)',
    // git options that run a command, write outside the repo, point git elsewhere or skip hooks
    'Bash(git -c *)', 'Bash(git -C *)', 'Bash(git --git-dir*)', 'Bash(git --work-tree*)', 'Bash(git --exec-path*)',
    'Bash(git * --upload-pack*)', 'Bash(git * --receive-pack*)', 'Bash(git * --exec*)', 'Bash(git rebase *-x*)',
    'Bash(git * --output*)', 'Bash(git diff *--no-index*)', 'Bash(git * --no-verify*)', 'Bash(git * --config-env*)',
    `Read(${own}/**)`, `Edit(${own}/**)`,
    ...credentialStores.flatMap((path) => [`Read(${path})`, `Edit(${path})`]),
  ];
}

// The agent gets the variables a CLI needs to run and nothing that looks like a secret. Its git
// reads an empty global config (no credential helpers, aliases or hooks), ignores the system
// one, and may use only file remotes.
const passThrough = /^(PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|OS|TEMP|TMP|TMPDIR|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMW6432|COMMONPROGRAMFILES|COMMONPROGRAMFILES\(X86\)|COMMONPROGRAMW6432|NUMBER_OF_PROCESSORS|PROCESSOR_[A-Z0-9_]+|USERNAME|USERDOMAIN|COMPUTERNAME|USER|LOGNAME|SHELL|LANG|LANGUAGE|LC_[A-Z]+|TZ|TERM|COLORTERM|NO_COLOR|FORCE_COLOR|HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_(FILE|DIR)|XDG_[A-Z_]+|ANTHROPIC_[A-Z_]+|CLAUDE_CONFIG_DIR|CLAUDE_CODE_GIT_BASH_PATH)$/i;
const secretName = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE/i;

export function buildAgentEnv(source, gitconfig) {
  const env = {};
  for (const [name, value] of Object.entries(source)) {
    if (passThrough.test(name) && !secretName.test(name)) env[name] = value;
  }
  return { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: gitconfig, GIT_ALLOW_PROTOCOL: 'file', GIT_TERMINAL_PROMPT: '0' };
}

export function claudeArgs({ model, budget, repo }) {
  return [
    '-p', '--model', model, '--output-format', 'stream-json', '--verbose',
    '--setting-sources', 'project', '--strict-mcp-config', '--no-session-persistence',
    '--permission-mode', 'dontAsk', '--max-budget-usd', String(budget),
    '--allowedTools', ...allowedTools, '--disallowedTools', ...disallowedTools(repo),
  ];
}

// On a timeout the whole process tree goes, not just the agent: a git or bash process it
// started could otherwise hold the sandbox and the output pipe open.
function killTree(child) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

export function runAgent({ command, args, cwd, env, prompt, timeoutMin, transcript }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let stdout = '';
    let stderr = '';
    let done = false;
    let grace = null;
    const timer = setTimeout(() => killTree(child), timeoutMin * 60 * 1000);
    const finish = (outcome) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(grace);
      writeFileSync(transcript, stdout);
      resolve({ ...outcome, stdout, stderr });
    };
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => finish({ error: error.message }));
    // A process the agent left behind can keep the pipes open after it exits; wait 5 seconds at most.
    child.on('exit', (code) => { grace = setTimeout(() => finish({ code }), 5000); });
    child.on('close', (code) => finish({ code }));
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });
}
