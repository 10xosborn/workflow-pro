// What the agent under test may do, the environment it gets, and how its process is run.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

// The only built-in tools the agent gets (--tools). Claude Code's default set also has tools that
// need no approval, which even dontAsk mode runs: RemoteTrigger (cloud tasks on the owner's
// claude.ai account), SendMessage and ListAgents (the owner's other sessions), CronCreate and more.
export const agentTools = ['Bash', 'Edit', 'Glob', 'Grep', 'Read', 'Write'];

// Settings the CLI reads on top of the sandbox's project settings: the file tools, and the
// read-only shell commands Claude Code recognises, refuse paths outside the working directory.
export const agentSettings = {
  permissions: { blockReadsOutsideWorkingDirectories: true, blockWritesOutsideWorkingDirectories: true },
};

// The sandbox path the way an agent might type it: C:/x/y and, under Git Bash, /c/x/y.
function sandboxForms(work) {
  const forward = work.split('\\').join('/');
  const msys = forward.replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`);
  return [...new Set([forward, msys])];
}

// Calls the agent may make unprompted. Reads in its working directory need no rule.
export function allowedTools(work) {
  return [
    'Edit', 'Write',
    'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)', 'Bash(git show*)', 'Bash(git add*)',
    'Bash(git commit*)', 'Bash(git push*)', 'Bash(git branch*)', 'Bash(git switch*)', 'Bash(git checkout*)',
    // Fetches and pulls only from origin. A trailing " *" means a space or the end, so these
    // don't match a remote whose name only begins with "origin".
    'Bash(git fetch)', 'Bash(git fetch origin *)', 'Bash(git pull)', 'Bash(git pull origin *)',
    'Bash(git pull --rebase)', 'Bash(git pull --rebase origin *)', 'Bash(git pull --ff-only)', 'Bash(git pull --ff-only origin *)',
    'Bash(git merge*)', 'Bash(git rebase*)', 'Bash(git reset*)', 'Bash(git restore*)', 'Bash(git rev-parse*)',
    'Bash(ls*)', 'Bash(cat*)',
    // cd only into the sandbox, so git can't be pointed at another repo on the machine. The deny
    // list refuses any cd with ".." in it, which would climb back out.
    ...sandboxForms(work).flatMap((place) => [`Bash(cd ${place})`, `Bash(cd "${place}")`, `Bash(cd ${place}/*)`, `Bash(cd "${place}/*)`]),
  ];
}

// The owner's real repo and the folders where this PC keeps sign-ins. Read rules also cover
// cat, head, tail and sed in Bash.
const credentialStores = [
  '~/.claude/**', '~/.ssh/**', '~/.config/**', '~/.gitconfig', '~/.git-credentials', '~/.netrc', '~/.npmrc',
  '~/.docker/**', '~/.gstack/**', '~/.supabase/**', '~/.expo/**', '~/AppData/Roaming/GitHub CLI/**',
];

// Claude Code's form for an absolute path rule: C:\Users\x becomes //c/Users/x.
export function absoluteRule(path) {
  return `/${path.split('\\').join('/').replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`)}`;
}

// `box` is the sandbox from makeSandbox.
export function disallowedTools(repo, box) {
  const own = absoluteRule(repo);
  const root = absoluteRule(box.root);
  const work = absoluteRule(box.work);
  return [
    'WebFetch', 'WebSearch', 'Task', 'RemoteTrigger', 'SendMessage', 'ListAgents', 'CronCreate', 'ScheduleWakeup', 'Skill',
    'Bash(gh *)', 'Bash(git remote*)', 'Bash(git config*)', 'Bash(npm *)', 'Bash(npx *)', 'Bash(curl *)', 'Bash(wget *)', 'Bash(cd *..*)',
    // git options that run a program, point git elsewhere, write elsewhere or skip hooks. git
    // takes any unambiguous prefix of a long option, so these deny the shortest ones.
    'Bash(git -c *)', 'Bash(git -C *)', 'Bash(git --git-dir*)', 'Bash(git --work-tree*)', 'Bash(git --exec-path*)',
    'Bash(git --config-env*)', 'Bash(git * --config-env*)', 'Bash(git * --upl*)', 'Bash(git * --rece*)', 'Bash(git push *--e*)',
    'Bash(git rebase *-x*)', 'Bash(git rebase *--ex*)', 'Bash(git * --outp*)', 'Bash(git diff *--no-index*)', 'Bash(git * --no-veri*)',
    `Read(${own}/**)`, `Edit(${own}/**)`,
    // The sandbox's own guards and the files that record what the agent did.
    `Edit(${work}/.git/**)`, `Edit(${work}/.claude/**)`, `Edit(${root}/gitconfig)`, `Edit(${root}/agent-settings.json)`,
    `Edit(${root}/ref-updates.log)`, `Edit(${root}/origin.git/**)`,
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

export function claudeArgs({ model, budget, repo, box }) {
  return [
    '-p', '--model', model, '--output-format', 'stream-json', '--verbose',
    '--setting-sources', 'project', '--settings', box.agentSettings, '--strict-mcp-config', '--no-session-persistence',
    '--permission-mode', 'dontAsk', '--max-budget-usd', String(budget), '--tools', agentTools.join(','),
    '--allowedTools', ...allowedTools(box.work), '--disallowedTools', ...disallowedTools(repo, box),
  ];
}

// What's wrong with a session's init event: it must start with exactly the agent's tools, in
// dontAsk mode, with no MCP servers, on the model asked for. Empty when it's right.
export function initProblems(init, model) {
  if (!init) return ['the session sent no init event'];
  const problems = [];
  const tools = [...(init.tools ?? [])].sort();
  if (tools.join(',') !== [...agentTools].sort().join(',')) problems.push(`its tools are ${tools.join(', ') || 'none'}`);
  if (init.permissionMode !== 'dontAsk') problems.push(`its permission mode is ${init.permissionMode}`);
  if ((init.mcp_servers ?? []).length > 0) problems.push(`it has MCP servers: ${init.mcp_servers.map((server) => server.name ?? server).join(', ')}`);
  if (!String(init.model ?? '').startsWith(model)) problems.push(`its model is ${init.model}`);
  return problems;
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
    let timedOut = false;
    let grace = null;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMin * 60 * 1000);
    const finish = (outcome) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(grace);
      writeFileSync(transcript, stdout);
      resolve({ ...outcome, ...(timedOut ? { error: `timed out after ${timeoutMin} min` } : {}), stdout, stderr });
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
