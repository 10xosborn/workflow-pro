// The refusal codes the database sends (PLAN.md section 2, item 8; the database review's error-code
// registry). Each code reaches the app as PostgREST's error code, and the app shows the line under
// `refusal.<code>` in its strings; a test there checks every code has one. Add a code here in the
// same change as the migration that sends it.
export const refusalCodes = [
  'admin_required',
  'capture_invalid',
  'check_in_missing',
  'check_in_open',
  'check_in_required',
  'claim_invalid',
  'command_id_required',
  'command_id_reused',
  'consent_kind_invalid',
  'contract_live',
  'contract_missing',
  'contract_not_live',
  'contract_not_started',
  'contract_outcome_invalid',
  'crew_invite_exists',
  'crew_invite_missing',
  'crew_invite_not_live',
  'crew_member_exists',
  'employer_required',
  'location_consent_required',
  'name_required',
  'not_signed_in',
  'org_approver_required',
  'owner_contract_live',
  'pay_invalid',
  'phone_invalid',
  'phone_required',
  'pilot_mark_locked',
  'pilot_mark_required',
  'pin_by_hand_not_allowed',
  'pin_capture_weak',
  'place_unknown',
  'point_invalid',
  'profile_missing',
  'profile_not_active',
  'profile_required',
  'project_closed',
  'project_limit_reached',
  'project_missing',
  'project_not_pilot',
  'push_token_invalid',
  'rate_limit_invalid',
  'reason_required',
  'resend_too_soon',
  'role_required',
  'site_lead_required',
  'start_date_required',
  'state_changed',
  'time_zone_unknown',
  'trade_unknown',
  'transition_not_allowed',
  'worker_required',
] as const;

export type RefusalCode = (typeof refusalCodes)[number];

export function isRefusalCode(code: unknown): code is RefusalCode {
  return typeof code === 'string' && (refusalCodes as readonly string[]).includes(code);
}
