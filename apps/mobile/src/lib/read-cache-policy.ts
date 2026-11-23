// What the read cache keeps on the phone (PLAN.md section 12; SR-60; P3 build sheet, step 5): the
// reads a crew member or a client needs to open the app and their screens without signal, for as
// long as the outbox keeps a capture. read-cache.ts holds the storage; this file holds the rules,
// so the screens' queries and the tests read them without loading device storage.

/** How long a kept read lasts on the phone: as long as an unsent capture waits (section 12). */
export const readCacheMaxAgeMs = 14 * 24 * 60 * 60 * 1000;

/**
 * Raised when what the cache keeps changes shape, so an older cache is dropped rather than read
 * into screens that expect something else.
 */
export const readCacheVersion = 'p3-1';

/**
 * The reads kept: the account (the app opens on it), My work and the active contract's site record,
 * and the client's projects with their project screens.
 */
export const keptReadKeys = ['account', 'my-work', 'contract-overview', 'projects', 'project', 'project-overview'] as const;
const keptReads = new Set<string>(keptReadKeys);

/** A query as the cache sees it: its key and how its last read went. */
export type CachedQuery = { queryKey: readonly unknown[]; state: { status: string } };

export function isKeptRead(query: CachedQuery): boolean {
  return query.state.status === 'success' && keptReads.has(String(query.queryKey[0]));
}

type WithProfile = { profile: Record<string, unknown> & { phone_e164?: unknown; email?: unknown }; agreed: unknown };

const isAccount = (data: unknown): data is WithProfile =>
  typeof data === 'object' && data !== null && 'profile' in data && 'agreed' in data && typeof (data as { profile: unknown }).profile === 'object';

/**
 * A read as it's kept: the account without the person's phone number and email, since contact
 * details are never kept on the phone (SR-60). With signal the account reads again in full.
 */
export function keptData(data: unknown): unknown {
  if (!isAccount(data)) return data;
  return { ...data, profile: { ...data.profile, phone_e164: null, email: null } };
}
