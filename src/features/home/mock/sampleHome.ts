import { setHomeSource } from '../homeSource';
import type { HomeSource } from '../homeSource';
import type { HomeSourceResult, HomeSummary } from '../types';

/**
 * SAMPLE DATA. NOT FROM ANY SERVER OR DATABASE.
 *
 * Temporary, illustrative data so the Home screen can be shown before a real
 * source exists. Every value is made up. It is not an approved contract, not
 * production data and not a status vocabulary, and it names no real estate,
 * division or record. Every visible string says "sample".
 *
 * HOW IT IS KEPT OUT OF PRODUCTION
 * 1. Nothing in the app imports this file: `homeSource.ts` does not, and the
 *    default source is `unavailable`. A test scans `src/` to keep it that way.
 * 2. The only way to put it in use is the explicit `installSampleHomeSource()`,
 *    which does nothing unless `__DEV__` is true (a release bundle has it false).
 * 3. Even if a source made here were somehow used in a release build, it answers
 *    "unavailable" instead of data.
 */

/** What the sample source answers. Each is a Home design state. */
export type SampleHomeScenario = 'loaded' | 'empty' | 'cached' | 'error' | 'unavailable';

/** A fresh sample summary each call, so nothing shared can be changed by a caller. */
export function createSampleHomeSummary(): HomeSummary {
  return {
    sample: true,
    scope: {
      estate: 'Sample estate E-1',
      division: 'Sample division D-1',
      lastVerified: 'Sample time A',
    },
    // The counts match the numbers drawn in the Figma Home Default frame.
    counters: { drafts: 2, pendingSync: 3, failed: 1 },
    recent: [
      { id: 'sample-record-1', title: 'Sample record 1', meta: 'Sample time B · sample note', statusLabel: 'Sample status A' },
      { id: 'sample-record-2', title: 'Sample record 2', meta: 'Sample time C · sample note', statusLabel: 'Sample status B' },
      { id: 'sample-record-3', title: 'Sample record 3', meta: 'Sample time D · sample note', statusLabel: 'Sample status C' },
    ],
  };
}

/** The sample summary for the Figma "Empty" design state: the scope and zero counters, no records. */
export function createEmptySampleHomeSummary(): HomeSummary {
  const summary = createSampleHomeSummary();
  return { sample: true, scope: summary.scope, counters: { drafts: 0, pendingSync: 0, failed: 0 }, recent: [] };
}

export interface SampleHomeOptions {
  /** Which Home design state to answer with. Default `loaded`. */
  scenario?: SampleHomeScenario;
  /** An artificial wait, so the loading state can be seen. Default none. */
  delayMs?: number;
}

/** A sample source. It answers `unavailable` outside development, whatever the scenario. */
export function createSampleHomeSource(options: SampleHomeOptions = {}): HomeSource {
  const { scenario = 'loaded', delayMs } = options;
  const wait = () =>
    delayMs ? new Promise<void>(resolve => setTimeout(resolve, delayMs)) : Promise.resolve();

  return {
    async getHomeSummary(): Promise<HomeSourceResult> {
      await wait();
      if (!__DEV__) {
        return { kind: 'unavailable' };
      }
      switch (scenario) {
        case 'empty':
          return { kind: 'loaded', summary: createEmptySampleHomeSummary() };
        case 'cached':
          return { kind: 'cached', summary: createSampleHomeSummary(), lastRefreshed: 'Sample time A' };
        case 'error':
          return { kind: 'error' };
        case 'unavailable':
          return { kind: 'unavailable' };
        default:
          return { kind: 'loaded', summary: createSampleHomeSummary() };
      }
    },
  };
}

/**
 * Registers a sample source as the active Home source. A no-op unless `__DEV__`
 * is true, so a release build can never switch to sample data through it.
 */
export function installSampleHomeSource(options: SampleHomeOptions = {}): void {
  if (!__DEV__) {
    return;
  }
  setHomeSource(createSampleHomeSource(options));
}
