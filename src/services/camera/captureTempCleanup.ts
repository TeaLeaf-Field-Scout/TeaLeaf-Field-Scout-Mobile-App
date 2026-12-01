import { captureActivity } from './captureControllerRegistry';
import type { NativeLoad } from './loadCameraNative';
import { loadCaptureTempFs } from './loadCaptureTempFs';

/**
 * Removes the EMPTY temporary files an interrupted capture leaves behind (Camera module, C6.8 defect D1).
 *
 * WHY. `capturePhotoToFile` makes its temporary file (`cache/VisionCamera_<n>.jpg`) when the capture STARTS. When the capture is
 * aborted (the worker presses Home right after the shutter) the library rejects WITHOUT telling us the path, so the capture
 * pipeline, which cleans the path it is given, never learns about the file and a 0-byte file stays in the app cache.
 *
 * SAFETY RULES (a valid photo must never be lost, and a capture in progress must never be disturbed)
 * - It deletes ONLY a plain file in the cache folder whose name is `VisionCamera_<anything>.jpg|jpeg` AND whose size is exactly
 *   0 bytes. A real photo is never empty; the staging folder (the observation's photos) is never looked at.
 * - A capture's own temporary file is also empty until the capture finishes. So the sweep does nothing while a capture runs,
 *   and it checks again before EVERY deletion that no capture is running and that none STARTED since the cache was listed
 *   (`captureActivity().epoch`), with no await between that check and the delete call. A file made by a capture that started
 *   later is never in the listing it works from.
 * - It never throws and never reports to the worker: a file that cannot be removed is simply left for the next sweep.
 *
 * It runs after a failed or cancelled capture, when the camera hook is created, and when the app returns to the foreground.
 */
export const CAPTURE_TEMP_NAME = /^VisionCamera_[^/\\]+\.jpe?g$/i;

export interface CaptureActivityReader {
  (): { inFlight: boolean; epoch: number };
}

export interface SweepDeps {
  /** The cache file system. Default: lazy RNFS. */
  loadFs?: () => NativeLoad<import('./loadCaptureTempFs').CaptureTempFs>;
  /** Whether a capture is running / how many have started. Default: the capture registry. */
  activity?: CaptureActivityReader;
}

/** Deletes the empty capture temp files. Resolves with how many were deleted. Never rejects. */
export async function sweepEmptyCaptureTemps(deps: SweepDeps = {}): Promise<number> {
  const activity = deps.activity ?? captureActivity;
  try {
    const before = activity();
    if (before.inFlight) {
      return 0;
    }
    const loaded = (deps.loadFs ?? loadCaptureTempFs)();
    if (!loaded.ok) {
      return 0;
    }
    const fs = loaded.value;
    const entries = await fs.listDir(fs.cacheRoot);
    const candidates = entries.filter(entry => entry.isFile && entry.size === 0 && CAPTURE_TEMP_NAME.test(entry.name));
    let removed = 0;
    for (const entry of candidates) {
      const now = activity();
      if (now.inFlight || now.epoch !== before.epoch) {
        break; // a capture started: its own empty file may be among these, so leave everything for the next sweep
      }
      try {
        await fs.unlink(entry.path);
        removed += 1;
      } catch {
        // Already gone, or not removable now: nothing to do.
      }
    }
    return removed;
  } catch {
    return 0;
  }
}
