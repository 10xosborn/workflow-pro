import { assertEquals } from 'jsr:@std/assert@1.0.14';

import { handleAccountDelete, signedInAt, type AccountDeleteDeps } from './handler.ts';

const now = new Date('2026-11-17T12:00:00Z');
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

// An access token whose `amr` says the person signed in `minutesAgo` minutes before `now`. Only
// the payload matters here: Auth checks the signature through `userFor`.
function token(minutesAgo: number): string {
  const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const payload = { sub: 'user-1', amr: [{ method: 'otp', timestamp: seconds(now) - minutesAgo * 60 }] };
  return `${encode({ alg: 'HS256' })}.${encode(payload)}.signature`;
}

function deps(overrides: Partial<AccountDeleteDeps> = {}) {
  const steps: string[] = [];
  const all: AccountDeleteDeps = {
    userFor: () => Promise.resolve({ id: 'user-1' }),
    deleteAccountData: (id) => {
      steps.push(`data ${id}`);
      return Promise.resolve({});
    },
    deleteAuthUser: (id) => {
      steps.push(`auth ${id}`);
      return Promise.resolve(true);
    },
    now: () => now,
    log: () => {},
    ...overrides,
  };
  return { all, steps };
}

const call = (d: AccountDeleteDeps, authorization?: string) =>
  handleAccountDelete(
    new Request('http://localhost/account-delete', { method: 'POST', headers: authorization ? { authorization } : {} }),
    d,
  );

Deno.test('deletes the personal data, then the Auth user, for someone who just signed in', async () => {
  const { all, steps } = deps();
  const response = await call(all, `Bearer ${token(2)}`);

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: true });
  assertEquals(steps, ['data user-1', 'auth user-1']);
});

Deno.test('asks for a fresh sign-in after 10 minutes, and deletes nothing', async () => {
  const { all, steps } = deps();
  const response = await call(all, `Bearer ${token(11)}`);

  assertEquals(response.status, 403);
  assertEquals(await response.json(), { code: 'reauthentication_required' });
  assertEquals(steps, []);
});

Deno.test('refuses a caller who is not signed in', async () => {
  const missing = await call(deps().all);
  const invalid = await call(deps({ userFor: () => Promise.resolve(null) }).all, `Bearer ${token(1)}`);

  assertEquals(missing.status, 401);
  assertEquals(invalid.status, 401);
  assertEquals(await invalid.json(), { code: 'not_signed_in' });
});

Deno.test("passes on the database's refusal, and keeps the Auth user", async () => {
  const { all, steps } = deps({ deleteAccountData: () => Promise.resolve({ refusal: 'contract_live' }) });
  const response = await call(all, `Bearer ${token(1)}`);

  assertEquals(response.status, 409);
  assertEquals(await response.json(), { code: 'contract_live' });
  assertEquals(steps, []);
});

Deno.test('keeps the Auth user when the data could not be removed, so a repeat finishes the job', async () => {
  const { all, steps } = deps({ deleteAccountData: () => Promise.resolve({ failed: true }) });
  const response = await call(all, `Bearer ${token(1)}`);

  assertEquals(response.status, 500);
  assertEquals(steps, []);
});

Deno.test('says so when the Auth user could not be deleted', async () => {
  const response = await call(deps({ deleteAuthUser: () => Promise.resolve(false) }).all, `Bearer ${token(1)}`);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { code: 'account_delete_failed' });
});

Deno.test("reads the sign-in time from the token's amr claim", () => {
  assertEquals(signedInAt(token(5)), seconds(now) - 300);
  assertEquals(signedInAt('not-a-token'), null);
  assertEquals(signedInAt(`${btoa('{}')}.${btoa('{"amr":[]}')}.s`), null);
});

Deno.test('takes only POST', async () => {
  const response = await handleAccountDelete(new Request('http://localhost/account-delete'), deps().all);
  assertEquals(response.status, 405);
});
