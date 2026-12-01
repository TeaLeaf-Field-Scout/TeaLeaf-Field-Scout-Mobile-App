import { QueryClient } from '@tanstack/react-query';

/**
 * Conservative TanStack Query defaults for an offline-prone mobile app.
 * No endpoints or fake data exist yet; this only configures behaviour.
 *
 * - networkMode 'offlineFirst': run the query function once even without a
 *   connection (e.g. cache reads), then pause retries until online.
 * - refetchOnWindowFocus is irrelevant in React Native and disabled.
 * - No onlineManager wiring yet (the app's connection state lives in `services/connectivity`).
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'offlineFirst',
        retry: 1,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
      mutations: {
        networkMode: 'offlineFirst',
        retry: 0,
      },
    },
  });
}

export const queryClient = createQueryClient();
