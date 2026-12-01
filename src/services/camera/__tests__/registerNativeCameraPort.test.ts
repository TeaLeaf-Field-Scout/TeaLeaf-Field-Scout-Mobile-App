import type { CameraPermissionPort } from '../cameraAdapterTypes';
import type { CameraCaptureHandler } from '../cameraCaptureHandler';
import { resetCaptureControllerForTests, setCaptureController } from '../captureControllerRegistry';
import { createAvailabilityOnlyCameraPort, registerNativeCameraPort } from '../registerNativeCameraPort';
import type { RegisterCameraPort } from '../registerNativeCameraPort';
import type { LibraryPermissionStatus } from '../../../features/observations/camera/cameraPermission';

/**
 * C6.3: the registration of the native camera port is AVAILABILITY-ONLY. These tests use fakes for the permission
 * API; the registration with the REAL capture ports, the entry file and the Photos step are covered in
 * `observations/__tests__/nativeCameraRegistration.test.ts` and `__tests__/cameraRoute.test.tsx`.
 */
const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;

const permission = (status: LibraryPermissionStatus) => {
  const port: CameraPermissionPort = { getInfo: jest.fn(() => ({ status })), request: jest.fn(async () => ({ status })) };
  return port;
};
const loaderFor = (port: CameraPermissionPort) => () => ({ ok: true as const, value: port });

beforeEach(() => {
  resetCaptureControllerForTests();
  for (const value of Object.values(RNFS)) {
    if (typeof value === 'function') value.mockClear();
  }
});

describe('registerNativeCameraPort', () => {
  test('hands exactly one camera port (and nothing else) to the registering function, and says it registered', () => {
    const register = jest.fn<void, Parameters<RegisterCameraPort>>();
    expect(registerNativeCameraPort(register, { loadPermission: loaderFor(permission('authorized')) })).toBe(true);
    expect(register).toHaveBeenCalledTimes(1);
    const ports = register.mock.calls[0][0];
    expect(Object.keys(ports)).toEqual(['camera']);
    expect(Object.keys(ports.camera).sort()).toEqual(['capturePhoto', 'checkAvailability']);
  });

  test('registers WITHOUT doing anything: no permission read, no capture, no file system, no handler call', () => {
    const permissionPort = permission('authorized');
    const loadPermission = jest.fn(loaderFor(permissionPort));
    const requestCapture = jest.fn();
    const loadFs = jest.fn();
    registerNativeCameraPort(jest.fn(), { loadPermission, requestCapture, loadFs });
    expect(loadPermission).not.toHaveBeenCalled();
    expect(permissionPort.getInfo).not.toHaveBeenCalled();
    expect(permissionPort.request).not.toHaveBeenCalled();
    expect(requestCapture).not.toHaveBeenCalled();
    expect(loadFs).not.toHaveBeenCalled();
  });

  test('never throws: a registering function that throws gives false (the app still starts, the default port stays)', () => {
    const register: RegisterCameraPort = () => {
      throw new Error('registry failure');
    };
    expect(registerNativeCameraPort(register)).toBe(false);
  });

  test('is safely repeatable: every call registers a fresh, independent port and nothing accumulates', () => {
    const register = jest.fn<void, Parameters<RegisterCameraPort>>();
    expect(registerNativeCameraPort(register)).toBe(true);
    expect(registerNativeCameraPort(register)).toBe(true);
    expect(register).toHaveBeenCalledTimes(2);
    expect(register.mock.calls[0][0].camera).not.toBe(register.mock.calls[1][0].camera);
  });
});

describe('availability of the registered port', () => {
  test.each([
    ['authorized', 'ready'],
    ['not-determined', 'ready'],
    ['denied', 'permissionDenied'],
    ['restricted', 'permissionDenied'],
  ] as const)('permission %s -> %s, and the system prompt is never shown', async (status, kind) => {
    const permissionPort = permission(status);
    const port = createAvailabilityOnlyCameraPort({ loadPermission: loaderFor(permissionPort) });
    await expect(port.checkAvailability()).resolves.toEqual({ kind });
    expect(permissionPort.request).not.toHaveBeenCalled();
  });

  test('the camera library failing to load -> unavailable (initialisation failure is an answer, never a crash)', async () => {
    const port = createAvailabilityOnlyCameraPort({ loadPermission: () => ({ ok: false, error: 'native module missing' }) });
    await expect(port.checkAvailability()).resolves.toEqual({ kind: 'unavailable' });
  });

  test('a permission API that throws -> failed, never an exception', async () => {
    const port = createAvailabilityOnlyCameraPort({
      loadPermission: () => ({
        ok: true,
        value: {
          getInfo: () => {
            throw new Error('boom');
          },
          request: async () => ({ status: 'authorized' as const }),
        },
      }),
    });
    await expect(port.checkAvailability()).resolves.toEqual({ kind: 'failed' });
  });

  test('every check answers a fresh reading (a permission changed in Settings is noticed)', async () => {
    let status: LibraryPermissionStatus = 'denied';
    const port = createAvailabilityOnlyCameraPort({
      loadPermission: () => ({ ok: true, value: { getInfo: () => ({ status }), request: async () => ({ status }) } }),
    });
    await expect(port.checkAvailability()).resolves.toEqual({ kind: 'permissionDenied' });
    status = 'authorized';
    await expect(port.checkAvailability()).resolves.toEqual({ kind: 'ready' });
  });
});

describe('capture through the port is UNSUPPORTED', () => {
  test.each(['authorized', 'not-determined', 'denied', 'restricted'] as const)(
    'permission %s: capturePhoto answers unavailable and touches nothing (no permission, no camera, no files, no handler)',
    async status => {
      const permissionPort = permission(status);
      const loadPermission = jest.fn(loaderFor(permissionPort));
      const nativeCapture = jest.fn();
      setCaptureController({ capture: nativeCapture }); // even with a camera mounted, the port never uses it
      const requestCapture = jest.fn();
      const loadFs = jest.fn();
      const port = createAvailabilityOnlyCameraPort({ loadPermission, requestCapture, loadFs });

      await expect(port.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });

      expect(nativeCapture).not.toHaveBeenCalled();
      expect(requestCapture).not.toHaveBeenCalled();
      expect(loadFs).not.toHaveBeenCalled();
      expect(loadPermission).not.toHaveBeenCalled();
      expect(permissionPort.request).not.toHaveBeenCalled();
      expect(RNFS.moveFile).not.toHaveBeenCalled();
      expect(RNFS.exists).not.toHaveBeenCalled();
    },
  );

  test('repeated capture attempts keep answering unavailable and never produce a result with a photo', async () => {
    const port = createAvailabilityOnlyCameraPort({ loadPermission: loaderFor(permission('authorized')) });
    for (let i = 0; i < 3; i += 1) {
      await expect(port.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
    }
  });

  test('an injected handler is never called by the port (it cannot stage a photo nobody owns)', async () => {
    const handler: CameraCaptureHandler = {
      capture: jest.fn(),
      captureAndDeliver: jest.fn(),
      handleCapture: jest.fn(),
      cancel: jest.fn(),
      isBusy: jest.fn(() => false),
      dispose: jest.fn(),
    };
    const port = createAvailabilityOnlyCameraPort({ handler, loadPermission: loaderFor(permission('authorized')) });
    await port.capturePhoto();
    await port.checkAvailability();
    for (const fn of [handler.capture, handler.captureAndDeliver, handler.handleCapture]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });
});
