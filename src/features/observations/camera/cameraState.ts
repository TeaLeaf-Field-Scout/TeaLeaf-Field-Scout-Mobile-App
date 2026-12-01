import { deriveCameraPermission } from './cameraPermission';
import type { CameraPermissionState, LibraryPermissionInfo } from './cameraPermission';
import { defaultCameraSettings, isZoomLevel, nextAspectRatio, nextFlashMode } from './cameraSettings';
import type { CameraSettings, CaptureMode, ZoomLevel } from './cameraSettings';

/**
 * Camera screen state (Camera module, phase C1). PURE and deterministic: no native import, no timers,
 * no clock, no ids. Callers (the screen, the adapter) feed it FACTS; it never calls anything.
 *
 * FACTS, NOT PHASES. The state stores what is known (permission, device list, preview, capture) and
 * the screen's PHASE is DERIVED from those facts (`derivePhase`), so an impossible combination (for
 * example "ready" without a permission) cannot be represented. The camera is separate from the
 * photos: nothing here holds, adds or removes a photo (the capture session does that), so a camera
 * problem can never lose a photo.
 *
 * PHASES (what the screen shows):
 * - `preparing`: permission not known yet, or granted but the device list / preview has not come up
 *   (the Figma has NO frame for this state; decision D-C3, 2026-11-20, defines it: a dark, token-based
 *   preview area with a spinner and "Preparing camera...", controls disabled until ready);
 * - `needsPermission`: the system prompt can still be shown;
 * - `permissionBlocked`: only the device Settings can change it;
 * - `noDevice`: permission granted but no back camera appeared within the wait the CALLER measured;
 * - `error`: the preview reported an error ("Camera unavailable" + Try again);
 * - `ready`: the preview is running and the shutter can be used;
 * - `capturing`: one capture is in flight (the shutter is locked);
 * - `captureFailed`: the last capture/validation/store attempt failed ("Photo couldn't be saved").
 *
 * The device list can be briefly empty while VisionCamera loads it (found in the Integration Spike
 * Phase F: reporting an error at once made the first scenario fail before any camera was opened).
 * So "no device yet" is `unknown` until the caller says the wait expired (`deviceWaitExpired`).
 * `CAMERA_DEVICE_WAIT_MS` is the grace the spike verified works on the Redmi 13C; it is an
 * engineering value, not a business rule, and it is not enforced here (the caller owns the timer).
 */
export const CAMERA_DEVICE_WAIT_MS = 5000;

export type DeviceStatus = 'unknown' | 'present' | 'absent';
export type PreviewStatus = 'stopped' | 'started' | 'error';
export type CaptureStatus = 'idle' | 'busy' | 'failed';

export type CameraPhase =
  | 'preparing'
  | 'needsPermission'
  | 'permissionBlocked'
  | 'noDevice'
  | 'ready'
  | 'capturing'
  | 'captureFailed'
  | 'error';

export interface CameraScreenState {
  mode: CaptureMode;
  /** The latest permission meaning, or null until the first status arrives. */
  permission: CameraPermissionState | null;
  /** True once this screen has shown the system prompt (the worker may then have refused). */
  requestAttempted: boolean;
  /** True while the system prompt is open. */
  requestInFlight: boolean;
  device: DeviceStatus;
  preview: PreviewStatus;
  /** The last preview error text (for logs; the worker sees a plain message, never this). */
  previewError: string | null;
  capture: CaptureStatus;
  /** Whether the app is in the foreground. The camera is only active in the foreground. */
  foreground: boolean;
  settings: CameraSettings;
}

