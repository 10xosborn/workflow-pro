// Ghana phone numbers (SUPER_PROMPT 5.1): people type "024 123 4567", "0241234567",
// "+233 24 123 4567" or "233241234567", and Auth needs E.164, "+233241234567". Only mobile numbers
// can take a sign-in code: after the leading 0 they start with 2 or 5, while 03 numbers are fixed
// lines. Numbers from other countries wait for the foreign-numbers flag (Decision 1).
export type GhanaPhoneProblem = 'empty' | 'not_digits' | 'not_ghana' | 'wrong_length' | 'not_mobile';

export type GhanaPhoneResult = { ok: true; e164: string } | { ok: false; problem: GhanaPhoneProblem };

export function parseGhanaPhone(input: string): GhanaPhoneResult {
  const compact = input.replace(/[\s\-().]/g, '');
  if (compact === '') return { ok: false, problem: 'empty' };

  let national: string;
  if (compact.startsWith('+233')) national = compact.slice(4);
  else if (compact.startsWith('00233')) national = compact.slice(5);
  else if (compact.startsWith('+') || compact.startsWith('00')) return { ok: false, problem: 'not_ghana' };
  else if (compact.startsWith('233') && compact.length === 12) national = compact.slice(3);
  else national = compact;
  // "024 ..." and "+233 024 ..." both carry the trunk 0, which E.164 drops.
  if (national.startsWith('0')) national = national.slice(1);

  if (!/^\d+$/.test(national)) return { ok: false, problem: 'not_digits' };
  if (national.length !== 9) return { ok: false, problem: 'wrong_length' };
  if (!/^[25]/.test(national)) return { ok: false, problem: 'not_mobile' };
  return { ok: true, e164: `+233${national}` };
}

// "+233241234567" as people write it at home, "024 123 4567". Any other number is shown as given.
export function formatGhanaPhone(e164: string): string {
  const match = /^\+233(\d{2})(\d{3})(\d{4})$/.exec(e164);
  return match ? `0${match[1]} ${match[2]} ${match[3]}` : e164;
}
