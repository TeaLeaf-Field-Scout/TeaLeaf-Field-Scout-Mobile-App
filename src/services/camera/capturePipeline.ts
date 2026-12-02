import type { CameraFs } from './cameraFs';
import type { CaptureRequest } from './cameraAdapterTypes';
import { requestRawCapture } from './captureControllerRegistry';
import type { RawCaptureOutcome } from './captureControllerRegistry';
import { loadCameraFs } from './loadCameraFs';
import type { NativeLoad } from './loadCameraNative';
import type { StagedPhotoMetadata } from './photoMetadata';
import { deleteStagedPhotoFile } from './photoFiles';
import { stagePhoto } from './photoStaging';
import type { StagingFailure } from './photoStaging';
import { validatePhotoFile } from './photoValidation';
import type { PhotoRejection } from './photoValidation';

/**
 * The capture pipeline (Camera module, phase C5.3):
 *
 *   raw capture (registry) -> validate (C5.1) -> stage (C5.2) -> metadata -> structured result
 *
 * RULES
 * - It NEVER throws; every outcome is a result kind (the project's port convention).
 * - One capture at a time (single-flight): a second call while one runs answers `busy`.
 * - Nothing is left behind on a failure: the temporary file is removed when validation or staging fails,
 *   and a photo that was already staged is removed again if the run was cancelled before it was reported.
 * - `cancel()` is for the owner going away (unmount, backgrounding). The native capture cannot be aborted,
 *   so a result that arrives LATER is cleaned up and reported as `cancelled`, never delivered.
 * - Results carry the staged photo's `file://` URI and metadata only: never an absolute path, a message
 *   from the library, a location, or a workspace / backend / observation id.
 * - It persists nothing and registers nothing: delivering the photo is the caller's job (handler, C5.4).
 */
export type CapturePipelineResult =
  | { kind: 'captured'; photo: StagedPhotoMetadata }
  | { kind: 'noController' }
  | { kind: 'busy' }
  | { kind: 'cancelled' }
  /** The native capture itself failed (nothing was written, or nothing usable). */
  | { kind: 'captureFailed' }
  /** A file exists but is not a usable photo. `tempRemoved` says whether the temporary file is gone. */
  | { kind: 'invalidPhoto'; reason: PhotoRejection | 'fsUnavailable'; tempRemoved: boolean }
  /** The photo could not be stored. `tempRemoved` says whether the temporary file is gone. */
  | { kind: 'storageFailed'; reason: StagingFailure | 'fsUnavailable' | 'unexpected'; tempRemoved: boolean };

export interface CapturePipelineDeps {
  /** Asks the mounted preview for a raw file. Default: the app-wide registry. */
  requestCapture?: (request: CaptureRequest) => Promise<RawCaptureOutcome>;
  /** The file system. Default: lazy RNFS. */
  loadFs?: () => NativeLoad<CameraFs>;
  /** A fresh photo id (file-name safe). Default: time plus random. A taken name is retried by staging. */
  newId?: () => string;
  /** Milliseconds since the epoch. Default: `Date.now`. */
  now?: () => number;
}

export interface CapturePipeline {
  capture(request: CaptureRequest): Promise<CapturePipelineResult>;
  /** Cancels the run in progress, if any: its result will be cleaned up and reported as `cancelled`. */
  cancel(): void;
  /** Whether a run is in progress (including a cancelled one still waiting for the native capture). */
  isRunning(): boolean;
}

function defaultNewId(): string {
  return `ph_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Best effort removal of the temporary file; true when it is gone. Never throws. */
async function removeTemp(fs: CameraFs | null, path: string): Promise<boolean> {
  if (fs === null) {
    return false;
  }
  try {
    if (!(await fs.exists(path))) {
      return true;
    }
    await fs.unlink(path);
    return !(await fs.exists(path));
  } catch {
    return false;
  }
}

export function createCapturePipeline(deps: CapturePipelineDeps = {}): CapturePipeline {
  const requestCapture = deps.requestCapture ?? requestRawCapture;
  const loadFs = deps.loadFs ?? loadCameraFs;
  const newId = deps.newId ?? defaultNewId;
  const now = deps.now ?? Date.now;

  let run: { cancelled: boolean } | null = null;

  async function execute(request: CaptureRequest, token: { cancelled: boolean }): Promise<CapturePipelineResult> {
    let fs: CameraFs | null = null;
    let tempPath: string | null = null;
    try {
      const raw = await requestCapture(request);
      if (raw.kind === 'noController') return { kind: 'noController' };
      if (raw.kind === 'busy') return { kind: 'busy' };
      if (raw.kind === 'failed') return { kind: 'captureFailed' };

      // The capture time is when the native capture returned, not when staging finished.
      const capturedAtMs = now();
      const file = raw.file;
      tempPath = file.filePath;

      const loaded = loadFs();
      fs = loaded.ok ? loaded.value : null;

      if (token.cancelled) {
        await removeTemp(fs, tempPath);
        return { kind: 'cancelled' };
      }
      if (fs === null) {
        return { kind: 'invalidPhoto', reason: 'fsUnavailable', tempRemoved: false };
      }

      const validation = await validatePhotoFile(fs, file);
      if (!validation.ok) {
        return { kind: 'invalidPhoto', reason: validation.reason, tempRemoved: await removeTemp(fs, tempPath) };
      }
      if (token.cancelled) {
        await removeTemp(fs, tempPath);
        return { kind: 'cancelled' };
      }

      const staged = await stagePhoto(
        { fs, newId, now: () => capturedAtMs },
        { source: file, sizeBytes: validation.sizeBytes, flash: request.flash },
      );
      if (!staged.ok) {
        // Staging already removed what it created; it reports whether the temporary file is gone.
        return { kind: 'storageFailed', reason: staged.reason, tempRemoved: staged.tempRemoved };
      }
      if (token.cancelled) {
        await deleteStagedPhotoFile(fs, staged.photo.uri);
        return { kind: 'cancelled' };
      }
      return { kind: 'captured', photo: staged.photo };
    } catch {
      // Defensive: no step above should throw, but a faulty injected dependency must not escape.
      return { kind: 'storageFailed', reason: 'unexpected', tempRemoved: tempPath === null ? true : await removeTemp(fs, tempPath) };
    }
  }

  return {
    async capture(request) {
      if (run !== null) {
        return { kind: 'busy' };
      }
      const token = { cancelled: false };
      run = token;
      try {
        return await execute(request, token);
      } finally {
        run = null;
      }
    },
    cancel() {
      if (run !== null) {
        run.cancelled = true;
      }
    },
    isRunning: () => run !== null,
  };
}
