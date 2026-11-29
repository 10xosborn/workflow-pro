// The local stack's own secrets (P1 sign-in, step 4). supabase/config.toml points Auth's Send SMS
// hook at the send-sms function with `secrets = "env(SEND_SMS_HOOK_SECRETS)"`, and the CLI refuses
// to load the config until that variable holds a Standard Webhooks secret. So before any CLI
// command the scripts make a random one for this machine, once, in supabase/.env (which the CLI
// reads), and give the function the same value in supabase/functions/.env. Both files are
// git-ignored, and the secret is good only for the local stack: the hosted projects' secrets live
// in Supabase's own secret store.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const hookSecretName = 'SEND_SMS_HOOK_SECRETS';

export function newHookSecret() {
  return `v1,whsec_${randomBytes(32).toString('base64')}`;
}

// The value of `name` in a .env file's text, or undefined.
export function envValue(text, name) {
  const line = text.split(/\r?\n/).find((entry) => entry.startsWith(`${name}=`));
  return line === undefined ? undefined : line.slice(name.length + 1).replace(/^"(.*)"$/, '$1');
}

// The text with `name=value` added at the end, unless the name is there already.
export function withEnvValue(text, name, value) {
  if (envValue(text, name) !== undefined) return text;
  const body = text === '' || text.endsWith('\n') ? text : `${text}\n`;
  return `${body}${name}="${value}"\n`;
}

// The local admin kept in supabase/.env.admin (scripts/admin-local.mjs). `found` says whether local
// Auth still has their account: `npm run db:reset` rebuilds Auth as well, so the saved account can
// outlive it. Then the admin starts over with a new account, and the authenticator secret goes too,
// because it belonged to the old account's factor. The email and password stay.
export function savedAdmin(text, { found }) {
  return {
    email: envValue(text, 'ADMIN_EMAIL') ?? 'admin@workflow-pro.test',
    password: envValue(text, 'ADMIN_PASSWORD') ?? `${randomBytes(18).toString('base64url')}9a`,
    userId: found ? envValue(text, 'ADMIN_USER_ID') : undefined,
    secret: found ? envValue(text, 'ADMIN_TOTP_SECRET') : undefined,
  };
}

export function ensureLocalEnv(root) {
  const supabaseEnv = join(root, 'supabase', '.env');
  const functionsEnv = join(root, 'supabase', 'functions', '.env');
  const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  const stackText = read(supabaseEnv);
  const secret = envValue(stackText, hookSecretName) ?? newHookSecret();
  const nextStack = withEnvValue(stackText, hookSecretName, secret);
  if (nextStack !== stackText) writeFileSync(supabaseEnv, nextStack);
  const functionsText = read(functionsEnv);
  const nextFunctions = withEnvValue(withEnvValue(functionsText, hookSecretName, secret), 'ARKESEL_SANDBOX', 'true');
  if (nextFunctions !== functionsText) writeFileSync(functionsEnv, nextFunctions);
}
