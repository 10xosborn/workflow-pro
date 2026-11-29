// The admin panel's 30-minute idle sign-out, kept by the server (PLAN.md section 13). Every request
// renews a server-only cookie that lasts 30 minutes, so a request that brings a session without it
// comes 30 minutes or more after the last one, even if the browser was closed in between, and the
// session is ended. The session cookies themselves last far longer (@supabase/ssr's default).
export const idleCookie = "wfp_admin_seen";

export const idleCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 30 * 60,
};

// Supabase's session cookie, whole or in chunks (".0", ".1"); not its sign-in code verifier.
const sessionCookie = /^sb-.+-auth-token(\.\d+)?$/;

/** The session's cookies among these, so a sign-out can clear them even when Auth can't be reached. */
export function sessionCookies(cookieNames: string[]): string[] {
  return cookieNames.filter((name) => sessionCookie.test(name));
}

/** True when the browser brings a session but no idle cookie: time to sign the admin out. */
export function idleSignOutDue(cookieNames: string[]): boolean {
  return sessionCookies(cookieNames).length > 0 && !cookieNames.includes(idleCookie);
}