export type CameraAction =
  | { type: 'permissionStatus'; info: LibraryPermissionInfo }
  | { type: 'permissionRequestStarted' }
  /** The system prompt closed; `info` is the status read right after it (so a refusal is re-derived at once). */
  | { type: 'permissionRequestFinished'; info: LibraryPermissionInfo }
  | { type: 'deviceListChanged'; hasBackDevice: boolean }
  | { type: 'deviceWaitExpired' }
  | { type: 'previewStarted' }
  | { type: 'previewStopped' }
  | { type: 'previewError'; message: string }
  | { type: 'retry' }
  | { type: 'foregroundChanged'; foreground: boolean }
  | { type: 'captureStarted' }
  | { type: 'captureSucceeded' }
  | { type: 'captureFailed' }
  | { type: 'captureFailureDismissed' }
  | { type: 'flashToggled' }
  | { type: 'aspectToggled' }
  | { type: 'hdToggled' }
  | { type: 'blurToggled' }
  | { type: 'leafGuideToggled' }
  | { type: 'zoomSelected'; zoom: ZoomLevel };

export function initialCameraState(mode: CaptureMode, foreground = true): CameraScreenState {
  return {
    mode,
    permission: null,
    requestAttempted: false,
    requestInFlight: false,
    device: 'unknown',
    preview: 'stopped',
    previewError: null,
    capture: 'idle',
    foreground,
    settings: defaultCameraSettings(mode),
  };
}

/** The screen phase, derived from the facts (priority order matters). */
export function derivePhase(state: CameraScreenState): CameraPhase {
  const permission = state.permission;
  if (permission === null) {
    return 'preparing';
  }
  if (permission.kind === 'askable') {
    return 'needsPermission';
  }
  if (permission.kind === 'blocked') {
    return 'permissionBlocked';
  }
  // Permission is granted from here on.
  if (state.preview === 'error') {
    return 'error';
  }
  if (state.device === 'absent') {
    return 'noDevice';
  }
  if (state.capture === 'failed') {
    return 'captureFailed';
  }
  if (state.capture === 'busy') {
    return 'capturing';
  }
  if (state.preview === 'started') {
    return 'ready';
  }
  return 'preparing';
}

const granted = (state: CameraScreenState): boolean => state.permission?.kind === 'granted';

/** Facts that only make sense while the camera can run; cleared when it cannot. */
const NOT_RUNNING = { preview: 'stopped', previewError: null, capture: 'idle' } as const;

/**
 * Applies one fact. Returns the SAME object when the action changes nothing (so subscribers can skip
 * re-rendering), and ignores facts that cannot apply (a preview event without a permission, a capture
 * start while not ready) instead of throwing.
 */
