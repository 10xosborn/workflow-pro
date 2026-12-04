import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { isRefusalCode, type RefusalCode } from '@workflow-pro/shared';

// The line for each refusal the database sends (packages/shared refusals.ts). The `satisfies`
// makes a new code fail the typecheck until it has a line here, and t()'s typing makes a missing
// line in en-GB.json fail it too.
const refusalLines = {
  admin_required: 'refusal.adminRequired',
  already_member: 'refusal.alreadyMember',
  busy_until_invalid: 'refusal.busyUntilInvalid',
  capture_invalid: 'refusal.captureInvalid',
  check_in_missing: 'refusal.checkInMissing',
  check_in_open: 'refusal.checkInOpen',
  check_in_required: 'refusal.checkInRequired',
  claim_invalid: 'refusal.claimInvalid',
  command_id_required: 'refusal.commandIdRequired',
  command_id_reused: 'refusal.commandIdReused',
  company_name_invalid: 'refusal.companyNameInvalid',
  company_required: 'refusal.companyRequired',
  consent_kind_invalid: 'refusal.consentKindInvalid',
  contract_live: 'refusal.contractLive',
  contract_missing: 'refusal.contractMissing',
  contract_not_live: 'refusal.contractNotLive',
  contract_not_started: 'refusal.contractNotStarted',
  contract_outcome_invalid: 'refusal.contractOutcomeInvalid',
  crew_invite_exists: 'refusal.crewInviteExists',
  crew_invite_missing: 'refusal.crewInviteMissing',
  crew_invite_not_live: 'refusal.crewInviteNotLive',
  crew_member_exists: 'refusal.crewMemberExists',
  custom_skill_invalid: 'refusal.customSkillInvalid',
  custom_skill_limit: 'refusal.customSkillLimit',
  document_expired: 'refusal.documentExpired',
  document_expiry_invalid: 'refusal.documentExpiryInvalid',
  document_label: 'refusal.documentLabel',
  document_missing: 'refusal.documentMissing',
  document_not_pending: 'refusal.documentNotPending',
  document_not_uploaded: 'refusal.documentNotUploaded',
  document_pending: 'refusal.documentPending',
  document_sides: 'refusal.documentSides',
  document_type_not_allowed: 'refusal.documentTypeNotAllowed',
  email_invalid: 'refusal.emailInvalid',
  employer_required: 'refusal.employerRequired',
  id_uploads_closed: 'refusal.idUploadsClosed',
  individual_team_full: 'refusal.individualTeamFull',
  individual_team_role: 'refusal.individualTeamRole',
  invite_contact_required: 'refusal.inviteContactRequired',
  invite_ended: 'refusal.inviteEnded',
  invite_limit_reached: 'refusal.inviteLimitReached',
  invite_missing: 'refusal.inviteMissing',
  invite_pending: 'refusal.invitePending',
  invite_role_invalid: 'refusal.inviteRoleInvalid',
  location_consent_required: 'refusal.locationConsentRequired',
  logo_not_uploaded: 'refusal.logoNotUploaded',
  member_missing: 'refusal.memberMissing',
  name_required: 'refusal.nameRequired',
  not_signed_in: 'refusal.notSignedIn',
  notification_prefs_limit: 'refusal.notificationPrefsLimit',
  org_approver_required: 'refusal.orgApproverRequired',
  org_has_owner: 'refusal.orgHasOwner',
  organization_has_team: 'refusal.organizationHasTeam',
  organization_locked: 'refusal.organizationLocked',
  organization_missing: 'refusal.organizationMissing',
  organization_type_required: 'refusal.organizationTypeRequired',
  owner_contract_live: 'refusal.ownerContractLive',
  owner_required: 'refusal.ownerRequired',
  owner_role_fixed: 'refusal.ownerRoleFixed',
  pay_invalid: 'refusal.payInvalid',
  phone_invalid: 'refusal.phoneInvalid',
  phone_required: 'refusal.phoneRequired',
  photo_consent_required: 'refusal.photoConsentRequired',
  photo_missing: 'refusal.photoMissing',
  photo_object_mismatch: 'refusal.photoObjectMismatch',
  photo_object_missing: 'refusal.photoObjectMissing',
  photo_window_closed: 'refusal.photoWindowClosed',
  pilot_mark_locked: 'refusal.pilotMarkLocked',
  pilot_mark_required: 'refusal.pilotMarkRequired',
  pin_by_hand_not_allowed: 'refusal.pinByHandNotAllowed',
  pin_capture_weak: 'refusal.pinCaptureWeak',
  place_unknown: 'refusal.placeUnknown',
  point_invalid: 'refusal.pointInvalid',
  portrait_not_uploaded: 'refusal.portraitNotUploaded',
  profile_incomplete: 'refusal.profileIncomplete',
  profile_missing: 'refusal.profileMissing',
  profile_not_active: 'refusal.profileNotActive',
  profile_required: 'refusal.profileRequired',
  project_closed: 'refusal.projectClosed',
  project_limit_reached: 'refusal.projectLimitReached',
  project_missing: 'refusal.projectMissing',
  project_not_pilot: 'refusal.projectNotPilot',
  push_token_invalid: 'refusal.pushTokenInvalid',
  rate_limit_invalid: 'refusal.rateLimitInvalid',
  reason_required: 'refusal.reasonRequired',
  reference_not_uploaded: 'refusal.referenceNotUploaded',
  reject_reason_required: 'refusal.rejectReasonRequired',
  resend_too_soon: 'refusal.resendTooSoon',
  review_item_missing: 'refusal.reviewItemMissing',
  role_required: 'refusal.roleRequired',
  site_lead_check_in_held: 'refusal.siteLeadCheckInHeld',
  site_lead_required: 'refusal.siteLeadRequired',
  skill_not_allowed: 'refusal.skillNotAllowed',
  spot_missing: 'refusal.spotMissing',
  spot_name_invalid: 'refusal.spotNameInvalid',
  spot_name_taken: 'refusal.spotNameTaken',
  spot_not_live: 'refusal.spotNotLive',
  spot_reference_waiting: 'refusal.spotReferenceWaiting',
  start_date_required: 'refusal.startDateRequired',
  state_changed: 'refusal.stateChanged',
  stretch_changed: 'refusal.stretchChanged',
  stretch_invalid: 'refusal.stretchInvalid',
  time_zone_unknown: 'refusal.timeZoneUnknown',
  trade_limit: 'refusal.tradeLimit',
  trade_unknown: 'refusal.tradeUnknown',
  transition_not_allowed: 'refusal.transitionNotAllowed',
  work_history_limit: 'refusal.workHistoryLimit',
  worker_required: 'refusal.workerRequired',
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
  | 'failure.emailTaken'
  | 'failure.unknown'
  | 'phone.problem.notGhana'
  | (typeof refusalLines)[RefusalCode];

// The codes the send-sms hook refuses a sign-in code with (supabase/functions/send-sms/handler.ts).
// Auth passes each one on as its error's message; scripts/supabase-files.test.mjs keeps the two
// lists the same.
const hookRefusalLines = {
  too_many_codes: 'failure.tooManyCodes',
  account_suspended: 'failure.suspended',
  phone_country_not_allowed: 'phone.problem.notGhana',
  payload_invalid: 'failure.codeNotSent',
  database_unavailable: 'failure.codeNotSent',
  sms_not_configured: 'failure.codeNotSent',
  sms_not_sent: 'failure.codeNotSent',
} as const satisfies Record<string, FailureKey>;

const isHookRefusal = (message: string): message is keyof typeof hookRefusalLines => Object.hasOwn(hookRefusalLines, message);

// postgrest-js 2.119 doesn't pass on what fetch threw: a read or a command that never reached the
// database answers with a plain object whose message is "<Name>: <message>" ("TypeError: Network
// request failed"), whose code is empty, and whose status is 0. The database's own answers always
// carry a code, and a proxy's error page carries none at all.
function isUnanswered(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return code === '' && typeof message === 'string' && /^\w+: /.test(message);
}

/**
 * What a database refusal says beyond its code (wfp_refuse's params, which PostgREST passes on in
 * the error's `details`), such as the fields `profile_incomplete` names; an empty object otherwise.
 */
export function refusalParams(error: unknown): Record<string, unknown> {
  if (typeof error !== 'object' || error === null) return {};
  const { details } = error as { details?: unknown };
  if (typeof details !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(details);
    const params = typeof parsed === 'object' && parsed !== null ? (parsed as { params?: unknown }).params : undefined;
    return typeof params === 'object' && params !== null && !Array.isArray(params) ? (params as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// What went wrong, as the key of the line the app shows (PLAN.md section 3: every code maps to its
// line). Auth's errors carry a stable code, the database's refusals carry ours, and a request that
// never reached the server means no signal.
export function failureKey(error: unknown): FailureKey {
  // No answer at all (status 0) is no signal. auth-js 2.119 also throws this error for a 500-504
  // answer, with its status and the server's message: the server was reached, and send-sms's own
  // 500 refusals keep their code as that message.
  if (isAuthRetryableFetchError(error)) {
    if (error.status === 0) return 'failure.needsSignal';
    return isHookRefusal(error.message) ? hookRefusalLines[error.message] : 'failure.unknown';
  }
  if (error instanceof TypeError && /network/i.test(error.message)) return 'failure.needsSignal';
  if (isUnanswered(error)) return 'failure.needsSignal';
  if (isAuthError(error)) {
    if (isHookRefusal(error.message)) return hookRefusalLines[error.message];
    switch (error.code) {
      // Auth gives a wrong code and a used-up code the same answer.
      case 'otp_expired':
        return 'failure.codeWrong';
      case 'over_sms_send_rate_limit':
      case 'over_email_send_rate_limit':
      case 'over_request_rate_limit':
        return 'failure.tooManyCodes';
      case 'sms_send_failed':
      // Auth gives the send-sms hook 5 seconds, retries included (Supabase's auth hooks guide), and
      // then answers with one of these: the code wasn't sent, or not in time.
      case 'hook_timeout':
      case 'hook_timeout_after_retry':
        return 'failure.codeNotSent';
      case 'invalid_credentials':
        return 'failure.wrongPassword';
      case 'email_not_confirmed':
        return 'failure.emailNotConfirmed';
      case 'weak_password':
        return 'failure.weakPassword';
      case 'user_banned':
        return 'failure.suspended';
      // Adding an email another account already uses (slice 1.2, About you).
      case 'email_exists':
        return 'failure.emailTaken';
      default:
        return 'failure.unknown';
    }
  }
  const code = (error as { code?: unknown } | null)?.code;
  if (isRefusalCode(code)) return refusalLines[code];
  return 'failure.unknown';
}
