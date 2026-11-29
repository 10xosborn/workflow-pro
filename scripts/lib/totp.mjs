// Time-based one-time codes (RFC 6238, with HMAC-SHA1, 6 digits and 30-second steps, as authenticator
// apps and Supabase Auth's TOTP factors use). `npm run admin:totp` prints the local admin's current
// code with it, so a QA run can sign in to the admin panel (P1 sign-in, step 5).
import { createHmac } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// A base32 secret, as authenticator apps show it, to its bytes. Spaces and padding are ignored.
export function base32Decode(secret) {
  const clean = secret.toUpperCase().replace(/[\s=]/g, '');
  let bits = '';
  for (const character of clean) {
    const value = alphabet.indexOf(character);
    if (value === -1) throw new Error('error[totp_secret_invalid]: the secret is not base32');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let at = 0; at + 8 <= bits.length; at += 8) bytes.push(Number.parseInt(bits.slice(at, at + 8), 2));
  return Buffer.from(bytes);
}

// The code for a time, in milliseconds since 1970. `digits` and `algorithm` exist for the RFC's test
// vectors; Auth uses the defaults.
export function totp(secret, at = Date.now(), { digits = 6, step = 30, algorithm = 'sha1', key = base32Decode(secret) } = {}) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / step)));
  const hmac = createHmac(algorithm, key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(binary).padStart(digits, '0');
}

/** Seconds until the code for `at` changes. */
export function secondsLeft(at = Date.now(), step = 30) {
  return step - (Math.floor(at / 1000) % step);
}
