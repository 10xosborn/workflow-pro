import "server-only";

import { redirect } from "next/navigation";

import { adminAccess, type Access } from "./access";
import { createServerSupabase } from "./supabase";

// The admin panel's data access layer (Next.js's authentication guide): each page asks here who's
// signed in before it reads anything. getClaims checks the token's signature, so a forged cookie
// gets nowhere.
export async function currentAccess(): Promise<{ access: Access; supabase: Awaited<ReturnType<typeof createServerSupabase>> }> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  return { access: adminAccess(data?.claims), supabase };
}

/** For admin pages: anyone who isn't an admin on a two-factor session is sent on, before any data loads. */
export async function requireAdmin() {
  const { access, supabase } = await currentAccess();
  if (access === "sign-in") redirect("/sign-in");
  if (access === "second-factor") redirect("/second-factor");
  return { admin: access === "admin", supabase };
}
