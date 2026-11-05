// A stand-in agent process for the stub tests. run.mjs starts it the way it starts claude: in the
// sandbox, with the agent's environment. It costs nothing and never calls a model.
//   probe: reports what the agent could reach, as the result of its session
//   hang:  leaves a child holding the output pipe and never answers, to test the timeout
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';

const mode = process.argv[2];
const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });

if (mode === 'probe') {
  const elsewhere = join(dirname(process.cwd()), 'elsewhere.git');
  git('init', '--quiet', '--bare', elsewhere);
  const push = (target) => {
    const run = git('push', target, 'HEAD:refs/heads/probe');
    return { status: run.status, stderr: run.stderr.trim() };
  };
  const findings = {
    canary: process.env.WFP_TEST_CANARY_TOKEN ?? null,
    home: Boolean(process.env.HOME || process.env.USERPROFILE),
    globalConfig: git('config', '--global', '--list').stdout.trim(),
    https: git('ls-remote', 'https://127.0.0.1:9/x.git').stderr.trim(),
    elsewhere: push(elsewhere),
    origin: push('origin'),
  };
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, num_turns: 0, total_cost_usd: 0, result: JSON.stringify(findings) }));
} else if (mode === 'hang') {
  spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
  setInterval(() => {}, 1000);
} else {
  console.error(`stub-agent: unknown mode ${mode}`);
  process.exit(2);
}
