import { createNativePhotoCheckPort } from './createNativePhotoCheckPort';
import type { NativePhotoCheckPort, NativePhotoCheckPortDeps } from './createNativePhotoCheckPort';

/**
 * Registration of the native photo-check port (Camera module, Step 3, Image Quality Check, phase 2), called once at app
 * start (`index.js`), next to the camera port.
 *
 * - It receives the registering function (the capture ports' own registration function) from the entry file instead of
 *   importing it, exactly like `registerNativeCameraPort`: the architecture guards allow only listed files to reference
 *   the capture foundation or to register ports.
 * - It names only `photoCheck`, so the location and camera ports are untouched.
 * - It is safely REPEATABLE and NEVER throws: it answers whether it registered. If it did not, the default port (answers
 *   `unavailable` for everything) stays in place.
 * - Nothing is loaded at registration: neither the image library nor the file-system library (only on the first check).
 */
export type RegisterPhotoCheckPort = (ports: { photoCheck: NativePhotoCheckPort }) => void;

/** Registers the photo-check port through `register`. Returns whether it was registered. Never throws. */
export function registerNativePhotoCheckPort(register: RegisterPhotoCheckPort, deps: NativePhotoCheckPortDeps = {}): boolean {
  try {
    register({ photoCheck: createNativePhotoCheckPort(deps) });
    return true;
  } catch {
    return false;
  }
}
