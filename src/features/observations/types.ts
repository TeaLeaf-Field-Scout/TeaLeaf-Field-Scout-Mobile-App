/**
 * Worker-side Observation UI view types (F2.1).
 *
 * These are UI VIEW types, NOT a database schema and NOT an API contract. They
 * define no DTO, endpoint, table, persistence format, tenant or company
 * hierarchy, server or database identifier, or status vocabulary. Each field
 * exists only because an approved Figma screen (page 11: Drafts, History,
 * Observation Details, Sync Center, photo evidence) needs something to show,
 * and every value is displayed exactly as the source supplied it. Nothing here
 * is validated, interpreted, mapped or invented.
 *
 * - Identifiers are OPAQUE strings: the UI only passes them back to a
 *   repository, never parses or builds them.
 * - Anything that could be a status ("Pending", "Failed", a review outcome)
 *   is a plain display label (`...Label`). The approved status vocabularies do
 *   not exist yet, so the UI must not branch, colour or choose icons from them
 *   (the Home screen's neutral status chip is the model).
 * - Times and places are already formatted for display by the source. This
 *   layer has no Date, coordinate or timezone types.
 * - Ownership: a repository only ever returns the signed-in worker's OWN
 *   records. No type carries a worker identity, so a screen cannot show another
 *   worker's data.
 *
 * Pending team approval (not decided here): the observation and sync status
 * vocabularies, the location and revision/history fields, the draft step model,
 * and every field name on the wire or in storage.
 */

/** One photo, as the photo-evidence UI shows it. */
export interface PhotoEvidence {
  /** Opaque identifier. */
  id: string;
  /** What to show under the picture, when supplied. */
  caption?: string;
  /**
   * Where the picture is shown from, exactly as supplied (a local path, a
   * remote address or anything else). The UI does not interpret it. Absent when
   * no picture is available (for example while the photo is still being added).
   */
  imageUri?: string;
  /** The automatic photo-check outcome as display text. Not a vocabulary: never mapped to a tone. */
  checkLabel?: string;
  /** The per-photo upload state as display text. Not a vocabulary. Separate from review. */
  uploadLabel?: string;
}

/** One row of the observation History list. */
export interface ObservationSummary {
  /** Opaque identifier, passed back to `getObservation` to open the details. */
  id: string;
  title: string;
  /** A second line (for example when it was captured), already formatted. */
  meta?: string;
  /** The record's upload/sync state as display text. Not a vocabulary. */
  statusLabel?: string;
  /** The review state as display text. Kept separate from `statusLabel`: Review Status is not Upload Status. */
  reviewLabel?: string;
  /** How many photos the record has, when known. */
  photoCount?: number;
}

/** The Observation Details screen. */
export interface ObservationDetails {
  id: string;
  title: string;
  meta?: string;
  statusLabel?: string;
  reviewLabel?: string;
  /** Where it was captured, already formatted for display. */
  locationLabel?: string;
  /** The worker's own notes, as written. */
  notes?: string;
  photos: readonly PhotoEvidence[];
}

/** One saved draft, as the Drafts list and Draft Details show it. */
export interface DraftDisplay {
  /** Opaque identifier, passed back to `getDraft`. */
  id: string;
  title: string;
  /** A second line, already formatted. */
  meta?: string;
  /** When it was last saved, already formatted for display. */
  updatedLabel?: string;
  photoCount?: number;
  /** Photos, when the source supplies them (Draft Details). */
  photos?: readonly PhotoEvidence[];
  /**
   * Present ONLY for a draft saved on this phone (the persistent read model, DB-2 step 9). It is what allows Resume and Discard:
   * a sample or any other source leaves it out and gets neither button. `readable` is false for a draft that cannot be opened
   * (newer version or damaged data; it is kept).
   */
  saved?: { readable: boolean; missingPhotos: number; step?: string };
}

/** One row of the Sync Center queue. */
export interface SyncQueueDisplay {
  /** Opaque identifier, passed back to `getQueueItem`. */
  id: string;
  title: string;
  meta?: string;
  /** The queue state as display text. Not a vocabulary: never mapped to a tone, icon or action. */
  stateLabel?: string;
  /** A supplied explanation (for example why an item failed), shown as is. */
  message?: string;
  photoCount?: number;
}

/**
 * What a repository answers for a list.
 *
 * - `loaded`: the list is available. An EMPTY list is a real, successful answer
 *   ("there is nothing yet"), and is NOT the same as `unavailable`.
 * - `cached`: the list is available but is saved data, with when it was last
 *   refreshed (the Figma offline-cached designs). A UI state only: nothing is
 *   stored or synced in this layer.
 * - `unavailable`: there is no data source in this build. This is the default
 *   and never means "no records". A screen must not show an empty state for it.
 * - `error`: a source exists but could not answer.
 */
export type ObservationListResult<T> =
  | { kind: 'loaded'; items: readonly T[] }
  | { kind: 'cached'; items: readonly T[]; lastRefreshed: string }
  | { kind: 'unavailable' }
  | { kind: 'error' };

/**
 * What a repository answers for one record.
 *
 * `notFound` means the source answered and has no such record for this worker
 * (an unknown id, or someone else's record, which looks the same by design).
 * It is different from `unavailable` (no source) and `error` (a source that
 * failed).
 */
export type ObservationDetailResult<T> =
  | { kind: 'found'; item: T }
  | { kind: 'cached'; item: T; lastRefreshed: string }
  | { kind: 'notFound' }
  | { kind: 'unavailable' }
  | { kind: 'error' };
