/**
 * Worker-side Home (dashboard) view types (D2).
 *
 * These are UI VIEW types, NOT a backend contract. They define no DTO, endpoint,
 * schema, status vocabulary or lifecycle rule. Each field exists only because the
 * approved Home design (Figma page 11, section 02) shows it, and every value is
 * displayed exactly as the source supplied it. Nothing here is validated,
 * interpreted, mapped or invented.
 *
 * Ownership: a source only ever returns the signed-in worker's OWN Home data. No
 * type carries a worker identity, so a screen cannot show another worker's data.
 */

/**
 * The worker's assigned scope, as the Scope Summary shows it. The Division is
 * READ-ONLY: it is displayed, never chosen or changed here. Strings are shown as
 * supplied (identifiers and codes are reference values the app must not invent).
 */
export interface HomeScope {
  /** The Estate, as supplied. */
  estate: string;
  /** The assigned Division, as supplied. */
  division: string;
  /** When the scope was last verified, already formatted for display (for example "08:12"). Optional. */
  lastVerified?: string;
}

/** The three local counters of the Home design (Drafts, Pending sync, Failed). */
export interface HomeCounters {
  drafts: number;
  pendingSync: number;
  failed: number;
}

/**
 * One row of "Recent on this device". Shown as text exactly as supplied.
 * `statusLabel` is OPAQUE: it is displayed and never interpreted, compared or
 * mapped, because no upload-status vocabulary is approved for this layer. When it
 * is absent no status is shown.
 */
export interface HomeRecentRecord {
  /** Opaque identifier, for a later route parameter. */
  id: string;
  /** The row title (Figma: "OBS-003"). */
  title: string;
  /** The row detail line (Figma: "Today 08:41 · ..."). */
  meta?: string;
  statusLabel?: string;
}

/** Everything the Home design shows, for the signed-in worker. */
export interface HomeSummary {
  scope: HomeScope;
  counters: HomeCounters;
  /** Recent records, newest first as supplied. An empty list is the Home "Empty" design state. */
  recent: HomeRecentRecord[];
  /**
   * `true` ONLY on the development sample source: every number and record in this summary is made up. It travels
   * with the data so every screen that shows a count from it can say so (BUG-02). A real source never sets it.
   */
  sample?: boolean;
}

/**
 * What a source can answer. `loading` is not here: it is the hook's own state
 * while a request is pending.
 *
 * - `loaded`: the summary is available.
 * - `cached`: the summary is available but is saved data, with when it was last
 *   refreshed (Figma "Offline, cached" shows "Showing saved data"). A UI state
 *   only: nothing is stored or synced in this layer.
 * - `unavailable`: there is no Home data source in this build. This is the
 *   release default and never returns sample or invented data.
 * - `error`: a source exists but could not answer (Figma "Home / Error").
 */
export type HomeSourceResult =
  | { kind: 'loaded'; summary: HomeSummary }
  | { kind: 'cached'; summary: HomeSummary; lastRefreshed: string }
  | { kind: 'unavailable' }
  | { kind: 'error' };

/** What `useHomeSummary` reports: the source's answer, or `loading` while it is pending. */
export type HomeResult = { kind: 'loading' } | HomeSourceResult;
