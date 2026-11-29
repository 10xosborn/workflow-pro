// The read cache's storage (PLAN.md section 12): TanStack Query persisted to AsyncStorage under one
// key, written at most once a second. The rules for what's kept are in read-cache-policy.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';

import { isKeptRead, keptData, readCacheMaxAgeMs, readCacheVersion } from './read-cache-policy';

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'workflowpro.read_cache', throttleTime: 1000 });

export const readCacheOptions: PersistQueryClientProviderProps['persistOptions'] = {
  persister,
  maxAge: readCacheMaxAgeMs,
  buster: readCacheVersion,
  dehydrateOptions: { shouldDehydrateQuery: isKeptRead, serializeData: keptData },
  // A restored read stays as long as it's kept, even before a screen asks for it again; with the
  // default 5 minutes it would leave memory, and the next save would drop it from the phone.
  hydrateOptions: { defaultOptions: { queries: { gcTime: readCacheMaxAgeMs } } },
};

/** Signing out, or deleting the account, lets go of everything kept (SR-60). */
export async function clearReadCache(): Promise<void> {
  try {
    await persister.removeClient();
  } catch {
    // Nothing kept, or storage unreadable: there's nothing to clear.
  }
}
