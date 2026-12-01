/**
 * @format
 * The native camera library is bundled with the app but must NOT be started at app start (Camera module,
 * phase C4). It is loaded lazily, the first time the camera screen needs it. This lives in its own file
 * because it replaces the library stand-in with a counting mock, which must not leak into other tests.
 */

// This file has no imports, so it is made a module explicitly: otherwise the `require` declaration below
// would be global and would change the typing of `require` in every other file.
export {};

declare function require(id: string): unknown;

describe('lazy loading of the native camera library', () => {
  test('importing the root navigator (and so the whole camera feature) does not load the library', () => {
    let loads = 0;
    jest.isolateModules(() => {
      jest.doMock('react-native-vision-camera', () => {
        loads += 1;
        return {};
      });
      require('../src/navigation/RootNavigator');
    });
    expect(loads).toBe(0);
  });

  test('importing the root navigator (now including the capture handler, C6.2) does not load the file-system library either', () => {
    let loads = 0;
    jest.isolateModules(() => {
      jest.doMock('@dr.pogodin/react-native-fs', () => {
        loads += 1;
        return {};
      });
      require('../src/navigation/RootNavigator');
      expect(loads).toBe(0);
      // It is loaded only when the lazy loader is first asked for the file system (the first capture).
      const loader = require('../src/services/camera/loadCameraFs') as { loadCameraFs(): unknown };
      expect(loads).toBe(0);
      loader.loadCameraFs();
      expect(loads).toBe(1);
    });
  });

  test('the library is loaded only when the preview surface or the permission API is first asked for', () => {
    let loads = 0;
    jest.isolateModules(() => {
      jest.doMock('react-native-vision-camera', () => {
        loads += 1;
        return { VisionCamera: { cameraPermissionStatus: 'authorized', requestCameraPermission: async () => true } };
      });
      const loader = require('../src/services/camera/loadCameraNative') as {
        loadCameraPermissionPort(): { ok: boolean };
      };
      expect(loads).toBe(0); // importing the loader loads nothing
      expect(loader.loadCameraPermissionPort().ok).toBe(true);
      expect(loads).toBe(1);
      loader.loadCameraPermissionPort(); // cached: no second load
      expect(loads).toBe(1);
    });
  });
});
