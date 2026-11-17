import { z } from 'zod';

// The app's public settings (PLAN.md section 7, Where secrets live): the Supabase URL and its
// publishable key, which are public by design. Expo inlines an EXPO_PUBLIC_ variable only where the
// code names it in full, so the default argument names both. Locally they sit in
// apps/mobile/.env.local, which git ignores.
const publicEnvSchema = z.object({
  supabaseUrl: z.url({ protocol: /^https?$/ }),
  // A publishable key only: a secret key in the app would hand anyone who unpacks it the whole
  // database (CLAUDE.md, Security).
  supabasePublishableKey: z.string().regex(/^sb_publishable_[A-Za-z0-9_-]+$/),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

const variableNames: Record<keyof PublicEnv, string> = {
  supabaseUrl: 'EXPO_PUBLIC_SUPABASE_URL',
  supabasePublishableKey: 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
};

export type PublicEnvResult = { ok: true; env: PublicEnv } | { ok: false; problems: string[] };

// Names each variable that's missing or malformed, never its value.
export function readPublicEnv(
  raw: Record<keyof PublicEnv, string | undefined> = {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  },
): PublicEnvResult {
  const parsed = publicEnvSchema.safeParse(raw);
  if (parsed.success) return { ok: true, env: parsed.data };
  const fields = new Set(parsed.error.issues.map((issue) => issue.path[0] as keyof PublicEnv));
  return {
    ok: false,
    problems: [...fields].map((field) =>
      raw[field] === undefined || raw[field] === '' ? `${variableNames[field]} is missing` : `${variableNames[field]} is malformed`,
    ),
  };
}
