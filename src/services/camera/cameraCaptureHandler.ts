import type { CaptureRequest } from './cameraAdapterTypes';
import { createCapturePipeline } from './capturePipeline';
import { sweepEmptyCaptureTemps } from './captureTempCleanup';
import type { CapturePipeline, CapturePipelineDeps, CapturePipelineResult } from './capturePipeline';
import { loadCameraFs } from './loadCameraFs';
import type { StagedPhotoMetadata } from './photoMetadata';
import { deleteStagedPhotoFile } from './photoFiles';

/**
 * The capture handler (Camera module, phase C5.4): the one object the camera screen's owner holds to take
 * a photo. It wraps a capture pipeline so a screen never manages the pipeline's dependencies, and it
 * adds the delivery rules the pipeline does not own:
 *
 * - `handleCapture` has exactly the shape of the C4 screen's `onCapture` prop
 *   (`(request) => Promise<boolean>`): `true` ONLY after the photo was captured, validated, staged AND
 *   accepted by the optional `onPhotoCaptured` sink; `false` for every other outcome. It never throws.
 * - The sink is called ONLY on success, with the public metadata (a `file://` URI, never an absolute path).
 *   If the sink throws, or the handler was disposed before delivery, the staged photo is removed again and
 *   the capture reports `false`, so nothing is left that nobody owns.
 * - `dispose()` is for the owner going away (unmount, backgrounding): it cancels the run in progress, so a
 *   late native result is cleaned up by the pipeline, and later captures do nothing.
 *
 * It is NOT connected to any UI here (wiring is phase C6); it registers nothing and persists nothing.
 */
export interface CameraCaptureHandlerDeps extends CapturePipelineDeps {
  /** Use this pipeline instead of building one from the dependencies above (tests, other owners). */
  pipeline?: CapturePipeline;
  /** Receives each successfully staged photo. May be async; a rejection fails the capture. */
  onPhotoCaptured?: (photo: StagedPhotoMetadata) => void | Promise<void>;
  /** Removes a staged photo by URI (default: the staging module over the SAME file system as the pipeline: `loadFs`, else lazy RNFS). */
  discardPhoto?: (uri: string) => Promise<boolean>;
  /**
   * Removes the empty temporary file a cancelled or failed native capture leaves in the cache (defect D1). Called after such a
   * capture, never during one; default: `sweepEmptyCaptureTemps`. Its result is ignored and it must not throw.
   */
  sweepTemps?: () => Promise<unknown>;
}

export interface CameraCaptureHandler {
  /** Takes a photo and answers the structured pipeline result. Never throws. */
  capture(request: CaptureRequest): Promise<CapturePipelineResult>;
  /**
   * Like `capture`, and also delivers a staged photo to the sink (removing it again if the sink fails or the
   * handler was disposed): the result is `captured` only when the photo was delivered. Never throws.
   */
  captureAndDeliver(request: CaptureRequest): Promise<CapturePipelineResult>;
  /** The C4 `onCapture` contract: true only when the photo was staged and delivered to the sink. Never throws. */
  handleCapture(request: CaptureRequest): Promise<boolean>;
  /** Cancels the capture in progress, if any. */
  cancel(): void;
  /** Whether a capture is in progress (a cancelled one still waiting for the native capture counts). */
  isBusy(): boolean;
  /** Cancels and permanently stops this handler. */
  dispose(): void;
}

export function createCameraCaptureHandler(deps: CameraCaptureHandlerDeps = {}): CameraCaptureHandler {
  const { pipeline: injected, onPhotoCaptured, discardPhoto: injectedDiscard, sweepTemps = sweepEmptyCaptureTemps, ...pipelineDeps } = deps;
  const pipeline = injected ?? createCapturePipeline(pipelineDeps);
  // The default discard uses the SAME file-system loader as the pipeline (the injected `loadFs`, else the lazy RNFS one),
  // so a staged photo is always removed from the file system it was staged in.
  const loadFs = pipelineDeps.loadFs ?? loadCameraFs;
  const discardPhoto =
    injectedDiscard ??
    (async (uri: string): Promise<boolean> => {
      const loaded = loadFs();
      return loaded.ok ? deleteStagedPhotoFile(loaded.value, uri) : false;
    });
  let disposed = false;

  async function safeDiscard(uri: string): Promise<void> {
    try {
      await discardPhoto(uri);
    } catch {
      // Best effort: an undeletable file is an orphan for the cleanup policy (C8), never an error here.
    }
  }

  // A native capture that did not produce a photo (failed, cancelled, or unusable) may have left its empty temporary file.
  // `busy` and `noController` never started a native capture. The sweep itself refuses to run while a capture is running.
  function sweepAfter(result: CapturePipelineResult): void {
    if (result.kind === 'captured' || result.kind === 'busy' || result.kind === 'noController') {
      return;
    }
    Promise.resolve()
      .then(() => sweepTemps())
      .catch(() => undefined);
  }

  async function capture(request: CaptureRequest): Promise<CapturePipelineResult> {
    const result = await captureOnce(request);
    sweepAfter(result);
    return result;
  }

  async function captureOnce(request: CaptureRequest): Promise<CapturePipelineResult> {
    if (disposed) {
      return { kind: 'cancelled' };
    }
    let result: CapturePipelineResult;
    try {
      result = await pipeline.capture(request);
    } catch {
      return { kind: 'storageFailed', reason: 'unexpected', tempRemoved: false };
    }
    if (result.kind === 'captured' && disposed) {
      // The owner went away between the pipeline finishing and delivery: nobody will take this photo.
      await safeDiscard(result.photo.uri);
      return { kind: 'cancelled' };
    }
    return result;
  }

  async function captureAndDeliver(request: CaptureRequest): Promise<CapturePipelineResult> {
    const result = await capture(request);
    if (result.kind !== 'captured') {
      return result;
    }
    try {
      await onPhotoCaptured?.(result.photo);
    } catch {
      await safeDiscard(result.photo.uri);
      return { kind: 'storageFailed', reason: 'unexpected', tempRemoved: true };
    }
    if (disposed) {
      // Disposed while the sink was running: the owner is gone, so the photo is not kept.
      await safeDiscard(result.photo.uri);
      return { kind: 'cancelled' };
    }
    return result;
  }

  return {
    capture,

    captureAndDeliver,

    async handleCapture(request) {
      return (await captureAndDeliver(request)).kind === 'captured';
    },

    cancel() {
      pipeline.cancel();
    },

    isBusy() {
      return pipeline.isRunning();
    },

    dispose() {
      disposed = true;
      pipeline.cancel();
    },
  };
}
