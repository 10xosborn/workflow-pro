// The local database commands (PLAN.md, section 2, developer commands; README, Tier 1). Docker
// Desktop must be running. Every command works on this PC's local database only: each one that
// could reach a hosted project passes --local.
//   npm run db:start   start local Postgres with supabase/migrations applied
//   npm run db:reset   rebuild the local database from supabase/migrations and supabase/seed.sql
//   npm run db:test    swap in the test clock (supabase/test-setup/app_now.sql), run the pgTAP tests
//                      in supabase/tests, then put the plain clock back
import { runSupabase } from './lib/supabase-cli.mjs';

const dbRunning = 'npm run db:start (with Docker Desktop running)';
const commands = {
  start: { steps: [['db', 'start']], fix: 'start Docker Desktop, then run npm run db:start again' },
  reset: { steps: [['db', 'reset', '--local']], fix: `${dbRunning}, then npm run db:reset` },
  test: {
    steps: [
      ['db', 'query', '--local', '--file', 'supabase/test-setup/app_now.sql'],
      ['test', 'db', '--local'],
    ],
    // Runs even when a test fails, so the local database matches the migrations again and
    // `supabase db diff` can't carry the test clock into a new migration.
    always: ['db', 'query', '--local', '--file', 'supabase/test-setup/app_now_plain.sql'],
    fix: `${dbRunning}, then npm run db:test`,
  },
};

const name = process.argv[2];
if (!name || !Object.hasOwn(commands, name)) {
  console.error(`error[db_unknown_command]: no database command "${name ?? ''}"`);
  console.error(`fix: npm run db:${Object.keys(commands).join(', db:')}`);
  process.exit(1);
}
const command = commands[name];

let failed = null;
for (const args of command.steps) {
  if (runSupabase(args).status !== 0) {
    failed = args;
    break;
  }
}
if (command.always && runSupabase(command.always).status !== 0 && !failed) failed = command.always;

if (failed) {
  console.error(`error[db_${name}_failed]: supabase ${failed.join(' ')} failed (the CLI printed why, above)`);
  console.error(`fix: ${command.fix}`);
  process.exit(1);
}
