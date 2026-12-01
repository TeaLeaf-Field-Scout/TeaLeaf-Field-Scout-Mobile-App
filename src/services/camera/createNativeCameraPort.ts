import { deriveCameraPermission } from '../../features/observations/camera/cameraPermission';
import type { CameraPermissionPort } from './cameraAdapterTypes';
import { createCameraCaptureHandler } from './cameraCaptureHandler';
import type { CameraCaptureHandler, CameraCaptureHandlerDeps } from './cameraCaptureHandler';
import type { FlashMode } from '../../features/observations/camera/cameraSettings';
import { loadCameraPermissionPort } from './loadCameraNative';
import type { NativeLoad } from './loadCameraNative';

/**
 * The native camera port (Camera module, phase C5.5): the adapter that lets the observation capture
 * foundation's camera port be backed by the camera service layer.
 *
 * The result and port types below are STRUCTURAL copies of that foundation's camera contract, on purpose:
 * this file must not reference the foundation (an architecture guard allows only listed files to do so).
 * Compatibility is proven by a test under `observations/__tests__` that assigns the adapter to the real
 * port type, so the compiler enforces that the two stay in step.
 *
 * WHAT IT DOES
 * - `checkAvailability()` only READS the permission status; it NEVER shows the system prompt (asking is
 *   the camera screen's job). `authorized` and `not-determined` (not asked yet, not refused) are `ready`;
 *   `denied` and `restricted` are `permissionDenied`; a library that cannot load is `unavailable`.
 *   It does not prove a camera device exists (the device list only appears once a preview is mounted).
 * - `capturePhoto()` refuses with `permissionDenied` when the permission is refused, otherwise delegates
 *   to the capture handler (C5.4), which owns the pipeline, validation, staging and cleanup. Nothing of
 *   that is repeated here.
 * - A captured photo is answered as `{ id, uri }` ONLY (a `file://` URI, never an absolute path). The full
 *   metadata (size, dimensions, time, orientation, mirroring, flash) is delivered through `onPhotoCaptured`.
 * - Failure mapping: no preview mounted (`noController`) is `unavailable`, NOT `deviceUnavailable` (it does
 *   not prove the hardware is missing); a busy, cancelled, failed, invalid or unstorable capture is `failed`.
 * - It never throws. `cancel()` and `dispose()` pass through to the handler (dispose is permanent).
 *
 * NOT registered anywhere: registration (like the location port's) is a later phase.
 */
export type NativeCameraAvailability =
  | { kind: 'ready' }
  | { kind: 'unavailable' }
  | { kind: 'permissionDenied' }
  | { kind: 'deviceUnavailable' }
  | { kind: 'failed' };

export type NativeCapturePhotoResult =
  | { kind: 'captured'; photo: { id: string; uri: string } }
  | { kind: 'unavailable' }
  | { kind: 'permissionDenied' }
  | { kind: 'deviceUnavailable' }
  | { kind: 'failed' };

export interface NativeCameraPort {
  checkAvailability(): Promise<NativeCameraAvailability>;
  capturePhoto(): Promise<NativeCapturePhotoResult>;
}

export interface NativeCameraPortDeps extends CameraCaptureHandlerDeps {
  /** Use this handler instead of building one from the handler dependencies (tests, other owners). */
  handler?: CameraCaptureHandler;
  /** The permission API. Default: the lazy VisionCamera permission loader. */
  loadPermission?: () => NativeLoad<CameraPermissionPort>;
  /** The flash mode a port capture requests (the port call carries none). Default: Auto, the project default. */
  getFlash?: () => FlashMode;
}

export interface NativeCameraPortHandle {
  port: NativeCameraPort;
  /** Cancels the capture in progress, if any (the late native result is cleaned up). */
  cancel(): void;
  isBusy(): boolean;
  /** Cancels and permanently stops the adapter; later captures answer `failed`. */
  dispose(): void;
}

type PermissionReading = 'granted' | 'refused' | 'unavailable';

export function createNativeCameraPort(deps: NativeCameraPortDeps = {}): NativeCameraPortHandle {
  const { handler: injected, loadPermission = loadCameraPermissionPort, getFlash, ...handlerDeps } = deps;
  const handler = injected ?? createCameraCaptureHandler(handlerDeps);
  let disposed = false;

  /** Reads the permission WITHOUT asking. `granted` includes "not asked yet" (the camera screen asks). */
  function readPermission(): PermissionReading {
    const loaded = loadPermission();
    if (!loaded.ok) {
      return 'unavailable';
    }
    const permission = deriveCameraPermission(loaded.value.getInfo(), false);
    return permission.kind === 'blocked' ? 'refused' : 'granted';
  }

  const port: NativeCameraPort = {
    async checkAvailability() {
      try {
        const permission = readPermission();
        if (permission === 'unavailable') return { kind: 'unavailable' };
        return permission === 'refused' ? { kind: 'permissionDenied' } : { kind: 'ready' };
      } catch {
        return { kind: 'failed' };
      }
    },

    async capturePhoto() {
      try {
        if (disposed) {
          return { kind: 'failed' };
        }
        const permission = readPermission();
        if (permission === 'unavailable') return { kind: 'unavailable' };
        if (permission === 'refused') return { kind: 'permissionDenied' };

        // captureAndDeliver also hands the full metadata to `onPhotoCaptured` (and undoes the staging if that fails).
        const result = await handler.captureAndDeliver({ flash: getFlash?.() ?? 'auto' });
        switch (result.kind) {
          case 'captured':
            return { kind: 'captured', photo: { id: result.photo.id, uri: result.photo.uri } };
          case 'noController':
            return { kind: 'unavailable' };
          default:
            // busy, cancelled, captureFailed, invalidPhoto, storageFailed
            return { kind: 'failed' };
        }
      } catch {
        return { kind: 'failed' };
      }
    },
  };

  return {
    port,
    cancel() {
      handler.cancel();
    },
    isBusy: () => handler.isBusy(),
    dispose() {
      disposed = true;
      handler.dispose();
    },
  };
}
