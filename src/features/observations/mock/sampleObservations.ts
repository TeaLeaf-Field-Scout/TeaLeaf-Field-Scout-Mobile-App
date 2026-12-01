import {
  getObservationRepositories,
  setObservationRepositories,
  unavailableObservationRepositories,
} from '../repositories';
import type { ObservationRepositories } from '../repositories';
import type {
  DraftDisplay,
  ObservationDetailResult,
  ObservationDetails,
  ObservationListResult,
  ObservationSummary,
  PhotoEvidence,
  SyncQueueDisplay,
} from '../types';

/**
 * SAMPLE DATA. NOT FROM ANY SERVER OR DATABASE.
 *
 * Temporary, illustrative data so Observation screens can be shown before a real
 * source exists. Every value is made up. It is not an approved contract, not
 * production data and not a status vocabulary, it names no real estate, division
 * or worker, and every visible string says "sample". It is held in memory only:
 * nothing is saved, and there are no pictures (no `imageUri`).
 *
 * HOW IT IS KEPT OUT OF PRODUCTION
 * 1. Nothing in the app imports this file: `repositories.ts` does not, and the
 *    default repositories answer `unavailable`. A test scans `src/` to keep it
 *    that way.
 * 2. The only way to put it in use is the explicit
 *    `installSampleObservationRepositories()`, which does nothing unless
 *    `__DEV__` is true (a release bundle has it false).
 * 3. Even if repositories made here were somehow used in a release build, every
 *    one answers "unavailable" instead of data.
 */

/** What the sample repositories answer. Each is a screen design state. */
export type SampleObservationScenario = 'loaded' | 'empty' | 'cached' | 'error' | 'unavailable';

export interface SampleObservationOptions {
  /** Which design state to answer with. Default `loaded`. */
  scenario?: SampleObservationScenario;
}

const SAMPLE_REFRESHED = 'Sample time A';

function samplePhotos(prefix: string, count: number): PhotoEvidence[] {
  return Array.from({ length: count }, (_unused, index) => ({
    id: `${prefix}-photo-${index + 1}`,
    caption: `Sample photo ${index + 1}`,
    checkLabel: 'Sample check result',
    uploadLabel: 'Sample upload state',
  }));
}

/**
 * Fresh copies on every call, so nothing shared can be changed by a caller. Four
 * records, so the list looks like a list: the first two are complete, the third
 * has no review label, and the fourth has no upload label and no photos (so the
 * screen's handling of optional fields is visible too).
 */
function sampleObservations(): ObservationDetails[] {
  return [1, 2, 3, 4].map(n => ({
    id: `sample-observation-${n}`,
    title: `Sample observation ${n}`,
    meta: `Sample time ${['B', 'C', 'H', 'I'][n - 1]} · sample note`,
    statusLabel: n === 4 ? undefined : n === 3 ? 'Sample status B' : 'Sample status A',
    reviewLabel: n === 3 ? undefined : 'Sample review status',
    locationLabel: 'Sample location',
    notes: 'Sample notes. Not a real record.',
    photos: samplePhotos(`sample-observation-${n}`, n === 4 ? 0 : n),
  }));
}

function sampleDrafts(): DraftDisplay[] {
  return [1, 2].map(n => ({
    id: `sample-draft-${n}`,
    title: `Sample draft ${n}`,
    meta: 'Sample data, not a real draft',
    updatedLabel: `Sample time ${n === 1 ? 'D' : 'E'}`,
    photoCount: n,
    photos: samplePhotos(`sample-draft-${n}`, n),
  }));
}

function sampleQueue(): SyncQueueDisplay[] {
  return [1, 2].map(n => ({
    id: `sample-queue-${n}`,
    title: `Sample queued record ${n}`,
    meta: `Sample time ${n === 1 ? 'F' : 'G'}`,
    stateLabel: `Sample queue state ${n}`,
    message: n === 2 ? 'Sample explanation. Not a real error.' : undefined,
    photoCount: n,
  }));
}

function summaryOf(details: ObservationDetails): ObservationSummary {
  return {
    id: details.id,
    title: details.title,
    meta: details.meta,
    statusLabel: details.statusLabel,
    reviewLabel: details.reviewLabel,
    photoCount: details.photos.length,
  };
}

function listAnswer<T>(scenario: SampleObservationScenario, items: () => T[]): ObservationListResult<T> {
  switch (scenario) {
    case 'empty':
      return { kind: 'loaded', items: [] };
    case 'cached':
      return { kind: 'cached', items: items(), lastRefreshed: SAMPLE_REFRESHED };
    case 'error':
      return { kind: 'error' };
    case 'unavailable':
      return { kind: 'unavailable' };
    default:
      return { kind: 'loaded', items: items() };
  }
}

