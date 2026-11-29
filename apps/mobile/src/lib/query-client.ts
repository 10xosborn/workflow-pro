import { focusManager, QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { keptReadKeys, readCacheMaxAgeMs } from './read-cache-policy';

// The app's one cache of server data (SUPER_PROMPT 7.1: TanStack Query). Reads stay fresh for 30
// seconds, so moving between screens doesn't refetch everything.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
});

// The reads the phone keeps (read-cache-policy.ts) stay in memory as long as it keeps them: with the
// default 5 minutes, one no screen shows would leave, and the next save would drop it from the phone.
for (const key of keptReadKeys) queryClient.setQueryDefaults([key], { gcTime: readCacheMaxAgeMs });

/**
 * Tells TanStack Query when the app comes back to the front, so stale reads on the open screen
 * refetch: a client watching the crew's statuses sees them change (TanStack's React Native setup).
 * The web build already follows the window's focus.
 */
export function useAppStateFocus() {
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const subscription = AppState.addEventListener('change', (status: AppStateStatus) => focusManager.setFocused(status === 'active'));
    return () => subscription.remove();
  }, []);
}
