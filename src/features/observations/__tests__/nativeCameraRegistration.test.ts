import { registerNativeCameraPort } from '../../../services/camera/registerNativeCameraPort';
import { getCapturePorts, setCapturePorts, unavailableCapturePorts } from '../capture/ports';
import type { CameraPort, LocationPort } from '../capture/ports';

/**
 * C6.3: the native camera port registered through the REAL capture ports, and the entry file that registers it.
 * This file is in the exempt test directory, where the capture foundation and the camera services meet.
 */
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const repo = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', ...parts), 'utf8');

const permission = (status: 'authorized' | 'denied' | 'restricted' | 'not-determined') => ({
  ok: true as const,
  value: { getInfo: () => ({ status }), request: jest.fn(async () => ({ status })) },
});

afterEach(() => setCapturePorts(null));

describe('registration through the real capture ports', () => {
  test('the registering function IS the capture ports\' setCapturePorts (compile-time) and the port is a CameraPort', () => {
    const register: Parameters<typeof registerNativeCameraPort>[0] = setCapturePorts;
    expect(registerNativeCameraPort(register)).toBe(true);
    const camera: CameraPort = getCapturePorts().camera;
    expect(camera).not.toBe(unavailableCapturePorts.camera);
  });

  test('replaces ONLY the camera port: a registered location port and the photo-check port are untouched', () => {
    const location: LocationPort = { requestLocation: async () => ({ kind: 'noFix' }) };
    setCapturePorts({ location });
    const before = getCapturePorts();
    registerNativeCameraPort(setCapturePorts);
    const after = getCapturePorts();
    expect(after.location).toBe(location);
    expect(after.photoCheck).toBe(before.photoCheck);
    expect(after.camera).not.toBe(before.camera);
  });

  test('registering twice is safe: the location port is still intact and the camera port still works', async () => {
    const location: LocationPort = { requestLocation: async () => ({ kind: 'timeout' }) };
    setCapturePorts({ location });
    registerNativeCameraPort(setCapturePorts, { loadPermission: () => permission('authorized') });
    const first = getCapturePorts().camera;
    registerNativeCameraPort(setCapturePorts, { loadPermission: () => permission('denied') });
    const second = getCapturePorts().camera;
    expect(second).not.toBe(first);
    expect(getCapturePorts().location).toBe(location);
    await expect(second.checkAvailability()).resolves.toEqual({ kind: 'permissionDenied' });
  });

  test('registered: availability follows the permission without prompting, and capture is unavailable', async () => {
    const authorized = permission('authorized');
    registerNativeCameraPort(setCapturePorts, { loadPermission: () => authorized });
    await expect(getCapturePorts().camera.checkAvailability()).resolves.toEqual({ kind: 'ready' });
    await expect(getCapturePorts().camera.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
    expect(authorized.value.request).not.toHaveBeenCalled();
  });

  test('NOT registered: the default port still answers unavailable for both (the unregistered state is unchanged)', async () => {
    setCapturePorts(null);
    await expect(getCapturePorts().camera.checkAvailability()).resolves.toEqual({ kind: 'unavailable' });
    await expect(getCapturePorts().camera.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
  });

  test('a registering function that fails leaves the default port in place (initialisation failure does not crash)', async () => {
    const failing = () => {
      throw new Error('registry failure');
    };
    expect(registerNativeCameraPort(failing)).toBe(false);
    await expect(getCapturePorts().camera.checkAvailability()).resolves.toEqual({ kind: 'unavailable' });
  });
});

describe('the entry file', () => {
  const index = repo('index.js');
  const position = (needle: string) => index.indexOf(needle);

  test('the existing registrations of the other session are intact: random-values first, then the location registration, once', () => {
    expect(index).toMatch(/import 'react-native-get-random-values';/);
    expect(position("import 'react-native-get-random-values';")).toBeLessThan(position("import { AppRegistry } from 'react-native';"));
    expect(index.match(/registerNativeLocationPort\(\);/g)).toHaveLength(1);
    expect(index.match(/import \{ registerNativeLocationPort \}/g)).toHaveLength(1);
  });

  test('the camera is registered ONCE, after the location registration and before the app is registered', () => {
    expect(index.match(/registerNativeCameraPort\(setCapturePorts\);/g)).toHaveLength(1);
    expect(index.match(/import \{ registerNativeCameraPort \}/g)).toHaveLength(1);
    expect(position('registerNativeCameraPort(setCapturePorts);')).toBeGreaterThan(position('registerNativeLocationPort();'));
    expect(position('registerNativeCameraPort(setCapturePorts);')).toBeLessThan(position('AppRegistry.registerComponent'));
  });

  test('the entry registers only the availability-only port: it never mentions the full adapter, the handler or the file system', () => {
    expect(index).not.toMatch(/createNativeCameraPort|cameraCaptureHandler|loadCameraFs|react-native-fs|react-native-vision-camera/);
  });

  test('registration happens in the entry file only, not in App.tsx, and the capture ports file knows nothing about it', () => {
    expect(repo('src', 'app', 'App.tsx')).not.toMatch(/registerNativeCameraPort/);
    expect(repo('src', 'features', 'observations', 'capture', 'ports.ts')).not.toMatch(/registerNativeCameraPort|NativeCameraPort/);
  });

  test('the registration file does not reference the capture foundation (the architecture guard stays unedited)', () => {
    const source = repo('src', 'services', 'camera', 'registerNativeCameraPort.ts');
    expect(/observations\/capture|\.\.\/capture\//.test(source)).toBe(false);
  });
});
