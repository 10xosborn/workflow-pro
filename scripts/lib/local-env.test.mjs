import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { ensureLocalEnv, envValue, hookSecretName, newHookSecret, savedAdmin, withEnvValue } from './local-env.mjs';

describe('the local stack secrets', () => {
  it('makes a hook secret in the form the CLI checks: v1,whsec_ and at least 32 characters of base64', () => {
    const secret = newHookSecret();
    assert.match(secret, /^v1,whsec_[A-Za-z0-9+/]{43}=$/);
    assert.notEqual(newHookSecret(), secret);
  });

  it('reads a value, quoted or not, and adds one only when it is missing', () => {
    assert.equal(envValue('A=1\nB="two"\n', 'B'), 'two');
    assert.equal(envValue('A=1\n', 'B'), undefined);
    assert.equal(withEnvValue('A=1', 'B', 'x'), 'A=1\nB="x"\n');
    assert.equal(withEnvValue('B="kept"\n', 'B', 'x'), 'B="kept"\n');
  });

  it('gives the stack and the function the same secret, keeps it on later runs, and turns on the SMS sandbox', () => {
    const root = mkdtempSync(join(tmpdir(), 'wfp-env-'));
    mkdirSync(join(root, 'supabase', 'functions'), { recursive: true });
    writeFileSync(join(root, 'supabase', 'functions', '.env'), 'OTHER=1\n');

    ensureLocalEnv(root);
    const stack = readFileSync(join(root, 'supabase', '.env'), 'utf8');
    const functions = readFileSync(join(root, 'supabase', 'functions', '.env'), 'utf8');
    const secret = envValue(stack, hookSecretName);
    assert.ok(secret?.startsWith('v1,whsec_'));
    assert.equal(envValue(functions, hookSecretName), secret);
    assert.equal(envValue(functions, 'ARKESEL_SANDBOX'), 'true');
    assert.equal(envValue(functions, 'OTHER'), '1');

    ensureLocalEnv(root);
    assert.equal(envValue(readFileSync(join(root, 'supabase', '.env'), 'utf8'), hookSecretName), secret);
  });
});

// Regression: ISSUE-001 — npm run admin:local reused an admin a local database reset had removed
// Found by /qa on 2026-11-19
// Report: .gstack/qa-reports/run-20261119T130342Z/qa-report-127.0.0.1-2026-11-19.md
describe('the saved local admin', () => {
  const saved = 'ADMIN_EMAIL="a@workflow-pro.test"\nADMIN_PASSWORD="pw"\nADMIN_USER_ID="id-1"\nADMIN_TOTP_SECRET="SECRET"\n';

  it('keeps the account and its authenticator while local Auth still has them', () => {
    assert.deepEqual(savedAdmin(saved, { found: true }), { email: 'a@workflow-pro.test', password: 'pw', userId: 'id-1', secret: 'SECRET' });
  });

  it('starts over after a database reset, dropping the old authenticator secret with the account', () => {
    assert.deepEqual(savedAdmin(saved, { found: false }), { email: 'a@workflow-pro.test', password: 'pw', userId: undefined, secret: undefined });
  });

  it('makes a fresh password when nothing is saved', () => {
    const first = savedAdmin('', { found: false });
    assert.equal(first.email, 'admin@workflow-pro.test');
    assert.match(first.password, /^[A-Za-z0-9_-]{24}9a$/);
    assert.notEqual(savedAdmin('', { found: false }).password, first.password);
  });
});
