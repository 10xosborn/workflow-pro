import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { isRefusalCode, type RefusalCode } from '@workflow-pro/shared';

// The line for each refusal the database sends (packages/shared refusals.ts). The `satisfies`
// makes a new code fail the typecheck until it has a line here, and t()'s typing makes a missing
// line in en-GB.json fail it too.
const refusalLines = {
  claim_invalid: 'refusal.claimInvalid',
  not_signed_in: 'refusal.notSignedIn',
  phone_required: 'refusal.phoneRequired',
  profile_missing: 'refusal.profileMissing',
  profile_not_active: 'refusal.profileNotActive',
  profile_required: 'refusal.profileRequired',
  push_token_invalid: 'refusal.pushTokenInvalid',
  rate_limit_invalid: 'refusal.rateLimitInvalid',
  role_required: 'refusal.roleRequired',
  time_zone_unknown: 'refusal.timeZoneUnknown',
} as const satisfies Record<RefusalCode, string>;

export type FailureKey =
  | 'failure.needsSignal'
  | 'failure.codeWrong'
  | 'failure.tooManyCodes'
  | 'failure.codeNotSent'
  | 'failure.wrongPassword'
  | 'failure.emailNotConfirmed'
  | 'failure.weakPassword'
  | 'failure.suspended'
  | 'failure.unknown'
  | (typeof refusalLines)[RefusalCode];

// What went wrong, as the key of the line the app shows (PLAN.md section 3: every code maps to its
// line). Auth's errors carry a stable code, the database's refusals carry ours, and a request that
// never reached the server means no signal.
export function failureKey(error: unknown): FailureKey {
  if (isAuthRetryableFetchError(error)) return 'failure.needsSignal';
  if (error instanceof TypeError && /network/i.test(error.message)) return 'failure.needsSignal';
  if (isAuthError(error)) {
    switch (error.code) {
      // Auth gives a wrong code and a used-up code the same answer.
      case 'otp_expired':
        return 'failure.codeWrong';
      case 'over_sms_send_rate_limit':
      case 'over_email_send_rate_limit':
      case 'over_request_rate_limit':
        return 'failure.tooManyCodes';
      case 'sms_send_failed':
        return 'failure.codeNotSent';
      case 'invalid_credentials':
        return 'failure.wrongPassword';
      case 'email_not_confirmed':
        return 'failure.emailNotConfirmed';
      case 'weak_password':
        return 'failure.weakPassword';
      case 'user_banned':
        return 'failure.suspended';
      default:
        return 'failure.unknown';
    }
  }
  const code = (error as { code?: unknown } | null)?.code;
  if (isRefusalCode(code)) return refusalLines[code];
  return 'failure.unknown';
}
