// The local database commands (PLAN.md, section 2, developer commands; README, Tier 1). Docker
// Desktop must be running. Every command works on this PC's local database only: each one that
// could reach a hosted project passes --local.
//   npm run db:start   start local Postgres with supabase/migrations applied
//   npm run db:reset   rebuild the local database from supabase/migrations and supabase/seed.sql
//   npm run db:test    install the test clock (supabase/test-setup/app_now.sql), then run the
//                      pgTAP tests in supabase/tests
import { runSupabase } from './lib/supabase-cli.mjs';

const commands = {
  start: { steps: [['db', 'start']], fix: 'start Docker Desktop, then run npm run db:start again' },
  reset: { steps: [['db', 'reset', '--local']], fix: 'npm run db:start (with Docker Desktop running), then npm run db:reset' },
  test: {
    steps: [
      ['db', 'query', '--local', '--file', 'supabase/test-setup/app_now.sql'],
      ['test', 'db', '--local'],
    ],
    fix: 'npm run db:start (with Docker Desktop running), then npm run db:test',
  },
};

const name = process.argv[2];
const command = commands[name];
if (!command) {
  console.error(`error[db_unknown_command]: no database command "${name ?? ''}"`);
  console.error(`fix: npm run db:${Object.keys(commands).join(', db:')}`);
  process.exit(1);
}

for (const args of command.steps) {
  const result = runSupabase(args);
  if (result.status !== 0) {
    console.error(`error[db_${name}_failed]: supabase ${args.join(' ')} failed (the CLI printed why, above)`);
    console.error(`fix: ${command.fix}`);
    process.exit(1);
  }
}
