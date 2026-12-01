/**
 * C6.3: registering the native camera port loads NO native library. Own file because it replaces both libraries
 * with counting mocks, which must not leak into other tests. `jest.mock` factories run on the FIRST require of the
 * module, so a count of 0 proves nothing required it.
 */
import { createAvailabilityOnlyCameraPort, registerNativeCameraPort } from '../registerNativeCameraPort';

let mockFsLoads = 0;
let mockCameraLoads = 0;

jest.mock('@dr.pogodin/react-native-fs', () => {
  mockFsLoads += 1;
  return { DocumentDirectoryPath: '/files', exists: jest.fn(), stat: jest.fn(), read: jest.fn(), mkdir: jest.fn(), moveFile: jest.fn(), unlink: jest.fn() };
});

jest.mock('react-native-vision-camera', () => {
  mockCameraLoads += 1;
  return { VisionCamera: { cameraPermissionStatus: 'authorized', requestCameraPermission: jest.fn() } };
});

describe('lazy loading around the registration', () => {
  test('importing and registering loads neither the camera library nor the file-system library', () => {
    expect(registerNativeCameraPort(jest.fn())).toBe(true);
    expect(mockCameraLoads).toBe(0);
    expect(mockFsLoads).toBe(0);
  });

  test('a capture attempt through the port loads nothing either (it answers unavailable at once)', async () => {
    const port = createAvailabilityOnlyCameraPort();
    await expect(port.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
    expect(mockCameraLoads).toBe(0);
    expect(mockFsLoads).toBe(0);
  });

  test('the first availability check loads the camera library ONCE (as the camera screen does) and never the file system', async () => {
    const port = createAvailabilityOnlyCameraPort();
    await expect(port.checkAvailability()).resolves.toEqual({ kind: 'ready' });
    await expect(port.checkAvailability()).resolves.toEqual({ kind: 'ready' });
    expect(mockCameraLoads).toBe(1);
    expect(mockFsLoads).toBe(0);
  });
});
