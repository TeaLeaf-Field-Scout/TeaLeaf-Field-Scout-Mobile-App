import type { HomeResult, HomeScope } from '../home/types';

/**
 * What the Profile and the sign-out dialog may say about the worker, taken ONLY
 * from sources that exist today. Nothing here is invented: when a source has not
 * supplied a value the answer is `undefined`, and the screen says "Not available".
 */

/** The assigned estate and Division, when the Home source has supplied them (loaded or cached). */
export function scopeFromHome(result: HomeResult): HomeScope | undefined {
  return result.kind === 'loaded' || result.kind === 'cached' ? result.summary.scope : undefined;
}

/**
 * The "unsent records" figure WITH its provenance (BUG-02). It is taken ONLY from the Home counters the source supplied
 * (drafts + records waiting to sync + records that failed to sync). No local storage or sync queue is read: whether the
 * number describes real records depends entirely on the source, so the screens must say what kind of number it is.
 *
 * - `unavailable`: the app does not know (loading, no source, or an error). It is NOT zero. Screens say "Not available", or
 *   leave the line out.
 * - `count`: a number a source supplied.
 *   - `count: 0` is a real, known zero, and only appears when a source answered with zeros.
 *   - `sample: true`: the development sample; the number is made up.
 *   - `cachedAt`: the source answered with SAVED data (last refreshed as it supplied the text); the number may be outdated.
 */
export type UnsentCount =
  | { kind: 'unavailable' }
  | { kind: 'count'; count: number; sample: boolean; cachedAt?: string };

/** This is only a figure for the screen to show; nothing here reads, writes or deletes any record. */
export function unsentFromHome(result: HomeResult): UnsentCount {
  if (result.kind !== 'loaded' && result.kind !== 'cached') {
    return { kind: 'unavailable' };
  }
  const { drafts, pendingSync, failed } = result.summary.counters;
  return {
    kind: 'count',
    count: drafts + pendingSync + failed,
    sample: result.summary.sample === true,
    ...(result.kind === 'cached' ? { cachedAt: result.lastRefreshed } : {}),
  };
}
