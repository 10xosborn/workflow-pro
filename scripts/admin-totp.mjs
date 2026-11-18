// Prints the local admin's current authenticator code (`npm run admin:totp`; see admin-local.mjs).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { envValue } from './lib/local-env.mjs';
import { root } from './lib/supabase-cli.mjs';
import { secondsLeft, totp } from './lib/totp.mjs';

const file = join(root, 'supabase', '.env.admin');
const secret = existsSync(file) ? envValue(readFileSync(file, 'utf8'), 'ADMIN_TOTP_SECRET') : undefined;
if (!secret) {
  console.error('error[admin_totp_missing]: no local admin yet');
  console.error('fix: npx supabase start, then npm run admin:local');
  process.exit(1);
}
console.log(`${totp(secret)}  (changes in ${secondsLeft()} s)`);
