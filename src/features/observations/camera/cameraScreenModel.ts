import { isCameraAccessOff } from './cameraPermission';
import type { DeviceCapabilities } from '../../../services/camera/cameraAdapterTypes';
import { ZOOM_LEVELS } from './cameraSettings';
import type { ZoomLevel } from './cameraSettings';
import type { CameraPhase, CameraScreenState } from './cameraState';

/**
 * What the camera screen shows for a state (Camera module, phase C4). PURE: no native import, no UI.
 * It turns the C1 phase and the device capabilities into the decisions the screen needs, so the rules
 * live in one tested place and the components only draw.
 *
 * Decisions this encodes (approved 2026-11-20):
 * - D-C3: while preparing, the controls stay disabled; "no camera" and start timeouts end in the
 *   "Camera unavailable" view with Try again;
 * - D-C4: flash is shown ONLY when the device has a flash (hidden otherwise);
 * - D-C5: zoom levels the device cannot reach are DISABLED, not hidden, derived from the real
 *   capabilities.
 */

/** Which full view the screen shows. */
export type CameraView = 'camera' | 'accessOff' | 'unavailable' | 'saveFailed';

export function viewForState(phase: CameraPhase, state: CameraScreenState): CameraView {
  switch (phase) {
    case 'needsPermission':
      // The first time, the system prompt is shown by the screen itself, and the camera view stays up
      // (preparing). Only after a refusal does the worker see "Camera access is off".
      return state.permission !== null && isCameraAccessOff(state.permission) ? 'accessOff' : 'camera';
    case 'permissionBlocked':
      return 'accessOff';
    case 'noDevice':
    case 'error':
      return 'unavailable';
    case 'captureFailed':
      return 'saveFailed';
    default:
      return 'camera';
  }
}

/** The native preview is mounted only while the camera view is shown AND the permission is granted. */
export function shouldMountPreview(phase: CameraPhase, state: CameraScreenState): boolean {
  return viewForState(phase, state) === 'camera' && state.permission?.kind === 'granted';
}

/** The "Preparing camera..." overlay: shown while the camera view is up and the camera is not ready yet. */
export function showPreparing(phase: CameraPhase, state: CameraScreenState): boolean {
  return viewForState(phase, state) === 'camera' && (phase === 'preparing' || phase === 'needsPermission');
}

/** Controls (flash, HD, Blur, leaf guide, zoom) work only when the camera is ready. */
export function controlsEnabled(phase: CameraPhase): boolean {
  return phase === 'ready';
}

/** The shutter works only when the camera is ready AND a capture handler exists (capture itself is phase C5). */
export function shutterEnabled(phase: CameraPhase, hasCaptureHandler: boolean): boolean {
  return phase === 'ready' && hasCaptureHandler;
}

export interface FlashControlState {
  visible: boolean;
  enabled: boolean;
}

/**
 * D-C4: no flash hardware means no flash control. While the capabilities are not known yet the control
 * is drawn disabled (so the row does not jump) and is hidden as soon as the device says it has no flash.
 */
export function flashControlState(capabilities: DeviceCapabilities | null, phase: CameraPhase): FlashControlState {
  if (capabilities !== null && !capabilities.hasFlash) {
    return { visible: false, enabled: false };
  }
  return { visible: true, enabled: capabilities !== null && controlsEnabled(phase) };
}

export interface ZoomOption {
  level: ZoomLevel;
  enabled: boolean;
  selected: boolean;
}

/**
 * D-C5: all three Figma levels are always listed; the ones the device cannot reach (`reachable` comes from
 * `selectableZoomLevels(capabilities)`) are disabled, and every level is disabled while the camera is not ready.
 */
export function zoomOptions(selected: ZoomLevel, reachable: readonly ZoomLevel[], controlsOn: boolean): ZoomOption[] {
  return ZOOM_LEVELS.map(level => ({
    level,
    enabled: controlsOn && reachable.includes(level),
    selected: level === selected,
  }));
}

/**
 * When the selected zoom is not reachable on this device, the level to fall back to: 1x if reachable,
 * otherwise the closest reachable level. With nothing reachable the selection is left as it is.
 */
export function fallbackZoom(selected: ZoomLevel, reachable: readonly ZoomLevel[]): ZoomLevel {
  if (reachable.length === 0 || reachable.includes(selected)) {
    return selected;
  }
  if (reachable.includes(1)) {
    return 1;
  }
  return [...reachable].sort((a, b) => Math.abs(Math.log(a / selected)) - Math.abs(Math.log(b / selected)))[0];
}
