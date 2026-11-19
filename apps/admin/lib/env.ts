// The admin panel's public settings: the Supabase URL and its publishable key, public by design
// (PLAN.md section 7, Where secrets live). Locally, `npm run admin:local` writes them to
// apps/admin/.env.local, which git ignores.
export function supabaseSettings(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "error[admin_env_missing]: NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing (fix: npm run admin:local, with the local stack up)",
    );
  }
  if (!/^sb_publishable_/.test(key)) {
    throw new Error("error[admin_env_invalid]: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be a publishable key, never a secret one");
  }
  return { url, key };
}

// The install page for the pilot build, which the crew's invite texts link to. It waits for the app
// ID, the EAS build and the owner's domain (P2 build sheet), so until WFP_INSTALL_URL holds an
// https address the texts go without a link and the panel says so.
export function installPageUrl(): string | null {
  const url = process.env.WFP_INSTALL_URL?.trim();
  return url && /^https:\/\/[^\s]+$/.test(url) ? url : null;
}

// The session cookies are for the server only: the panel never talks to Supabase from the browser,
// so no script on the page can read the tokens.
export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