function detailAnswer<T extends { id: string }>(
  scenario: SampleObservationScenario,
  items: () => T[],
  id: string,
): ObservationDetailResult<T> {
  switch (scenario) {
    case 'error':
      return { kind: 'error' };
    case 'unavailable':
      return { kind: 'unavailable' };
    default: {
      const item = scenario === 'empty' ? undefined : items().find(candidate => candidate.id === id);
      if (!item) {
        return { kind: 'notFound' };
      }
      return scenario === 'cached'
        ? { kind: 'cached', item, lastRefreshed: SAMPLE_REFRESHED }
        : { kind: 'found', item };
    }
  }
}

/** Sample repositories. They answer `unavailable` outside development, whatever the scenario. */
export function createSampleObservationRepositories(options: SampleObservationOptions = {}): ObservationRepositories {
  const { scenario = 'loaded' } = options;
  // Release builds get "unavailable" instead of data, whatever was asked for.
  const effective = (): SampleObservationScenario => (__DEV__ ? scenario : 'unavailable');

  return {
    history: {
      listObservations: async () => listAnswer(effective(), () => sampleObservations().map(summaryOf)),
      getObservation: async id => detailAnswer(effective(), sampleObservations, id),
    },
    drafts: {
      listDrafts: async () => listAnswer(effective(), sampleDrafts),
      getDraft: async id => detailAnswer(effective(), sampleDrafts, id),
    },
    syncQueue: {
      listQueue: async () => listAnswer(effective(), sampleQueue),
      getQueueItem: async id => detailAnswer(effective(), sampleQueue, id),
    },
  };
}

/**
 * Registers sample repositories as the active set. A no-op unless `__DEV__` is
 * true, so a release build can never switch to sample data through it. Nothing
 * calls this yet: it is for development screens and tests.
 */
export function installSampleObservationRepositories(options: SampleObservationOptions = {}): void {
  if (!__DEV__) {
    return;
  }
  setObservationRepositories(createSampleObservationRepositories(options));
}

/** The scenarios, in the order the development preview panel offers them. */
export const SAMPLE_OBSERVATION_SCENARIOS: readonly SampleObservationScenario[] = [
  'loaded',
  'empty',
  'cached',
  'error',
  'unavailable',
];

/**
 * DEVELOPMENT PREVIEW (F2.4). The set the preview itself registered, or null.
 * In memory only: nothing is saved, and it is gone when the app restarts.
 */
let previewSet: ObservationRepositories | null = null;
let previewScenario: SampleObservationScenario = 'unavailable';

/**
 * True when every active repository is either the `unavailable` default or one
 * the preview registered itself. If anything else is registered (an approved
 * adapter, a test's own source) the preview must not replace it, because that
 * could hide or overwrite real data with sample data.
 */
function previewOwnsRegistry(): boolean {
  const active = getObservationRepositories();
  return (['history', 'drafts', 'syncQueue'] as const).every(
    key => active[key] === unavailableObservationRepositories[key] || (previewSet !== null && active[key] === previewSet[key]),
  );
}

/** True while the sample set the preview registered is still the active one (nobody replaced or reset it). */
function previewIsActive(): boolean {
  const active = getObservationRepositories();
  return previewSet !== null && (['history', 'drafts', 'syncQueue'] as const).every(key => active[key] === previewSet![key]);
}

/** Whether the preview may be used now: development only, and only while no other source is registered. */
export function isObservationPreviewAllowed(): boolean {
  return __DEV__ && previewOwnsRegistry();
}

/** The scenario the preview is showing; `unavailable` while it has installed nothing (the default). */
export function getObservationPreviewScenario(): SampleObservationScenario {
  return previewIsActive() ? previewScenario : 'unavailable';
}

/**
 * Switches the preview to a scenario and returns true, or does nothing and returns
 * false (not in development, or another source is registered).
 *
 * - `unavailable` RESTORES the original behaviour: the registry goes back to the
 *   `unavailable` defaults (`setObservationRepositories(null)`), exactly as if
 *   the preview had never been used.
 * - Any other scenario registers a fresh sample set for it.
 * The caller must make its screen ask again (the hooks read the registry at
 * request time), so no earlier answer stays on screen.
 */
export function setObservationPreviewScenario(scenario: SampleObservationScenario): boolean {
  if (!isObservationPreviewAllowed()) {
    return false;
  }
  if (scenario === 'unavailable') {
    setObservationRepositories(null);
    previewSet = null;
  } else {
    previewSet = createSampleObservationRepositories({ scenario });
    setObservationRepositories(previewSet);
  }
  previewScenario = scenario;
  return true;
}
