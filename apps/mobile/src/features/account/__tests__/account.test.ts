import { describe, expect, it } from '@jest/globals';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

import type { AppSupabaseClient } from '@/lib/supabase';

import { fetchAccount, setupStep, type Account, type Profile } from '../account';
import { failureKey } from '../failures';

const profile: Profile = {
  id: 'user-1',
  full_name: null,
  phone_e164: '+233241234567',
  phone_region: 'GH',
  email: null,
  is_worker: true,
  is_employer: false,
  active_role: 'worker',
  time_zone: 'Africa/Accra',
  quiet_start: '21:00:00',
  quiet_end: '06:00:00',
  languages: [],
  area_place_id: null,
  home_point: null,
  portrait_path: null,
  age_confirmed_at: '2026-11-17T09:30:00Z',
  status: 'active',
  deleted_at: null,
  created_at: '2026-11-17T09:00:00Z',
  updated_at: '2026-11-17T09:30:00Z',
};
const agreedToBoth = { terms: true, privacy: true };

describe('what setup still asks for', () => {
  it('asks for a role first', () => {
    expect(setupStep({ profile: { ...profile, active_role: null, age_confirmed_at: null }, agreed: { terms: false, privacy: false } })).toBe('role');
  });

  it('then the 18+ confirmation and both documents', () => {
    expect(setupStep({ profile: { ...profile, age_confirmed_at: null }, agreed: agreedToBoth })).toBe('agreements');
    expect(setupStep({ profile, agreed: { terms: true, privacy: false } })).toBe('agreements');
    expect(setupStep({ profile, agreed: { terms: false, privacy: true } })).toBe('agreements');
  });

  it('is done once all of that is in', () => {
    expect(setupStep({ profile, agreed: agreedToBoth })).toBe('done');
  });

  it('goes no further for a suspended or deleted account', () => {
    expect(setupStep({ profile: { ...profile, status: 'suspended' }, agreed: agreedToBoth })).toBe('blocked');
    expect(setupStep({ profile: { ...profile, status: 'deleted', active_role: null }, agreed: agreedToBoth })).toBe('blocked');
  });
});

// A client that answers the two reads fetchAccount makes.
function fakeClient(answers: { profile: unknown; consents: unknown }): AppSupabaseClient {
  const query = (answer: unknown) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      in: () => Promise.resolve(answer),
      single: () => Promise.resolve(answer),
    };
    return chain;
  };
  return { from: (table: string) => query(table === 'profiles' ? answers.profile : answers.consents) } as unknown as AppSupabaseClient;
}

describe('the account read', () => {
  it('counts an agreement only for the current version of each document', async () => {
    const account: Account = await fetchAccount(
      fakeClient({
        profile: { data: profile, error: null },
        consents: { data: [{ kind: 'terms', version: 1 }, { kind: 'privacy', version: 0 }], error: null },
      }),
      'user-1',
    );

    expect(account).toEqual({ profile, agreed: { terms: true, privacy: false } });
  });

  // Privacy version 2 (3 Dec 2026) adds employer data, so someone who agreed to version 1 agrees again.
  it('asks someone who agreed to the privacy notice before version 2 to agree again', async () => {
    const account: Account = await fetchAccount(
      fakeClient({
        profile: { data: profile, error: null },
        consents: { data: [{ kind: 'terms', version: 1 }, { kind: 'privacy', version: 1 }], error: null },
      }),
      'user-1',
    );

    expect(account.agreed).toEqual({ terms: true, privacy: false });
    expect(setupStep(account)).toBe('agreements');
  });

  it('passes on what went wrong', async () => {
    const failure = { code: 'PGRST301', message: 'JWT expired' };
    await expect(fetchAccount(fakeClient({ profile: { data: null, error: failure }, consents: { data: [], error: null } }), 'user-1')).rejects.toBe(failure);
  });
});

