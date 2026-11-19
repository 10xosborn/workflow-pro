// A platform admin for the local stack (P1 sign-in, step 5; PLAN.md, DX-18), so the admin panel can
// be signed in to and QA'd on this PC:
//   npm run admin:local   make (or keep) the local admin, with a password and an authenticator factor
//   npm run admin:totp    print the admin's current six-digit code
// Run it with the local stack up (`npx supabase start`). It talks only to this PC's stack, whose URL
// and keys it reads from `supabase status` without printing them. The admin's email, password,
// user id and authenticator secret go in supabase/.env.admin, which git ignores; the admin panel's
// public settings go in apps/admin/.env.local, also ignored.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { envValue, savedAdmin } from './lib/local-env.mjs';
import { root, runSupabase } from './lib/supabase-cli.mjs';
import { totp } from './lib/totp.mjs';

const adminFile = join(root, 'supabase', '.env.admin');
const adminEnvFile = join(root, 'apps', 'admin', '.env.local');

function fail(code, fix) {
  console.error(`error[${code}]`);
  console.error(`fix: ${fix}`);
  process.exit(1);
}

const status = runSupabase(['status', '-o', 'env'], { capture: true });
if (status.status !== 0 || !status.stdout) fail('local_stack_down', 'npx supabase start (with Docker Desktop running), then npm run admin:local');
const apiUrl = envValue(status.stdout, 'API_URL');
const serviceKey = envValue(status.stdout, 'SERVICE_ROLE_KEY');
const publishableKey = envValue(status.stdout, 'PUBLISHABLE_KEY') ?? envValue(status.stdout, 'ANON_KEY');
if (!apiUrl || !serviceKey || !publishableKey) fail('local_stack_incomplete', 'npx supabase start, so Auth and the API gateway are running');
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(apiUrl)) fail('not_local', 'this script only sets up the local stack');

async function call(path, { key = publishableKey, token, method = 'POST', body } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: { apikey: key, authorization: `Bearer ${token ?? key}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
}

// Whether local Auth still has the saved admin's account (savedAdmin in local-env.mjs).
async function stillThere(id) {
  if (id === undefined) return false;
  if (!/^[0-9a-f-]{36}$/.test(id)) fail('admin_user_id_invalid', 'delete supabase/.env.admin and run npm run admin:local again');
  const { status } = await call(`/auth/v1/admin/users/${id}`, { key: serviceKey, method: 'GET' });
  if (status === 404) return false;
  if (status !== 200) fail('local_stack_incomplete', 'npx supabase start, so Auth and the API gateway are running');
  return true;
}

const saved = existsSync(adminFile) ? readFileSync(adminFile, 'utf8') : '';
const found = await stillThere(envValue(saved, 'ADMIN_USER_ID'));
const admin = savedAdmin(saved, { found });
const { email, password } = admin;
let { userId, secret } = admin;

// 1. The Auth user, with a confirmed email.
if (!userId) {
  const created = await call('/auth/v1/admin/users', { key: serviceKey, body: { email, password, email_confirm: true } });
  if (created.status >= 300 || !created.json.id) fail('admin_user_not_created', `the local stack refused to make ${email}; npx supabase db reset clears an old one`);
  userId = created.json.id;
}

// 2. The admin list (admin_users has no API grants; locally the CLI writes it as the database owner).
if (!/^[0-9a-f-]{36}$/.test(userId)) fail('admin_user_id_invalid', 'delete supabase/.env.admin and run npm run admin:local again');
const listed = runSupabase(['db', 'query', '--local', `insert into public.admin_users (profile_id) values ('${userId}') on conflict (profile_id) do nothing`], { capture: true });
if (listed.status !== 0) fail('admin_not_listed', 'npx supabase db reset, then npm run admin:local');

// 3. The authenticator factor, enrolled and verified once, with the secret kept for admin:totp.
if (!secret) {
  const session = await call('/auth/v1/token?grant_type=password', { body: { email, password } });
  const token = session.json.access_token;
  if (!token) fail('admin_sign_in_failed', 'delete supabase/.env.admin, npx supabase db reset, then npm run admin:local');
  const enrolled = await call('/auth/v1/factors', { token, body: { factor_type: 'totp', friendly_name: 'Local admin' } });
  const factorId = enrolled.json.id;
  secret = enrolled.json.totp?.secret;
  if (!factorId || !secret) fail('admin_factor_not_enrolled', 'check [auth.mfa.totp] enroll_enabled in supabase/config.toml');
  const challenge = await call(`/auth/v1/factors/${factorId}/challenge`, { token });
  const verified = await call(`/auth/v1/factors/${factorId}/verify`, { token, body: { challenge_id: challenge.json.id, code: totp(secret) } });
  if (verified.status >= 300) fail('admin_factor_not_verified', 'run npm run admin:local again (a code can expire mid-way)');
}

writeFileSync(
  adminFile,
  `# The local admin (npm run admin:local). Local stack only; git ignores this file.\nADMIN_EMAIL="${email}"\nADMIN_PASSWORD="${password}"\nADMIN_USER_ID="${userId}"\nADMIN_TOTP_SECRET="${secret}"\n`,
);
writeFileSync(adminEnvFile, `# The admin panel's public settings for the local stack (npm run admin:local).\nNEXT_PUBLIC_SUPABASE_URL="${apiUrl}"\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="${publishableKey}"\n`);
console.log(`Local admin ready: ${email}, with an authenticator factor.`);
console.log('Its password is in supabase/.env.admin; npm run admin:totp prints the current code.');
console.log('Start the panel with: npm run dev -w @workflow-pro/admin');
