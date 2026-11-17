import { QueryClient } from '@tanstack/react-query';

// The app's one cache of server data (SUPER_PROMPT 7.1: TanStack Query). Reads stay fresh for 30
// seconds, so moving between screens doesn't refetch everything.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
});