describe('the line for a failure', () => {
  it('says signal is needed when the request never arrived', () => {
    expect(failureKey(new AuthRetryableFetchError('Failed to fetch', 0))).toBe('failure.needsSignal');
    expect(failureKey(new TypeError('Network request failed'))).toBe('failure.needsSignal');
  });

  // postgrest-js 2.119 doesn't pass on the TypeError fetch threw: a read or a command that never
  // reached the database answers with a plain object, "<Name>: <message>" and an empty code, and
  // status 0 (PostgrestBuilder's catch).
  it('says signal is needed when a database request never arrived', () => {
    const noAnswer = (message: string) => ({ message, details: `${message}\n    at fetch`, hint: '', code: '' });
    expect(failureKey(noAnswer('TypeError: Network request failed'))).toBe('failure.needsSignal');
    expect(failureKey(noAnswer('TypeError: Failed to fetch'))).toBe('failure.needsSignal');
    expect(failureKey(noAnswer('FetchError: undefined'))).toBe('failure.needsSignal');
  });

  it("doesn't take the database's own answers for no signal", () => {
    // A proxy's error page comes with no code at all.
    expect(failureKey({ message: '<html>502 Bad Gateway</html>' })).toBe('failure.unknown');
    expect(failureKey({ message: 'Something else', details: '', hint: '', code: '' })).toBe('failure.unknown');
    expect(failureKey({ message: 'JWT expired', details: null, hint: null, code: 'PGRST301' })).toBe('failure.unknown');
  });

  // Regression: ISSUE-004 — a server error answer said "Needs signal" to someone with signal
  // Found by /qa on 2026-11-19
  // Report: .gstack/qa-reports/run-20261119T140048Z/qa-report-127.0.0.1-2026-11-19.md
  // auth-js 2.119 throws AuthRetryableFetchError for a 500-504 answer too, with its status and the
  // server's message, so send-sms's 500 refusals arrive in this shape, not as AuthApiError.
  it('keeps "needs signal" for no answer, and reads a server error answer by what it says', () => {
    expect(failureKey(new AuthRetryableFetchError('sms_not_configured', 500))).toBe('failure.codeNotSent');
    expect(failureKey(new AuthRetryableFetchError('sms_not_sent', 500))).toBe('failure.codeNotSent');
    expect(failureKey(new AuthRetryableFetchError('database_unavailable', 500))).toBe('failure.codeNotSent');
    expect(failureKey(new AuthRetryableFetchError('Bad Gateway', 502))).toBe('failure.unknown');
  });

  it("maps Auth's codes to their lines", () => {
    expect(failureKey(new AuthApiError('Token has expired or is invalid', 403, 'otp_expired'))).toBe('failure.codeWrong');
    expect(failureKey(new AuthApiError('Too many', 429, 'over_sms_send_rate_limit'))).toBe('failure.tooManyCodes');
    expect(failureKey(new AuthApiError('Error sending', 500, 'sms_send_failed'))).toBe('failure.codeNotSent');
    expect(failureKey(new AuthApiError('User is banned', 403, 'user_banned'))).toBe('failure.suspended');
    // Adding an email another account already uses (slice 1.2, About you).
    expect(failureKey(new AuthApiError('A user with this email address has already been registered', 422, 'email_exists'))).toBe('failure.emailTaken');
    expect(failureKey(new AuthApiError('Something new', 400, 'some_new_code'))).toBe('failure.unknown');
  });

  // send-sms refuses through Auth, which passes on the hook's code as the message, with its status
  // and Auth's own code "unknown". A 4xx refusal reaches the app as AuthApiError; a 500 one as
  // AuthRetryableFetchError (the ISSUE-004 rows above). These rows keep the AuthApiError mapping.
  it("maps the sign-in code hook's refusals to their lines", () => {
    expect(failureKey(new AuthApiError('too_many_codes', 429, 'unknown'))).toBe('failure.tooManyCodes');
    expect(failureKey(new AuthApiError('account_suspended', 403, 'unknown'))).toBe('failure.suspended');
    expect(failureKey(new AuthApiError('phone_country_not_allowed', 400, 'unknown'))).toBe('phone.problem.notGhana');
    expect(failureKey(new AuthApiError('sms_not_sent', 500, 'unexpected_failure'))).toBe('failure.codeNotSent');
    expect(failureKey(new AuthApiError('sms_not_configured', 500, 'unexpected_failure'))).toBe('failure.codeNotSent');
    expect(failureKey(new AuthApiError('database_unavailable', 500, 'unexpected_failure'))).toBe('failure.codeNotSent');
    expect(failureKey(new AuthApiError('payload_invalid', 400, 'unknown'))).toBe('failure.codeNotSent');
  });

  // Regression: ISSUE-002 — a send that Auth gave up on (the hook took over 5 s) showed the plain line
  // Found by /qa on 2026-11-19
  // Report: .gstack/qa-reports/run-20261119T130342Z/qa-report-127.0.0.1-2026-11-19.md
  it("says the code wasn't sent when Auth gives up waiting for the hook", () => {
    expect(failureKey(new AuthApiError('Failed to reach hook within maximum time of 5.000000 seconds', 422, 'hook_timeout'))).toBe('failure.codeNotSent');
    expect(failureKey(new AuthApiError('Failed to reach hook after maximum retries', 422, 'hook_timeout_after_retry'))).toBe('failure.codeNotSent');
  });

  it("maps the database's refusals to theirs", () => {
    expect(failureKey({ code: 'phone_required', message: 'phone_required' })).toBe('refusal.phoneRequired');
    expect(failureKey({ code: 'profile_not_active', message: 'profile_not_active' })).toBe('refusal.profileNotActive');
  });

  // The P2 review's refusals: deletion while a contract is live, the admin's end_contract, and the
  // daily cap on new projects.
  it('has a line for each refusal the review added', () => {
    expect(failureKey({ code: 'contract_live' })).toBe('refusal.contractLive');
    expect(failureKey({ code: 'owner_contract_live' })).toBe('refusal.ownerContractLive');
    expect(failureKey({ code: 'project_limit_reached' })).toBe('refusal.projectLimitReached');
    expect(failureKey({ code: 'contract_missing' })).toBe('refusal.contractMissing');
    expect(failureKey({ code: 'contract_not_live' })).toBe('refusal.contractNotLive');
    expect(failureKey({ code: 'contract_outcome_invalid' })).toBe('refusal.contractOutcomeInvalid');
  });

  it('falls back to a plain line for anything else', () => {
    expect(failureKey({ code: '42501' })).toBe('failure.unknown');
    expect(failureKey(null)).toBe('failure.unknown');
  });
});
