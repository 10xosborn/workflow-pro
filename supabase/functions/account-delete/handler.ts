import type { Log } from '../_shared/log.ts';

// In-app account deletion (PLAN.md section 7, P1 sign-in step 4). The person must have signed in
// within the last 10 minutes, so a phone left unlocked can't delete an account. Then the database
// anonymises the profile and checks section 5.10's refusals (`delete_account`), and the Auth user
// goes last, so a failure part-way leaves a profile that a repeat finishes. Safe to repeat.
export const recentSignInSeconds = 10 * 60;

export type AccountDeleteDeps = {
  /** The signed-in user behind an access token, checked with Auth; null when it isn't valid. */
  userFor: (token: string) => Promise<{ id: string } | null>;
  /** `delete_account` with the service role; a refusal comes back as its code. */
  deleteAccountData: (userId: string) => Promise<{ refusal?: string; failed?: boolean }>;
  /** Deletes the Auth user; true when it's gone, including when it was already gone. */
  deleteAuthUser: (userId: string) => Promise<boolean>;
  now: () => Date;
  log: Log;
};

function answer(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status });
}

// When the person last signed in, from the token's `amr` claim: each method used, with the time it
// was used. A refreshed token keeps the original times.
export function signedInAt(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='));
    const amr = (JSON.parse(json) as { amr?: { timestamp?: unknown }[] }).amr ?? [];
    const times = amr.map((entry) => entry.timestamp).filter((time): time is number => typeof time === 'number');
    return times.length > 0 ? Math.max(...times) : null;
  } catch {
    return null;
  }
}

export async function handleAccountDelete(request: Request, deps: AccountDeleteDeps): Promise<Response> {
  if (request.method !== 'POST') return answer(405, { code: 'method_not_allowed' });
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  const user = token ? await deps.userFor(token) : null;
  if (!token || !user) return answer(401, { code: 'not_signed_in' });

  const at = signedInAt(token);
  if (at === null || deps.now().getTime() / 1000 - at > recentSignInSeconds) {
    return answer(403, { code: 'reauthentication_required' });
  }

  const data = await deps.deleteAccountData(user.id);
  if (data.refusal) {
    deps.log('account_delete.refused', { code: data.refusal });
    return answer(409, { code: data.refusal });
  }
  if (data.failed) {
    deps.log('account_delete.failed', { code: 'profile_not_anonymised' });
    return answer(500, { code: 'account_delete_failed' });
  }
  // The person's files go here, through the Storage API, once there are any (portraits and
  // documents arrive with the worker profile).
  if (!(await deps.deleteAuthUser(user.id))) {
    deps.log('account_delete.failed', { code: 'auth_user_not_deleted' });
    return answer(500, { code: 'account_delete_failed' });
  }
  deps.log('account_delete.done');
  return answer(200, { deleted: true });
}
