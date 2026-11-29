import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { Database } from "@workflow-pro/shared";
import { cookies } from "next/headers";

import { sessionCookieOptions, supabaseSettings } from "./env";

// A Supabase client for one request, signed in as whoever the session cookies say (or nobody). It
// runs on the server only. A Server Component can't write cookies, so a token refreshed while one
// renders is kept by proxy.ts instead, which refreshes it on every request first.
export async function createServerSupabase() {
  const store = await cookies();
  const { url, key } = supabaseSettings();
  return createServerClient<Database>(url, key, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) store.set(name, value, options);
        } catch {
          // A Server Component; proxy.ts writes the cookies.
        }
      },
    },
  });
}
