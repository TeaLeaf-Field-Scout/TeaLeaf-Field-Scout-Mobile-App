import { useCallback, useEffect, useState } from 'react';
import { getHomeSource } from './homeSource';
import type { HomeResult } from './types';

/**
 * Reads the signed-in worker's Home summary from the active `HomeSource` (D2).
 * Plain React state, the same pattern as `useMyTasks`: no network, storage or
 * database, and no cache.
 *
 * States: `loading` while the request is pending, then whatever the source
 * answered (`loaded`, `cached`, `unavailable` or `error`). A source that throws
 * or rejects becomes `error`. Nothing retries by itself: `reload` asks the source
 * again only when the screen calls it (the Figma Error frame's "Try again").
 *
 * A late answer from a request that was superseded or unmounted is ignored.
 */
export function useHomeSummary(): { result: HomeResult; reload: () => void } {
  const [result, setResult] = useState<HomeResult>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setResult({ kind: 'loading' });
    // `Promise.resolve().then` also turns a synchronous throw into an `error`.
    Promise.resolve()
      .then(() => getHomeSource().getHomeSummary())
      .then(next => {
        if (live) setResult(next);
      })
      .catch(() => {
        if (live) setResult({ kind: 'error' });
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt(n => n + 1), []);
  return { result, reload };
}
