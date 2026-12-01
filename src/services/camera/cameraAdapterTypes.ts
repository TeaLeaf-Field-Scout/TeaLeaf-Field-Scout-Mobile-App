import type { AspectRatio, ZoomLevel } from '../../features/observations/camera/cameraSettings';
import type { FlashMode } from '../../features/observations/camera/cameraSettings';
import type { LibraryPermissionInfo } from '../../features/observations/camera/cameraPermission';
import type { PhotoOrientation } from './photoMetadata';

/**
 * Camera adapter contracts (Camera module, phase C3). Types and constants only: no native import, so
 * everything outside `VisionCameraSurface.tsx` and the lazy loaders stays testable without the library.
 */

/**
 * What the native photo output is asked for. PROVISIONAL: these are the values the Integration Spike
 * used on the Redmi 13C (Phase F), which produced valid 1440x1920 JPEGs. The real resolution, quality
 * and size ceiling are decision D3 and are NOT settled; nothing downstream may treat them as a rule.
 */
export interface PhotoOutputConfig {
  containerFormat: 'jpeg';
  quality: number;
  targetResolution: { width: number; height: number };
}

export const PHOTO_OUTPUT_DEFAULTS: PhotoOutputConfig = {
  containerFormat: 'jpeg',
  quality: 0.8,
  targetResolution: { width: 2048, height: 1536 },
};

/**
 * A file as the native library produced it, BEFORE any validation (validation and storage are phase C5).
 * `orientation` and `isMirrored` are what the library REPORTED (C5.3); `null` (or absent) means it did not
 * report a usable value. They are recorded only: nothing rotates, flips or otherwise processes the image.
 */
export interface RawCapturedFile {
  filePath: string;
  width: number;
  height: number;
  orientation?: PhotoOrientation | null;
  isMirrored?: boolean | null;
}

/** What one capture is asked to do. Only settings the Figma shows AND the library supports per capture. */
export interface CaptureRequest {
  flash: FlashMode;
  /** The aspect ratio selected when the shutter was pressed. Used only to check the saved photo's shape (BUG-01). */
  aspect?: AspectRatio;
}

/** The handle a mounted preview registers so a capture can be requested while it is mounted. */
export interface CameraCaptureController {
  capture(request: CaptureRequest): Promise<RawCapturedFile>;
}

/** What the active back camera can do; used to adapt the controls (roadmap D-C4, D-C5). */
export interface DeviceCapabilities {
  hasFlash: boolean;
  minZoom: number;
  maxZoom: number;
}

/** Props of the native-bound surface (`VisionCameraSurface`). The parent must pass STABLE callbacks. */
export interface CameraSurfaceProps {
  /** Whether the camera should run (see `isCameraActive`). */
  active: boolean;
  /** The requested zoom level. The surface clamps it to what the device reports. */
  zoom: ZoomLevel;
  /** The photo shape (C6.8). Undefined means the default, 4:3. Only the PHOTO OUTPUT follows it; the live preview keeps filling the screen. */
  aspect?: AspectRatio;
  /** HD on: ask the photo output for a larger target size (see `HD_LONG_EDGE`). Off by default. */
  hd?: boolean;
  photoConfig?: PhotoOutputConfig;
  onStarted: () => void;
  onStopped: () => void;
  onError: (message: string) => void;
  /** Whether a back camera device is currently known. The device list can be empty for a moment after mount. */
  onDeviceListChanged: (hasBackDevice: boolean) => void;
  /** The device's capabilities, or null when there is no back device. */
  onDeviceCapabilities?: (capabilities: DeviceCapabilities | null) => void;
  /** Registers (or, with null, removes) the capture controller. */
  registerCaptureController: (controller: CameraCaptureController | null) => void;
}

/**
 * The permission API as the app needs it, wrapped so the library never leaks into the screen.
 * `getInfo` is synchronous in the library; `request` shows the system prompt and answers with the status
 * read right after it closed.
 */
export interface CameraPermissionPort {
  getInfo(): LibraryPermissionInfo;
  request(): Promise<LibraryPermissionInfo>;
}
