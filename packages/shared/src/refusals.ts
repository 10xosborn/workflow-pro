// The refusal codes the database sends (PLAN.md section 2, item 8; the database review's error-code
// registry). Each code reaches the app as PostgREST's error code, and the app shows the line under
// `refusal.<code>` in its strings; a test there checks every code has one. Add a code here in the
// same change as the migration that sends it.
export const refusalCodes = [
  'claim_invalid',
  'not_signed_in',
  'phone_required',
  'profile_missing',
  'profile_not_active',
  'profile_required',
  'push_token_invalid',
  'rate_limit_invalid',
  'role_required',
  'time_zone_unknown',
] as const;

export type RefusalCode = (typeof refusalCodes)[number];

export function isRefusalCode(code: unknown): code is RefusalCode {
  return typeof code === 'string' && (refusalCodes as readonly string[]).includes(code);
}
