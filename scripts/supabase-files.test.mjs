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

// Every Auth email the app asks a code from carries it, typed into the app instead of a link (P1
// sign-in; slice 1.2's About you, which confirms an added email the same way): each template
// config.toml names holds {{ .Token }}, and an email change has one.
describe('the Auth email templates', () => {
  const config = read('config.toml');
  const templates = [...config.matchAll(/^\[auth\.email\.template\.([a-z_]+)\]\n(?:[^[\n].*\n)*?content_path = "\.\/supabase\/templates\/([a-z_]+\.html)"/gm)].map((match) => ({
    kind: match[1],
    file: match[2],
  }));

  it('include one for an email change', () => {
    assert.ok(templates.length > 0, 'found no email templates in config.toml');
    assert.ok(
      templates.some((template) => template.kind === 'email_change'),
      'config.toml has no [auth.email.template.email_change], so Auth sends a link the app cannot use',
    );
  });

  it('each carry the six-digit code', () => {
    for (const { kind, file } of templates) assert.ok(read('templates', file).includes('{{ .Token }}'), `${kind} (${file}) carries no {{ .Token }}`);
  });
});

// Every skill the migrations seed has its en-GB name in the app's strings (slice 1.2, step 2;
// PLAN.md section 4.2: skills are i18n keys, so Twi can follow), and the strings name no skill
// nothing seeds.
describe('the skills list', () => {
  const seeded = new Set(migrations.flatMap((name) => [...read('migrations', name).matchAll(/'(skill\.[a-z][A-Za-z]*\.[a-z][A-Za-z]*)'/g)].map((match) => match[1])));
  const strings = JSON.parse(readFileSync(join(supabase, '..', 'apps', 'mobile', 'src', 'i18n', 'en-GB.json'), 'utf8'));
  const named = new Set(Object.keys(strings).filter((key) => key.startsWith('skill.')));

  it('can find the skills on both sides', () => {
    assert.ok(seeded.size > 0, 'found no seeded skill keys in the migrations');
    assert.ok(named.size > 0, 'found no skill names in en-GB.json');
  });

  it('are the same on both sides', () => {
    assert.deepEqual([...seeded].sort(), [...named].sort());
  });

  it('each have a name', () => {
    for (const key of named) assert.ok(typeof strings[key] === 'string' && strings[key].trim() !== '', `${key} has no en-GB name`);
  });
});

// Each code the send-sms hook refuses a sign-in code with reaches the app through Auth as its
// error's message, and the app has a line for it (failures.ts), so a refusal never shows as
// "Something went wrong". The list holds no code the hook doesn't send.
describe('the send-sms refusal codes', () => {
  const sent = new Set([...read('functions', 'send-sms', 'handler.ts').matchAll(/refuse\(\d+, '([a-z_]+)'\)/g)].map((match) => match[1]));
  const failures = readFileSync(join(supabase, '..', 'apps', 'mobile', 'src', 'features', 'account', 'failures.ts'), 'utf8').replace(/\r\n/g, '\n');
  const block = /const hookRefusalLines = \{\n([\s\S]*?)\n\} as const/.exec(failures)?.[1] ?? '';
  const listed = new Set([...block.matchAll(/^\s+([a-z_]+): '/gm)].map((match) => match[1]));

  it('can find the codes on both sides', () => {
    assert.ok(sent.size > 0, 'found no refuse() calls in send-sms/handler.ts');
    assert.ok(listed.size > 0, 'found no hookRefusalLines in failures.ts');
  });

  it('are the same on both sides', () => {
    assert.deepEqual([...sent].sort(), [...listed].sort());
  });
});

// Every notice type the migrations queue has its lines in _shared/messages.ts (PLAN.md section 11),
// because notify-dispatch fails a channel whose type has no lines, which shows only once it sends.
describe('the notice types', () => {
  const queued = new Set(
    migrations.flatMap((name) => [...read('migrations', name).matchAll(/private\.notify\(\s*[^,]+,\s*'([a-z][a-z_]*(?:\.[a-z][a-z_]*)+)'/g)].map((match) => match[1])),
  );
  const worded = new Set([...read('functions', '_shared', 'messages.ts').matchAll(/^\s+'([a-z][a-z_]*(?:\.[a-z][a-z_]*)+)': \{/gm)].map((match) => match[1]));

  it('can find the types on both sides', () => {
    assert.ok(queued.size > 0, 'found no private.notify calls in the migrations');
    assert.ok(worded.size > 0, 'found no notice types in messages.ts');
  });

  it('each have their lines', () => {
    assert.deepEqual([...queued].filter((type) => !worded.has(type)).sort(), []);
  });
});

// Each Edge Function states verify_jwt in supabase/config.toml (PLAN.md section 7): false where a
// signature or the shared secret authenticates the caller, true where people call it.
describe('the Edge Functions', () => {
  const config = read('config.toml');
  const functions = readdirSync(join(supabase, 'functions'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name)
    .sort();
  const authenticatedBySignature = new Set(['send-sms', 'notify-dispatch', 'contract-render', 'payout-execute', 'refund-execute', 'reconcile-daily', 'receipt-render', 'paystack-webhook', 'storage-sweep']);
  const verifyJwt = (name) => {
    const lines = config.split(/\r?\n/);
    const at = lines.indexOf(`[functions.${name}]`);
    return at === -1 ? undefined : /^verify_jwt = (true|false)$/.exec(lines[at + 1] ?? '')?.[1];
  };

  it('can find the functions', () => {
    assert.ok(functions.includes('send-sms'), 'found no send-sms function');
  });

  it('each state verify_jwt, off only for those a signature or the shared secret authenticates', () => {
    assert.deepEqual(
      functions.map((name) => `${name} ${verifyJwt(name)}`),
      functions.map((name) => `${name} ${authenticatedBySignature.has(name) ? 'false' : 'true'}`),
    );
  });
});

// pgTAP's fixture accounts never use a local test number from supabase/config.toml: signing in
// locally with one makes a real account on it, and the next test run would clash with it.
describe('the pgTAP fixture numbers', () => {
  it('stay clear of the local test numbers', () => {
    const config = read('config.toml');
    const section = config.slice(config.indexOf('[auth.sms.test_otp]'));
    const testNumbers = new Set([...section.slice(0, section.indexOf('\n\n')).matchAll(/^(\d{8,15}) = /gm)].map((match) => match[1]));
    assert.ok(testNumbers.size > 0, 'found no test numbers in config.toml');
    const tests = readdirSync(join(supabase, 'tests')).filter((name) => name.endsWith('.sql'));
    const clashes = tests.flatMap((name) =>
      [...read('tests', name).matchAll(/'(\d{8,15})'/g)].map((match) => match[1]).filter((number) => testNumbers.has(number)).map((number) => `${name}: ${number}`),
    );
    assert.deepEqual(clashes, []);
  });
});

// The admin's reasons for not accepting a document (slice 1.3): the database's enum, the app's and
// the panel's lists, and the words each shows are one set, so a reason added on one side can't reach
// a worker or the panel without its words (the /review of 2 Dec 2026).
describe('the document reject reasons', () => {
  const root = join(supabase, '..');
  const text = (...parts) => readFileSync(join(root, ...parts), 'utf8').replace(/\r\n/g, '\n');
  const quoted = (block) => [...(block ?? '').matchAll(/['"]([a-z_]+)['"]/g)].map((match) => match[1]);
  const migrated = quoted(/create type public\.document_reject_code as enum \(([\s\S]*?)\);/.exec(migrations.map((name) => read('migrations', name)).join('\n'))?.[1]);
  const listed = (path) => quoted(/export const rejectCodes = \[([^\]]*)\]/.exec(text(...path.split('/')))?.[1]);
  const app = listed('apps/mobile/src/features/documents/documents.ts');
  const panel = listed('apps/admin/lib/verification.ts');
  const appWords = Object.keys(JSON.parse(text('apps', 'mobile', 'src', 'i18n', 'en-GB.json')))
    .filter((key) => key.startsWith('documents.reject.'))
    .map((key) => key.slice('documents.reject.'.length));
  const messages = text('apps', 'admin', 'lib', 'messages.ts');
  const panelBlock = /reasons: \{([\s\S]*?)\} as Record<string, string>/.exec(messages.slice(messages.indexOf('  verification: {')))?.[1];
  const panelWords = [...(panelBlock ?? '').matchAll(/^\s+([a-z_]+): "/gm)].map((match) => match[1]);

  it('can find them on every side', () => {
    for (const [side, codes] of Object.entries({ migrated, app, panel, appWords, panelWords })) assert.ok(codes.length > 0, `found no reasons in ${side}`);
  });

  it('are the same everywhere', () => {
    const expected = [...migrated].sort();
    for (const [side, codes] of Object.entries({ app, panel, appWords, panelWords })) assert.deepEqual([...codes].sort(), expected, `${side} differs from the database's enum`);
  });
});
