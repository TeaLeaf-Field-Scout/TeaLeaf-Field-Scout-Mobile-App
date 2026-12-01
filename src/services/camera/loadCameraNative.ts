import type React from 'react';
import type { LibraryPermissionStatus } from '../../features/observations/camera/cameraPermission';
import type { CameraPermissionPort, CameraSurfaceProps } from './cameraAdapterTypes';

/**
 * Lazy loaders for the native camera library (Camera module, phase C3).
 *
 * Importing `react-native-vision-camera` creates its native module at import time. If that fails (a build
 * without the library, a native crash on load is a different matter and cannot be caught), the failure
 * must reach ONE screen as "camera unavailable", never break the app at start-up. So the library is only
 * `require`d here, on first use, inside try/catch, and the answer is cached for the life of the app.
 * The Integration Spike used the same pattern for op-sqlite.
 *
 * Each loader answers `{ ok: true, value }` or `{ ok: false, error }` and never throws.
 */
export type NativeLoad<T> = { ok: true; value: T } | { ok: false; error: string };

type SurfaceComponent = React.ComponentType<CameraSurfaceProps>;

let surface: NativeLoad<SurfaceComponent> | null = null;
let permission: NativeLoad<CameraPermissionPort> | null = null;

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The native-bound preview surface, loaded once. */
export function loadCameraSurface(): NativeLoad<SurfaceComponent> {
  if (surface === null) {
    try {
      const loaded = require('./VisionCameraSurface') as { default: SurfaceComponent };
      surface = { ok: true, value: loaded.default };
    } catch (error) {
      surface = { ok: false, error: describe(error) };
    }
  }
  return surface;
}

/**
 * The permission API, loaded once. `getInfo` reads the status the library reports right now;
 * `request` shows the system prompt (only when the status allows it) and answers with the status read after it.
 */
export function loadCameraPermissionPort(): NativeLoad<CameraPermissionPort> {
  if (permission === null) {
    try {
      const { VisionCamera } = require('react-native-vision-camera') as typeof import('react-native-vision-camera');
      const read = (): { status: LibraryPermissionStatus } => ({ status: VisionCamera.cameraPermissionStatus });
      permission = {
        ok: true,
        value: {
          getInfo: read,
          request: async () => {
            await VisionCamera.requestCameraPermission();
            return read();
          },
        },
      };
    } catch (error) {
      permission = { ok: false, error: describe(error) };
    }
  }
  return permission;
}

/** Tests only: forget the cached results so a test can load again with a different mock. */
export function resetCameraNativeLoadersForTests(): void {
  surface = null;
  permission = null;
}