export function reduceCamera(state: CameraScreenState, action: CameraAction): CameraScreenState {
  switch (action.type) {
    case 'permissionStatus': {
      const permission = deriveCameraPermission(action.info, state.requestAttempted);
      const same =
        state.permission !== null &&
        state.permission.kind === permission.kind &&
        JSON.stringify(state.permission) === JSON.stringify(permission);
      // Losing the permission while running (revoked in Settings) stops the camera facts.
      const running = permission.kind === 'granted';
      if (same && (running || state.preview === 'stopped')) {
        return state;
      }
      return running ? { ...state, permission } : { ...state, permission, ...NOT_RUNNING };
    }

    case 'permissionRequestStarted':
      return state.requestInFlight ? state : { ...state, requestInFlight: true, requestAttempted: true };

    case 'permissionRequestFinished':
      // Ignore a finish with no request in flight; otherwise close the request and re-derive the permission.
      return state.requestInFlight
        ? reduceCamera({ ...state, requestInFlight: false }, { type: 'permissionStatus', info: action.info })
        : state;

    case 'deviceListChanged': {
      const device: DeviceStatus = action.hasBackDevice ? 'present' : state.device === 'absent' ? 'absent' : 'unknown';
      return device === state.device ? state : { ...state, device };
    }

    case 'deviceWaitExpired':
      // Only an unanswered wait becomes "no device"; a device that already appeared stays present.
      return state.device === 'unknown' && granted(state) ? { ...state, device: 'absent' } : state;

    case 'previewStarted':
      if (!granted(state) || state.preview === 'started') {
        return state;
      }
      // A preview that started proves a back camera exists. (After `retry` the device fact is reset to
      // "unknown" but the surface does not re-report an unchanged device list, so without this the device
      // wait could later declare "no device" while the camera is running.)
      return { ...state, preview: 'started', previewError: null, device: 'present' };

    case 'previewStopped':
      // A stop is not an error (backgrounding, unmounting). An error stays an error until `retry`.
      return state.preview === 'started' ? { ...state, preview: 'stopped' } : state;

    case 'previewError':
      if (!granted(state)) {
        return state;
      }
      return { ...state, preview: 'error', previewError: action.message, capture: 'idle' };

    case 'retry':
      // Try again after an error or a missing device: wait for the device list again.
      if (!granted(state) || (state.preview !== 'error' && state.device !== 'absent')) {
        return state;
      }
      return { ...state, preview: 'stopped', previewError: null, device: 'unknown', capture: 'idle' };

    case 'foregroundChanged':
      if (state.foreground === action.foreground) {
        return state;
      }
      // Going to the background stops the camera and abandons the shutter lock: the photo result, if one
      // arrives later, is handled by the capture pipeline, not by this state.
      return action.foreground
        ? { ...state, foreground: true }
        : { ...state, foreground: false, preview: state.preview === 'error' ? 'error' : 'stopped', capture: state.capture === 'busy' ? 'idle' : state.capture };

    case 'captureStarted':
      return derivePhase(state) === 'ready' ? { ...state, capture: 'busy' } : state;

    case 'captureSucceeded':
      return state.capture === 'busy' ? { ...state, capture: 'idle' } : state;

    case 'captureFailed':
      return state.capture === 'busy' || state.capture === 'idle' ? { ...state, capture: 'failed' } : state;

    case 'captureFailureDismissed':
      return state.capture === 'failed' ? { ...state, capture: 'idle' } : state;

    case 'flashToggled':
      return { ...state, settings: { ...state.settings, flash: nextFlashMode(state.settings.flash) } };
    case 'aspectToggled':
      return { ...state, settings: { ...state.settings, aspect: nextAspectRatio(state.settings.aspect) } };
    case 'hdToggled':
      return { ...state, settings: { ...state.settings, hd: !state.settings.hd } };
    case 'blurToggled':
      return { ...state, settings: { ...state.settings, blur: !state.settings.blur } };
    case 'leafGuideToggled':
      return { ...state, settings: { ...state.settings, leafGuide: !state.settings.leafGuide } };
    case 'zoomSelected':
      if (!isZoomLevel(action.zoom) || action.zoom === state.settings.zoom) {
        return state;
      }
      return { ...state, settings: { ...state.settings, zoom: action.zoom } };

    default:
      return state;
  }
}

/**
 * Whether the native preview should be ACTIVE. It is active only while this screen is focused, the app
 * is in the foreground, the permission is granted and the preview has not failed. (After an error the
 * camera stays off until the worker taps Try again.)
 */
export function isCameraActive(state: CameraScreenState, screenFocused: boolean): boolean {
  return screenFocused && state.foreground && granted(state) && state.preview !== 'error' && state.device !== 'absent';
}

/** The shutter works only when the camera is ready (never while preparing, capturing or failed). */
export function isShutterEnabled(state: CameraScreenState): boolean {
  return derivePhase(state) === 'ready';
}

/**
 * The Preview ("Next") button, per the Figma annotations: DISABLED until at least one photo exists, and
 * HIDDEN while one photo is being retaken ("Retaking one photo" frames show no Preview button).
 */
export type PreviewButtonState = 'hidden' | 'disabled' | 'enabled';

export function previewButtonState(photoCount: number, retaking: boolean): PreviewButtonState {
  if (retaking) {
    return 'hidden';
  }
  return photoCount > 0 ? 'enabled' : 'disabled';
}

/** The hint "Position the affected leaf inside the guide." is shown with the guide, only while the guide is on. */
export function isLeafGuideVisible(state: CameraScreenState): boolean {
  return state.settings.leafGuide;
}
