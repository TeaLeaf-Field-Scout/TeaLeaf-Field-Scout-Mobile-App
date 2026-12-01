import type { HomeSourceResult } from './types';

/**
 * Where the Home screen gets its data (D2).
 *
 * The screen and the hook depend only on this interface. It is not a backend
 * contract: it names no endpoint, DTO or storage, and does no network, storage or
 * database work. A real, approved adapter replaces the source later.
 *
 * OWNERSHIP IS ENFORCED IN THE SOURCE: it answers only for the signed-in worker,
 * and takes no worker, scope or Division argument, so a caller cannot ask for
 * anyone else's data or choose a Division.
 */
export interface HomeSource {
  /** The signed-in worker's Home summary, or why it is not available. */
  getHomeSummary(): Promise<HomeSourceResult>;
}

/**
 * The DEFAULT source. It answers "unavailable" to everything, in every build, and
 * contains no data. It does not pretend that a server or a local database
 * exists, and it never falls back to sample data.
 */
export const unavailableHomeSource: HomeSource = {
  getHomeSummary: async () => ({ kind: 'unavailable' }),
};

let active: HomeSource | null = null;

/**
 * The active source: whatever was registered with `setHomeSource`, otherwise the
 * `unavailable` default. This module does not import the sample data (the sample
 * lives under `mock/` and imports this module, never the other way round), so
 * without an explicit registration nothing can supply data.
 */
export function getHomeSource(): HomeSource {
  return active ?? unavailableHomeSource;
}

/**
 * Registers the source that answers Home requests, or restores the `unavailable`
 * default when given `null`. Only an approved adapter, a development-only
 * installer or a test calls this.
 */
export function setHomeSource(source: HomeSource | null): void {
  active = source;
}
