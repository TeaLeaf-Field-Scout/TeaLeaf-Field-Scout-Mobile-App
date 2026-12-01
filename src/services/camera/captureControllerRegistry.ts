import type { CameraCaptureController, CaptureRequest, RawCapturedFile } from './cameraAdapterTypes';

/**
 * Where the mounted preview's capture controller lives (Camera module, phase C3).
 *
 * VisionCamera can only capture while a preview is mounted, so the preview registers a controller here
 * and the rest of the app asks for a capture through `requestRawCapture`, which NEVER throws and answers
 * with a result kind (the project's port convention):
 * - `captured`: the library wrote a file (still UNVALIDATED: validation, storage and metadata are C5);
 * - `noController`: no preview is mounted, so no capture is possible;
 * - `busy`: a capture is already running (one at a time);
 * - `failed`: the library rejected the capture. `message` is for logs, never shown to the worker.
 *
 * Module-level and in memory only; `resetCaptureControllerForTests` clears it.
 */

export type RawCaptureOutcome =
  | { kind: 'captured'; file: RawCapturedFile }
  | { kind: 'noController' }
  | { kind: 'busy' }
  | { kind: 'failed'; message: string };

let controller: CameraCaptureController | null = null;
let inFlight = false;
// Counts the captures STARTED since the app began. The empty-temp-file sweep (`captureTempCleanup.ts`) reads it to be sure no
// capture started while it was listing the cache, because a capture's own temporary file is empty until it finishes.
let captureEpoch = 0;

export function setCaptureController(next: CameraCaptureController | null): void {
  controller = next;
}

export function hasCaptureController(): boolean {
  return controller !== null;
}

/** Whether a native capture is running, and how many have been started so far (see `captureEpoch`). */
export function captureActivity(): { inFlight: boolean; epoch: number } {
  return { inFlight, epoch: captureEpoch };
}

export async function requestRawCapture(request: CaptureRequest): Promise<RawCaptureOutcome> {
  const active = controller;
  if (active === null) {
    return { kind: 'noController' };
  }
  if (inFlight) {
    return { kind: 'busy' };
  }
  inFlight = true;
  captureEpoch += 1;
  try {
    const file = await active.capture(request);
    if (
      file === null ||
      typeof file !== 'object' ||
      typeof file.filePath !== 'string' ||
      typeof file.width !== 'number' ||
      typeof file.height !== 'number'
    ) {
      return { kind: 'failed', message: 'the camera returned a malformed capture result' };
    }
    return { kind: 'captured', file };
  } catch (e) {
    return { kind: 'failed', message: e instanceof Error ? e.message : String(e) };
  } finally {
    inFlight = false;
  }
}

export function resetCaptureControllerForTests(): void {
  controller = null;
  inFlight = false;
  captureEpoch = 0;
}
