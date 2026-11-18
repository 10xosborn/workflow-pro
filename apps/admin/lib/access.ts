// Who may see the admin panel (PLAN.md sections 3 and 13): a signed-in person whose token carries the
// admin claim (`wfp_admin`, from the access-token hook) on a two-factor (aal2) session. The database
// checks admin_users again on every read, so a removed admin sees nothing even with an old token.
export type Access = "sign-in" | "second-factor" | "not-admin" | "admin";

export type AdminClaims = {
  sub?: unknown;
  aal?: unknown;
  wfp_admin?: unknown;
};

export function adminAccess(claims: AdminClaims | null | undefined): Access {
  if (!claims || typeof claims.sub !== "string") return "sign-in";
  if (claims.aal !== "aal2") return "second-factor";
  return claims.wfp_admin === true ? "admin" : "not-admin";
}
