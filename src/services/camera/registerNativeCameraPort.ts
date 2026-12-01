import { createNativeCameraPort } from './createNativeCameraPort';
import type { NativeCameraPort, NativeCameraPortDeps } from './createNativeCameraPort';

/**
 * Registration of the native camera port (Camera module, phase C6.3), called once at app start (`index.js`).
 *
 * WHAT IS REGISTERED: an AVAILABILITY-ONLY camera port.
 * - `checkAvailability()` is the real native check (C5.5): it only READS the camera permission and never asks for
 *   it. `authorized` and "not asked yet" are `ready` (the camera screen asks), `denied` and `restricted` are
 *   `permissionDenied`, a native library that cannot load is `unavailable`, and an unexpected failure is `failed`.
 *   It does NOT prove that a camera device exists (the device list only appears once a preview is mounted).
 * - `capturePhoto()` ALWAYS answers `unavailable`, on purpose. Photos are taken ONLY on the camera screen
 *   (`CameraRoute`), which owns the capture handler and its lifecycle. Answering a capture through the port would
 *   stage a photo that no screen owns. So the port can never create a file, open the camera or ask for a permission.
 *
 * REGISTRATION RULES
 * - It receives the registering function (the capture ports' own registration function) from the entry file instead
 *   of importing it: the architecture guards allow only listed files to reference the capture foundation or to
 *   register ports, and the camera services are not among them. A structural type keeps it compiler-checked (see
 *   the registration test under `observations/__tests__`).
 * - It names only `camera`, so the location port (registered next to it) and the photo-check port are untouched.
 * - It is safely REPEATABLE: each call replaces the camera port and nothing accumulates.
 * - It NEVER throws, so a failure can never stop the app from starting; it answers whether it registered. If it did
 *   not, the default port (`unavailable` for everything) stays in place and the Photos step says so.
 * - Nothing is loaded at registration: not the camera library (it is loaded on the first availability check, as the
 *   camera screen does) and not the file-system library (only on the first capture, on the camera screen).
 */
export type RegisterCameraPort = (ports: { camera: NativeCameraPort }) => void;

/** The availability-only port (also used directly by tests). */
export function createAvailabilityOnlyCameraPort(deps: NativeCameraPortDeps = {}): NativeCameraPort {
  const { port } = createNativeCameraPort(deps);
  return {
    checkAvailability: () => port.checkAvailability(),
    capturePhoto: async () => ({ kind: 'unavailable' }),
  };
}

/** Registers the availability-only camera port through `register`. Returns whether it was registered. Never throws. */
export function registerNativeCameraPort(register: RegisterCameraPort, deps: NativeCameraPortDeps = {}): boolean {
  try {
    register({ camera: createAvailabilityOnlyCameraPort(deps) });
    return true;
  } catch {
    return false;
  }
}
