import { createNativeCameraPort } from '../../../services/camera/createNativeCameraPort';
import type { CameraAvailability, CameraPort, CapturedPhoto, CapturePhotoResult } from '../capture/ports';

/**
 * Conformance of the native camera adapter (Camera module, C5.5) to the observation capture foundation's
 * CameraPort. The adapter defines its port types structurally (an architecture guard keeps the foundation
 * out of the camera services), so THIS file, in the exempt test directory, is where the real types meet:
 * the assignments below are checked by tsc, and the behaviour is checked at run time.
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
  value: { getInfo: () => ({ status }), request: async () => ({ status }) },
});

describe('native camera port conformance', () => {
  test('the adapter IS a CameraPort (compile-time), and its photo is a CapturedPhoto', async () => {
    const { port } = createNativeCameraPort({ loadPermission: () => permission('authorized'), requestCapture: async () => ({ kind: 'noController' }) });
    const asPort: CameraPort = port;
    const availability: CameraAvailability = await asPort.checkAvailability();
    const result: CapturePhotoResult = await asPort.capturePhoto();
    expect(availability.kind).toBe('ready');
    expect(result.kind).toBe('unavailable');
    const photo: CapturedPhoto = { id: 'a', uri: 'file:///x/a.jpg' };
    const captured: CapturePhotoResult = { kind: 'captured', photo };
    expect(captured.kind).toBe('captured');
  });

  test('every result the adapter can answer is a kind the foundation defines', async () => {
    const known = ['ready', 'unavailable', 'permissionDenied', 'deviceUnavailable', 'failed', 'captured'];
    for (const status of ['authorized', 'denied', 'restricted', 'not-determined'] as const) {
      const { port } = createNativeCameraPort({ loadPermission: () => permission(status), requestCapture: async () => ({ kind: 'failed', message: 'x' }) });
      expect(known).toContain((await port.checkAvailability()).kind);
      expect(known).toContain((await port.capturePhoto()).kind);
    }
  });

  test('permission outcomes match the approved mapping', async () => {
    const kinds = async (status: Parameters<typeof permission>[0]) => {
      const { port } = createNativeCameraPort({ loadPermission: () => permission(status), requestCapture: async () => ({ kind: 'noController' }) });
      return [(await port.checkAvailability()).kind, (await port.capturePhoto()).kind];
    };
    await expect(kinds('authorized')).resolves.toEqual(['ready', 'unavailable']);
    await expect(kinds('not-determined')).resolves.toEqual(['ready', 'unavailable']);
    await expect(kinds('denied')).resolves.toEqual(['permissionDenied', 'permissionDenied']);
    await expect(kinds('restricted')).resolves.toEqual(['permissionDenied', 'permissionDenied']);
  });

  test('the FULL adapter is never registered directly: the entry registers only the availability-only port (C6.3), and the foundation is untouched', () => {
    expect(repo('index.js')).not.toMatch(/createNativeCameraPort/);
    expect(repo('src', 'app', 'App.tsx')).not.toMatch(/createNativeCameraPort/);
    expect(repo('src', 'features', 'observations', 'capture', 'ports.ts')).not.toMatch(/createNativeCameraPort|NativeCameraPort/);
  });

  test('the adapter file does not reference the capture foundation (the architecture guard stays unedited)', () => {
    const source = repo('src', 'services', 'camera', 'createNativeCameraPort.ts');
    expect(/observations\/capture|\.\.\/capture\//.test(source)).toBe(false);
  });
});
