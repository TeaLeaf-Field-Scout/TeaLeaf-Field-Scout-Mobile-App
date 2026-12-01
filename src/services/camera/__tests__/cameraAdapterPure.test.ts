import { PHOTO_OUTPUT_DEFAULTS } from '../cameraAdapterTypes';
import type { CameraCaptureController } from '../cameraAdapterTypes';
import { clampZoom, mapFlashForDevice } from '../cameraMapping';
import {
  hasCaptureController,
  requestRawCapture,
  resetCaptureControllerForTests,
  setCaptureController,
} from '../captureControllerRegistry';

describe('mapFlashForDevice', () => {
  test('a device with a flash passes the choice through (off stays off, auto stays auto, on stays on)', () => {
    expect(mapFlashForDevice('off', true)).toBe('off');
    expect(mapFlashForDevice('auto', true)).toBe('auto');
    expect(mapFlashForDevice('on', true)).toBe('on');
  });
  test('a device WITHOUT a flash always shoots with it off (the library throws on flashMode on)', () => {
    expect(mapFlashForDevice('on', false)).toBe('off');
    expect(mapFlashForDevice('auto', false)).toBe('off');
    expect(mapFlashForDevice('off', false)).toBe('off');
  });
});

describe('clampZoom', () => {
  test('keeps the request inside the device range', () => {
    expect(clampZoom(0.5, { minZoom: 1, maxZoom: 8 })).toBe(1);
    expect(clampZoom(2, { minZoom: 1, maxZoom: 8 })).toBe(2);
    expect(clampZoom(2, { minZoom: 0.5, maxZoom: 1.5 })).toBe(1.5);
    expect(clampZoom(1, { minZoom: 0.5, maxZoom: 10 })).toBe(1);
  });
  test('an unknown or malformed range leaves the request untouched', () => {
    expect(clampZoom(0.5, null)).toBe(0.5);
    expect(clampZoom(2, { minZoom: NaN, maxZoom: 4 })).toBe(2);
    expect(clampZoom(2, { minZoom: 3, maxZoom: 1 })).toBe(2);
    expect(clampZoom(2, { minZoom: 1, maxZoom: Infinity })).toBe(2);
  });
});

describe('photo output defaults', () => {
  test('are the provisional values proven in the Integration Spike (decision D3 is still open)', () => {
    expect(PHOTO_OUTPUT_DEFAULTS).toEqual({ containerFormat: 'jpeg', quality: 0.8, targetResolution: { width: 2048, height: 1536 } });
  });
});

describe('capture controller registry', () => {
  beforeEach(() => resetCaptureControllerForTests());

  const file = { filePath: '/cache/VisionCamera_1.jpg', width: 1440, height: 1920 };

  test('with no preview mounted a capture answers noController and never throws', async () => {
    expect(hasCaptureController()).toBe(false);
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({ kind: 'noController' });
  });

  test('a registered controller is asked with the request and its raw file is returned', async () => {
    const capture = jest.fn(async () => file);
    setCaptureController({ capture });
    expect(hasCaptureController()).toBe(true);
    await expect(requestRawCapture({ flash: 'on' })).resolves.toEqual({ kind: 'captured', file });
    expect(capture).toHaveBeenCalledWith({ flash: 'on' });
  });

  test('removing the controller (unmount) makes captures answer noController again', async () => {
    setCaptureController({ capture: async () => file });
    setCaptureController(null);
    expect(hasCaptureController()).toBe(false);
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({ kind: 'noController' });
  });

  test('a library rejection becomes failed with a message for logs, not an exception', async () => {
    setCaptureController({
      capture: async () => {
        throw new Error('CAMERA_IN_USE');
      },
    });
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({ kind: 'failed', message: 'CAMERA_IN_USE' });
    // a thrown non-Error is still reported
    setCaptureController({
      capture: async () => {
        throw 'boom';
      },
    });
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({ kind: 'failed', message: 'boom' });
  });

  test('a malformed result is a failure, never a photo', async () => {
    for (const bad of [null, undefined, {}, { filePath: 1, width: 1, height: 1 }, { filePath: 'x', width: '1', height: 1 }, { filePath: 'x', width: 1 }]) {
      setCaptureController({ capture: async () => bad as never });
      const outcome = await requestRawCapture({ flash: 'auto' });
      expect(outcome.kind).toBe('failed');
    }
  });

  test('only one capture runs at a time: a second request while one is open is busy', async () => {
    let release!: (f: typeof file) => void;
    const slow: CameraCaptureController = {
      capture: () =>
        new Promise(resolve => {
          release = resolve;
        }),
    };
    setCaptureController(slow);
    const first = requestRawCapture({ flash: 'auto' });
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({ kind: 'busy' });
    release(file);
    await expect(first).resolves.toEqual({ kind: 'captured', file });
    // and the lock is released afterwards
    setCaptureController({ capture: async () => file });
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({ kind: 'captured', file });
  });

  test('the lock is also released after a failure', async () => {
    setCaptureController({
      capture: async () => {
        throw new Error('x');
      },
    });
    await requestRawCapture({ flash: 'auto' });
    setCaptureController({ capture: async () => file });
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({ kind: 'captured', file });
  });
});
