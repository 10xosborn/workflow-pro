// Guards on the files in supabase/ that the pgTAP tests can't see (PLAN.md, section 6, Testing
// time): the test clock never goes into a migration, and the plain clock that `npm run db:test`
// puts back after the tests is the migrations' own.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const supabase = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase');
const read = (...parts) => readFileSync(join(supabase, ...parts), 'utf8').replace(/\r\n/g, '\n');
const migrations = readdirSync(join(supabase, 'migrations'))
  .filter((name) => name.endsWith('.sql'))
  .sort();
const appNow = (sql) => /create or replace function private\.app_now\(\)[\s\S]*?\$\$;/.exec(sql)?.[0];

describe('the database clock', () => {
  it('can tell the test clock from the plain one', () => {
    assert.ok(read('test-setup', 'app_now.sql').includes("current_setting('app.now'"));
    assert.ok(!read('test-setup', 'app_now_plain.sql').includes("current_setting('app.now'"));
  });

  it('is never the test version in a migration', () => {
    assert.ok(migrations.length > 0, 'found no migrations');
    for (const name of migrations) {
      assert.ok(!read('migrations', name).includes("current_setting('app.now'"), `${name} reads the test clock's app.now setting`);
    }
  });

  it('is put back after the tests exactly as the latest migration defines it', () => {
    const fromMigrations = migrations.map((name) => appNow(read('migrations', name))).filter(Boolean).at(-1);
    assert.ok(fromMigrations, 'no migration defines private.app_now()');
    assert.equal(appNow(read('test-setup', 'app_now_plain.sql')), fromMigrations);
  });
});

// Every refusal code a migration sends has a line in the app (packages/shared refusals.ts, which
// the app's typecheck ties to its strings), and the list holds no code nothing sends.
describe('the refusal codes', () => {
  const sent = new Set(migrations.flatMap((name) => [...read('migrations', name).matchAll(/wfp_refuse\('([a-z_]+)'/g)].map((match) => match[1])));
  const listed = new Set(
    [...readFileSync(join(supabase, '..', 'packages', 'shared', 'src', 'refusals.ts'), 'utf8').matchAll(/^\s+'([a-z_]+)',$/gm)].map((match) => match[1]),
  );

  it('can find the codes on both sides', () => {
    assert.ok(sent.size > 0, 'found no wfp_refuse calls in the migrations');
    assert.ok(listed.size > 0, 'found no codes in refusals.ts');
  });

  it('are the same on both sides', () => {
    assert.deepEqual([...sent].sort(), [...listed].sort());
  });
});
