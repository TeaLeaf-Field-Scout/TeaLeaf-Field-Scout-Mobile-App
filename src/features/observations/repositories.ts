import type {
  DraftDisplay,
  ObservationDetailResult,
  ObservationDetails,
  ObservationListResult,
  ObservationSummary,
  SyncQueueDisplay,
} from './types';

/**
 * Where the Observation screens will get their data (F2.1).
 *
 * Screens (added in later phases) depend only on these interfaces. They are not a
 * backend contract: they name no endpoint, DTO, table or storage, and do no
 * network, storage or database work. A real, approved adapter replaces the
 * default later.
 *
 * READ ONLY ON PURPOSE. Saving, deleting, submitting, retrying and syncing are
 * writes whose rules (statuses, idempotency, conflict policy) are still pending
 * team approval, so no write method exists here yet.
 *
 * OWNERSHIP IS ENFORCED IN THE REPOSITORY: each answers only for the signed-in
 * worker, and takes no worker, company or scope argument. A detail method takes
 * an opaque id and nothing else, so a caller cannot ask for anyone else's data.
 */

/** The worker's own observation History and Observation Details. */
export interface ObservationHistoryRepository {
  listObservations(): Promise<ObservationListResult<ObservationSummary>>;
  getObservation(observationId: string): Promise<ObservationDetailResult<ObservationDetails>>;
}

/** The worker's own saved drafts. */
export interface DraftRepository {
  listDrafts(): Promise<ObservationListResult<DraftDisplay>>;
  getDraft(draftId: string): Promise<ObservationDetailResult<DraftDisplay>>;
}

/** The worker's own Sync Center queue. */
export interface SyncQueueRepository {
  listQueue(): Promise<ObservationListResult<SyncQueueDisplay>>;
  getQueueItem(itemId: string): Promise<ObservationDetailResult<SyncQueueDisplay>>;
}

/** The three repositories together, so a caller registers or reads them as one set. */
export interface ObservationRepositories {
  history: ObservationHistoryRepository;
  drafts: DraftRepository;
  syncQueue: SyncQueueRepository;
}

/**
 * The DEFAULT repositories. Every answer is "unavailable", in every build. They
 * contain no data, never answer "loaded with nothing" or "not found" (that would
 * claim a source looked and found no records), and never fall back to sample
 * data.
 */
export const unavailableObservationRepositories: ObservationRepositories = {
  history: {
    listObservations: async () => ({ kind: 'unavailable' }),
    getObservation: async () => ({ kind: 'unavailable' }),
  },
  drafts: {
    listDrafts: async () => ({ kind: 'unavailable' }),
    getDraft: async () => ({ kind: 'unavailable' }),
  },
  syncQueue: {
    listQueue: async () => ({ kind: 'unavailable' }),
    getQueueItem: async () => ({ kind: 'unavailable' }),
  },
};

let active: ObservationRepositories | null = null;

/**
 * The active repositories: whatever was registered with `setObservationRepositories`,
 * otherwise the `unavailable` defaults. This module does not import the sample
 * data (the sample lives under `mock/` and imports this module, never the other
 * way round), so without an explicit registration nothing can supply data.
 */
export function getObservationRepositories(): ObservationRepositories {
  return active ?? unavailableObservationRepositories;
}

/**
 * Registers repositories, or restores the `unavailable` defaults when given
 * `null`. A partial set replaces only the repositories it names; the others keep
 * their current value. Only an approved adapter, a development-only installer or
 * a test calls this.
 */
export function setObservationRepositories(next: Partial<ObservationRepositories> | null): void {
  active = next === null ? null : { ...getObservationRepositories(), ...next };
}
