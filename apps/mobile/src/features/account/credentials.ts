// What makes an email address and a password acceptable before they're sent, so a mistake is
// shown at once rather than after a round trip. The password rule matches supabase/config.toml's
// (at least 10 characters, with letters and digits); Auth checks it again.
export const minimumPasswordLength = 10;

export type EmailProblem = 'empty' | 'malformed';
export type PasswordProblem = 'empty' | 'short' | 'needsLettersAndDigits';

export function emailProblem(email: string): EmailProblem | null {
  const trimmed = email.trim();
  if (trimmed === '') return 'empty';
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed) ? null : 'malformed';
}

export function passwordProblem(password: string): PasswordProblem | null {
  if (password === '') return 'empty';
  if ([...password].length < minimumPasswordLength) return 'short';
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) return 'needsLettersAndDigits';
  return null;
}

/** Auth keeps addresses in lower case; so does the profile. */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}
