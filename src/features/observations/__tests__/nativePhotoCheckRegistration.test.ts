/**
 * @format
 *
 * Step 3, Image Quality Check, phase 2: the native photo-check port is registered through the capture foundation's own
 * registration function (handed in by the entry file), touches only the `photoCheck` port, and the compiler checks that
 * the adapter's structural types match the foundation's. Lives here (not under the camera services) because the
 * architecture guards allow only listed files to reference the capture foundation.
 */
import { createNativePhotoCheckPort } from '../../../services/camera/createNativePhotoCheckPort';
import { registerNativePhotoCheckPort } from '../../../services/camera/registerNativePhotoCheckPort';
import type { RegisterPhotoCheckPort } from '../../../services/camera/registerNativePhotoCheckPort';
import { getCapturePorts, setCapturePorts } from '../capture/ports';
import type { PhotoCheckPort } from '../capture/ports';

afterEach(() => setCapturePorts(null));

describe('registering the native photo check port', () => {
  test('the capture foundation\'s registration function is accepted as typed (compile-time check)', () => {
    const register: RegisterPhotoCheckPort = setCapturePorts;
    expect(typeof register).toBe('function');
  });

  test('the adapter is assignable to the foundation\'s PhotoCheckPort (compile-time check)', () => {
    const port: PhotoCheckPort = createNativePhotoCheckPort();
    expect(typeof port.checkPhoto).toBe('function');
  });

  test('registers only photoCheck: the location and camera ports are untouched', () => {
    const before = getCapturePorts();
    expect(registerNativePhotoCheckPort(setCapturePorts)).toBe(true);
    const after = getCapturePorts();
    expect(after.photoCheck).not.toBe(before.photoCheck);
    expect(after.location).toBe(before.location);
    expect(after.camera).toBe(before.camera);
  });

  test('is repeatable, and restoring the defaults removes it', () => {
    registerNativePhotoCheckPort(setCapturePorts);
    const first = getCapturePorts().photoCheck;
    registerNativePhotoCheckPort(setCapturePorts);
    expect(getCapturePorts().photoCheck).not.toBe(first);
    setCapturePorts(null);
    return expect(getCapturePorts().photoCheck.checkPhoto('a', 'ref')).resolves.toEqual({ kind: 'unavailable' });
  });
});
