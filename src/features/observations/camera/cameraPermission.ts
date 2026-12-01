/**
 * Camera permission model (Camera module, phase C1).
 *
 * PURE: no native import, no UI, no side effects. The native adapter (a later phase) reads the
 * library's permission status and passes it here; this file only decides what that status MEANS
 * for the screen. The mapping follows the documented VisionCamera 5 semantics
 * (`specs/common-types/PermissionStatus.ts`):
 * - `not-determined`: the app may request permission right now (on iOS: never asked; on Android this
 *   can also mean "denied once, but not 'don't ask again'");
 * - `authorized`: usable;
 * - `denied`: asked before and refused; the app cannot ask again, only the device Settings can change it;
 * - `restricted`: restricted by the system (for example parental controls); it cannot be requested.
 *
 * Only the grant path of this flow has been exercised on a device so far (Integration Spike Phase F).
 * Denied, denied-once, blocked and revoked-while-running are covered by unit tests here and still
 * need a device validation (roadmap phase C11).
 */

/** The library's raw status, copied as a string union so this file needs no native import. */
export type LibraryPermissionStatus = 'not-determined' | 'authorized' | 'denied' | 'restricted';

export interface LibraryPermissionInfo {
  status: LibraryPermissionStatus;
}

/**
 * What the permission means for the screen.
 * - `granted`: the camera may be used;
 * - `askable`: the system prompt can still be shown. `requestedBefore` is true when THIS screen has
 *   already asked and the camera is still not authorized (the worker refused once), so the screen
 *   can say "Camera access is off" instead of a first-time prompt;
 * - `blocked`: only the device Settings can change it. `reason` tells the two causes apart
 *   (`denied`: the worker refused for good; `restricted`: the system forbids it).
 */
export type CameraPermissionState =
  | { kind: 'granted' }
  | { kind: 'askable'; requestedBefore: boolean }
  | { kind: 'blocked'; reason: 'denied' | 'restricted' };

const KNOWN_STATUSES: readonly string[] = ['not-determined', 'authorized', 'denied', 'restricted'];

/**
 * Maps the library status to the screen's permission state. An unknown or malformed status is
 * treated as `askable` (the safest answer: the system decides when asked, and nothing is assumed
 * granted). `requestAttempted` is whether this screen has already shown the system prompt.
 */
export function deriveCameraPermission(info: LibraryPermissionInfo | null | undefined, requestAttempted: boolean): CameraPermissionState {
  const status = info?.status;
  if (typeof status !== 'string' || !KNOWN_STATUSES.includes(status)) {
    return { kind: 'askable', requestedBefore: requestAttempted };
  }
  switch (status) {
    case 'authorized':
      return { kind: 'granted' };
    case 'denied':
      return { kind: 'blocked', reason: 'denied' };
    case 'restricted':
      return { kind: 'blocked', reason: 'restricted' };
    default:
      return { kind: 'askable', requestedBefore: requestAttempted };
  }
}

/**
 * Which actions the permission screen offers (the three Figma actions, "Camera access is off"):
 * - `allowCamera`: ask again through the system prompt. Offered only while that can work (`askable`);
 * - `openSettings`: the way out when only Settings can help. Offered whenever the camera is not granted
 *   (the Figma shows it next to Allow camera, because on Android "denied once" and "don't ask again" look
 *   alike until the system refuses to show the prompt);
 * - `saveDraftAndExit`: always offered, since the worker must be able to leave without a camera.
 *   (Saving a draft is a later phase and is pending a team decision; this only says the action belongs here.)
 */
export interface PermissionActions {
  allowCamera: boolean;
  openSettings: boolean;
  saveDraftAndExit: boolean;
}

export function permissionActions(state: CameraPermissionState): PermissionActions {
  if (state.kind === 'granted') {
    return { allowCamera: false, openSettings: false, saveDraftAndExit: false };
  }
  return {
    allowCamera: state.kind === 'askable',
    openSettings: true,
    saveDraftAndExit: true,
  };
}

/** True when the screen should tell the worker the camera access is off (not the first-time ask). */
export function isCameraAccessOff(state: CameraPermissionState): boolean {
  return state.kind === 'blocked' || (state.kind === 'askable' && state.requestedBefore);
}
