// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see HomeScreen).
import { getHomeSource, setHomeSource, unavailableHomeSource } from '../../features/home/homeSource';
import type { HomeSource } from '../../features/home/homeSource';
import type { SampleHomeOptions } from '../../features/home/mock/sampleHome';
import { createSampleHomeSource } from '../../features/home/mock/sampleHome';

/**
 * The development-only switch that puts the labelled SAMPLE Home data in use.
 *
 * - A production file never imports this one. `HomeScreen` loads it with a
 *   `require` inside a `__DEV__` check, so a release bundle drops it (and with it
 *   the sample data), the same pattern as the authentication demo.
 * - It only installs when nothing else is registered, so it never replaces an
 *   approved adapter (or a source a test registered).
 * - `isHomeSampleActive` lets the screen show the "Sample data" banner for exactly
 *   as long as the sample is the active source.
 */
let installed: HomeSource | null = null;

/** Registers the sample source, unless another source is already registered. Does nothing outside development. */
export function installHomeSample(options?: SampleHomeOptions): void {
  if (!__DEV__ || getHomeSource() !== unavailableHomeSource) {
    return;
  }
  installed = createSampleHomeSource(options);
  setHomeSource(installed);
}

/** True while the sample source is the active Home source. */
export function isHomeSampleActive(): boolean {
  return installed !== null && getHomeSource() === installed;
}
