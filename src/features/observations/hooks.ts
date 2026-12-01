import { useCallback, useEffect, useState } from 'react';
import { getObservationRepositories } from './repositories';
import type {
  DraftDisplay,
  ObservationDetailResult,
  ObservationDetails,
  ObservationListResult,
  ObservationSummary,
  SyncQueueDisplay,
} from './types';

/**
 * Read-only data-access hooks for the Observation screens (F2.2).
 *
 * Plain React state, the same pattern as `useHomeSummary` and `useMyTasks`: no
 * network, storage, database, navigation or global state, and no cache. Every
 * hook asks the ACTIVE repository (`getObservationRepositories()`), so it never
 * names a data source and never imports sample data. Without an explicit
 * registration the repositories answer `unavailable`, and these hooks pass that
 * through untouched.
 *
 * STATES. A hook reports `{ kind: 'loading' }` while its request is pending, then
 * exactly what the repository answered, with no mapping:
 * - lists: `loaded` (an empty list is a real answer), `cached`, `unavailable`,
 *   `error`;
 * - details: `found`, `cached`, `notFound`, `unavailable`, `error`.
 * `unavailable` is never turned into an empty list or into `notFound`. A
 * repository that rejects or throws becomes `error`.
 *
 * REQUESTS. A request is made on mount, when the opaque id changes, and when
 * `reload` is called. Nothing retries by itself. A late answer from a request
 * that was superseded (a newer id or a `reload`) or whose component unmounted is
 * ignored, so it can never overwrite a newer result or update an unmounted
 * component. While a new request is pending the state is `loading`, so an old
 * record is never shown for a new id.
 *
 * REPOSITORY REPLACEMENT. The registry is plain module state with no
 * subscription, so a repository registered with `setObservationRepositories` is
 * used by the NEXT request (a `reload`, a new id, or a new mount); a request that
 * is already running keeps the repository it started with.
 */

/** What a hook reports while its request is pending. */
export interface ObservationLoading {
  kind: 'loading';
}

export type ObservationListState<T> = ObservationLoading | ObservationListResult<T>;
export type ObservationDetailState<T> = ObservationLoading | ObservationDetailResult<T>;

/** What every hook returns. */
export interface ObservationQuery<S> {
  result: S;
  /** Asks the repository again, once per call. Never called automatically. */
  reload: () => void;
}

const LOADING: ObservationLoading = { kind: 'loading' };
const FAILED = { kind: 'error' } as const;

/**
 * The one request loop behind every hook. `request` MUST be stable (the callers
 * wrap it in `useCallback` with only the opaque id as a dependency), so the
 * effect re-runs only when the id changes or `reload` is called, never on every
 * render.
 */
function useRepositoryRequest<R extends { kind: string }>(
  request: () => Promise<R>,
  failure: R,
): ObservationQuery<R | ObservationLoading> {
  const [result, setResult] = useState<R | ObservationLoading>(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setResult(LOADING);
    // `Promise.resolve().then` also turns a synchronous throw into `error`.
    Promise.resolve()
      .then(request)
      .then(next => {
        if (live) setResult(next);
      })
      .catch(() => {
        if (live) setResult(failure);
      });
    return () => {
      live = false;
    };
    // `failure` is a constant; `attempt` is the reload counter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, attempt]);

  const reload = useCallback(() => setAttempt(n => n + 1), []);
  return { result, reload };
}

/** The worker's own observation History list. */
export function useObservationHistory(): ObservationQuery<ObservationListState<ObservationSummary>> {
  const request = useCallback(() => getObservationRepositories().history.listObservations(), []);
  return useRepositoryRequest(request, FAILED);
}

/** One of the worker's own observations, by its opaque id. */
export function useObservationDetails(
  observationId: string,
): ObservationQuery<ObservationDetailState<ObservationDetails>> {
  const request = useCallback(
    () => getObservationRepositories().history.getObservation(observationId),
    [observationId],
  );
  return useRepositoryRequest(request, FAILED);
}

/** The worker's own saved drafts. */
export function useObservationDrafts(): ObservationQuery<ObservationListState<DraftDisplay>> {
  const request = useCallback(() => getObservationRepositories().drafts.listDrafts(), []);
  return useRepositoryRequest(request, FAILED);
}

/** One of the worker's own drafts, by its opaque id. */
export function useObservationDraftDetails(
  draftId: string,
): ObservationQuery<ObservationDetailState<DraftDisplay>> {
  const request = useCallback(() => getObservationRepositories().drafts.getDraft(draftId), [draftId]);
  return useRepositoryRequest(request, FAILED);
}

/** The worker's own Sync Center queue. */
export function useObservationSyncQueue(): ObservationQuery<ObservationListState<SyncQueueDisplay>> {
  const request = useCallback(() => getObservationRepositories().syncQueue.listQueue(), []);
  return useRepositoryRequest(request, FAILED);
}

/** One entry of the worker's own Sync Center queue, by its opaque id (the Sync Center record detail). */
export function useObservationSyncQueueItem(
  itemId: string,
): ObservationQuery<ObservationDetailState<SyncQueueDisplay>> {
  const request = useCallback(() => getObservationRepositories().syncQueue.getQueueItem(itemId), [itemId]);
  return useRepositoryRequest(request, FAILED);
}
