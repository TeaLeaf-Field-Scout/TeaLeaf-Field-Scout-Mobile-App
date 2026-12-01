import type { ComponentProps } from 'react';
import type { CameraScreen } from '../../../features/observations/camera/CameraScreen';
import type { CameraFs } from '../cameraFs';
import { createCameraCaptureHandler } from '../cameraCaptureHandler';
import type { CapturePipeline, CapturePipelineResult } from '../capturePipeline';
import type { RawCaptureOutcome } from '../captureControllerRegistry';
import type { StagedPhotoMetadata } from '../photoMetadata';

const ROOT = '/data/user/0/app/files';
const STAGING = `${ROOT}/photos/staging`;
const TEMP = '/data/user/0/app/cache/raw1.jpg';
const NOW = Date.UTC(2026, 10, 20, 12, 0, 0, 0);

function memoryFs(files: Record<string, number>) {
  const store = new Map<string, number>(Object.entries(files));
  const fs: CameraFs = {
    privateRoot: ROOT,
    exists: async path => store.has(path),
    size: async path => {
      const size = store.get(path);
      if (size === undefined) throw new Error('ENOENT');
      return size;
    },
    readBase64: async () => '/9j/',
    mkdir: async () => undefined,
    moveFile: async (from, to) => {
      const size = store.get(from);
      if (size === undefined) throw new Error('ENOENT');
      store.set(to, size);
      store.delete(from);
    },
    unlink: async path => {
      store.delete(path);
    },
  };
  return { fs, store };
}

const captured: RawCaptureOutcome = {
  kind: 'captured',
  file: { filePath: TEMP, width: 1440, height: 1920, orientation: 'up', isMirrored: false },
};

/** A real pipeline over an in-memory file system, through the handler's dependency injection. */
function realHandler(outcome: RawCaptureOutcome | (() => Promise<RawCaptureOutcome>), extra: Parameters<typeof createCameraCaptureHandler>[0] = {}) {
  const { fs, store } = memoryFs({ [TEMP]: 5000 });
  const requestCapture = jest.fn(typeof outcome === 'function' ? outcome : async () => outcome);
  const handler = createCameraCaptureHandler({
    requestCapture,
    loadFs: () => ({ ok: true, value: fs }),
    newId: () => 'h1',
    now: () => NOW,
    discardPhoto: async uri => {
      store.delete(uri.replace('file://', ''));
      return true;
    },
    ...extra,
  });
  return { handler, store, requestCapture };
}

function deferred() {
  let resolve!: (value: RawCaptureOutcome) => void;
  const promise = new Promise<RawCaptureOutcome>(r => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('contract with the C4 screen', () => {
  test('handleCapture is assignable to the screen\'s onCapture prop', () => {
    const { handler } = realHandler(captured);
    const onCapture: ComponentProps<typeof CameraScreen>['onCapture'] = handler.handleCapture;
    expect(typeof onCapture).toBe('function');
  });
});

describe('creation', () => {
  test('a handler can be created with no dependencies at all, and starts idle (nothing runs on creation)', () => {
    const handler = createCameraCaptureHandler();
    expect(handler.isBusy()).toBe(false);
    expect(Object.keys(handler).sort()).toEqual(['cancel', 'capture', 'captureAndDeliver', 'dispose', 'handleCapture', 'isBusy']);
  });

  test('an injected pipeline is used instead of building one', async () => {
    const result: CapturePipelineResult = { kind: 'noController' };
    const pipeline: CapturePipeline = { capture: jest.fn(async () => result), cancel: jest.fn(), isRunning: jest.fn(() => false) };
    const handler = createCameraCaptureHandler({ pipeline });
    await expect(handler.capture({ flash: 'off' })).resolves.toBe(result);
    expect(pipeline.capture).toHaveBeenCalledWith({ flash: 'off' });
    handler.cancel();
    expect(pipeline.cancel).toHaveBeenCalledTimes(1);
    expect(handler.isBusy()).toBe(false);
  });

  test('pipeline dependencies are injected: the registry call, file system, ids and clock are all the ones supplied', async () => {
    const { handler, requestCapture, store } = realHandler(captured);
    const result = await handler.capture({ flash: 'auto' });
    expect(requestCapture).toHaveBeenCalledWith({ flash: 'auto' });
    expect(result).toMatchObject({ kind: 'captured', photo: { id: 'h1', capturedAt: '2026-11-20T12:00:00.000Z', flash: 'auto' } });
    expect(store.get(`${STAGING}/h1.jpg`)).toBe(5000);
  });
});

describe('successful capture', () => {
  test('handleCapture is true, the sink gets the photo once, and the URI is file:// with no absolute path in the metadata', async () => {
    const sink = jest.fn();
    const { handler } = realHandler(captured, { onPhotoCaptured: sink });
    await expect(handler.handleCapture({ flash: 'on' })).resolves.toBe(true);
    expect(sink).toHaveBeenCalledTimes(1);
    const photo = sink.mock.calls[0][0] as StagedPhotoMetadata;
    expect(photo.uri).toBe(`file://${STAGING}/h1.jpg`);
    const { uri, ...rest } = photo;
    expect(uri.startsWith('file:///')).toBe(true);
    expect(JSON.stringify(rest)).not.toContain('/data/');
    expect(photo).toMatchObject({ orientation: 'up', isMirrored: false, flash: 'on', width: 1440, height: 1920, sizeBytes: 5000 });
  });

  test('works without a sink (the photo is still staged and the result is true)', async () => {
    const { handler, store } = realHandler(captured);
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(true);
    expect(store.has(`${STAGING}/h1.jpg`)).toBe(true);
  });

  test('an async sink is awaited before the result is true', async () => {
    const order: string[] = [];
    const { handler } = realHandler(captured, {
      onPhotoCaptured: async () => {
        await Promise.resolve();
        order.push('sink');
      },
    });
    await handler.handleCapture({ flash: 'off' });
    order.push('done');
    expect(order).toEqual(['sink', 'done']);
  });
});

describe('failures: false, no sink call, never a throw', () => {
  test.each([
    ['noController', { kind: 'noController' }],
    ['busy', { kind: 'busy' }],
    ['native failure', { kind: 'failed', message: 'x' }],
  ] as Array<[string, RawCaptureOutcome]>)('%s', async (_name, outcome) => {
    const sink = jest.fn();
    const { handler, store } = realHandler(outcome, { onPhotoCaptured: sink });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(store.has(`${STAGING}/h1.jpg`)).toBe(false);
    expect(sink).not.toHaveBeenCalled();
  });

  test('an invalid photo (not a JPEG) is false, the temp file is removed and the sink is not called', async () => {
    const sink = jest.fn();
    const { fs, store } = memoryFs({ [TEMP]: 5 });
    fs.readBase64 = async () => 'iVBO';
    const handler = createCameraCaptureHandler({
      requestCapture: async () => captured,
      loadFs: () => ({ ok: true, value: fs }),
      newId: () => 'h1',
      now: () => NOW,
      onPhotoCaptured: sink,
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(store.size).toBe(0);
    expect(sink).not.toHaveBeenCalled();
  });

  test('capture() reports the structured kind for each failure', async () => {
    const { handler } = realHandler({ kind: 'noController' });
    await expect(handler.capture({ flash: 'off' })).resolves.toEqual({ kind: 'noController' });
  });

  test('a sink that throws fails the capture and the staged photo is removed again', async () => {
    const { handler, store } = realHandler(captured, {
      onPhotoCaptured: () => {
        throw new Error('sink');
      },
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(store.size).toBe(0);
  });

  test('a sink that rejects fails the capture and cleans up; an undeletable file still does not throw', async () => {
    const { handler } = realHandler(captured, {
      onPhotoCaptured: async () => {
        throw new Error('sink');
      },
      discardPhoto: async () => {
        throw new Error('cannot delete');
      },
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
  });
});

describe('unexpected errors', () => {
  test('a pipeline that throws becomes a failed capture, never an exception', async () => {
    const pipeline: CapturePipeline = {
      capture: async () => {
        throw new Error('pipeline bug');
      },
      cancel: () => undefined,
      isRunning: () => false,
    };
    const handler = createCameraCaptureHandler({ pipeline });
    await expect(handler.capture({ flash: 'off' })).resolves.toEqual({ kind: 'storageFailed', reason: 'unexpected', tempRemoved: false });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
  });
});

describe('busy state and duplicates', () => {
  test('isBusy is true while a capture runs; a second handleCapture is false and starts no second native capture', async () => {
    const gate = deferred();
    const sink = jest.fn();
    const { handler, requestCapture } = realHandler(() => gate.promise, { onPhotoCaptured: sink });
    const first = handler.handleCapture({ flash: 'off' });
    expect(handler.isBusy()).toBe(true);
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(requestCapture).toHaveBeenCalledTimes(1);
    gate.resolve(captured);
    await expect(first).resolves.toBe(true);
    expect(sink).toHaveBeenCalledTimes(1);
    expect(handler.isBusy()).toBe(false);
  });

  test('capturing again after a failure works', async () => {
    const outcomes: RawCaptureOutcome[] = [{ kind: 'failed', message: 'x' }, captured];
    const { handler } = realHandler(async () => outcomes.shift() as RawCaptureOutcome);
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(true);
  });
});

describe('cancellation and cleanup', () => {
  test('cancel while capturing: the late file is removed, the result is false and the sink is never called', async () => {
    const gate = deferred();
    const sink = jest.fn();
    const { handler, store } = realHandler(() => gate.promise, { onPhotoCaptured: sink });
    const run = handler.handleCapture({ flash: 'off' });
    handler.cancel();
    gate.resolve(captured);
    await expect(run).resolves.toBe(false);
    expect(sink).not.toHaveBeenCalled();
    expect(store.size).toBe(0);
    expect(handler.isBusy()).toBe(false);
  });

  test('dispose while capturing behaves like cancel, and the handler then refuses new captures without touching the camera', async () => {
    const gate = deferred();
    const sink = jest.fn();
    const { handler, store, requestCapture } = realHandler(() => gate.promise, { onPhotoCaptured: sink });
    const run = handler.handleCapture({ flash: 'off' });
    handler.dispose();
    gate.resolve(captured);
    await expect(run).resolves.toBe(false);
    expect(store.size).toBe(0);
    await expect(handler.capture({ flash: 'off' })).resolves.toEqual({ kind: 'cancelled' });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(requestCapture).toHaveBeenCalledTimes(1);
    expect(sink).not.toHaveBeenCalled();
  });

  test('disposed between the pipeline result and delivery: the staged photo is removed and the sink is not called', async () => {
    const sink = jest.fn();
    const photo: StagedPhotoMetadata = {
      id: 'p',
      uri: `file://${STAGING}/p.jpg`,
      width: 1,
      height: 1,
      sizeBytes: 1,
      mimeType: 'image/jpeg',
      capturedAt: '2026-11-20T12:00:00.000Z',
      orientation: null,
      isMirrored: null,
      flash: 'off',
    };
    const discard = jest.fn(async () => true);
    let handlerRef: { dispose(): void } | null = null;
    const pipeline: CapturePipeline = {
      capture: async () => {
        handlerRef?.dispose();
        return { kind: 'captured', photo };
      },
      cancel: () => undefined,
      isRunning: () => false,
    };
    const handler = createCameraCaptureHandler({ pipeline, onPhotoCaptured: sink, discardPhoto: discard });
    handlerRef = handler;
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(discard).toHaveBeenCalledWith(photo.uri);
    expect(sink).not.toHaveBeenCalled();
  });

  test('disposed while the sink is running: the photo is removed and the result is false', async () => {
    const discard = jest.fn(async () => true);
    let handlerRef: { dispose(): void } | null = null;
    const { handler } = realHandler(captured, {
      onPhotoCaptured: () => handlerRef?.dispose(),
      discardPhoto: discard,
    });
    handlerRef = handler;
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(discard).toHaveBeenCalledWith(`file://${STAGING}/h1.jpg`);
  });

  test('the default discard works through the lazy file system and never throws when it is unavailable', async () => {
    const photoUri = `file://${STAGING}/p.jpg`;
    const pipeline: CapturePipeline = {
      capture: async () => ({ kind: 'captured', photo: { id: 'p', uri: photoUri } as StagedPhotoMetadata }),
      cancel: () => undefined,
      isRunning: () => false,
    };
    const handler = createCameraCaptureHandler({
      pipeline,
      onPhotoCaptured: () => {
        throw new Error('sink');
      },
    });
    // No discardPhoto injected: the default path (RNFS mock in Jest) must still resolve cleanly.
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
  });
});

describe('default cleanup uses the handler\'s own file-system loader (C6.1.1)', () => {
  const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;

  beforeEach(() => {
    for (const value of Object.values(RNFS)) {
      if (typeof value === 'function') value.mockClear();
    }
  });

  const rawCapture: RawCaptureOutcome = {
    kind: 'captured',
    file: { filePath: TEMP, width: 1440, height: 1920, orientation: 'up', isMirrored: false },
  };

  /** A real handler over an in-memory file system and NO injected `discardPhoto`: the default cleanup is what runs. */
  function defaultCleanupHandler(onPhotoCaptured: () => void | Promise<void>) {
    const { fs, store } = memoryFs({ [TEMP]: 5000 });
    const unlink = jest.spyOn(fs, 'unlink');
    const handler = createCameraCaptureHandler({
      requestCapture: async () => rawCapture,
      loadFs: () => ({ ok: true, value: fs }),
      newId: () => 'h1',
      now: () => NOW,
      onPhotoCaptured,
    });
    return { handler, store, unlink, fs };
  }

  test('a sink failure removes the staged file from the INJECTED file system, and the lazy RNFS is never used', async () => {
    const { handler, store, unlink } = defaultCleanupHandler(() => {
      throw new Error('sink');
    });
    await expect(handler.handleCapture({ flash: 'on' })).resolves.toBe(false);
    expect(unlink).toHaveBeenCalledWith(`${STAGING}/h1.jpg`);
    expect(store.size).toBe(0);
    expect(RNFS.unlink).not.toHaveBeenCalled();
    expect(RNFS.exists).not.toHaveBeenCalled();
  });

  test('after a failed delivery neither the staged file nor the temporary file is left (the whole file system is empty)', async () => {
    const { handler, store } = defaultCleanupHandler(async () => {
      throw new Error('sink rejects');
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(store.has(TEMP)).toBe(false);
    expect(store.has(`${STAGING}/h1.jpg`)).toBe(false);
    expect(store.size).toBe(0);
  });

  test('a handler disposed while the sink runs also cleans through the injected file system', async () => {
    let handlerRef: { dispose(): void } | null = null;
    const { handler, store } = defaultCleanupHandler(() => handlerRef?.dispose());
    handlerRef = handler;
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(store.size).toBe(0);
    expect(RNFS.unlink).not.toHaveBeenCalled();
  });

  test('a successful delivery keeps the staged file and removes nothing', async () => {
    const sink = jest.fn();
    const { handler, store, unlink } = defaultCleanupHandler(sink);
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(true);
    expect([...store.keys()]).toEqual([`${STAGING}/h1.jpg`]);
    expect(unlink).not.toHaveBeenCalledWith(`${STAGING}/h1.jpg`);
  });

  test('an injected discardPhoto still takes precedence over the default', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 5000 });
    const discard = jest.fn(async () => true);
    const handler = createCameraCaptureHandler({
      requestCapture: async () => rawCapture,
      loadFs: () => ({ ok: true, value: fs }),
      newId: () => 'h1',
      now: () => NOW,
      onPhotoCaptured: () => {
        throw new Error('sink');
      },
      discardPhoto: discard,
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(discard).toHaveBeenCalledWith(`file://${STAGING}/h1.jpg`);
    // Only the injected discard ran, so the file stays: the default was not used.
    expect(store.has(`${STAGING}/h1.jpg`)).toBe(true);
  });

  test('if the file system is no longer available at cleanup time, the default discard answers false and nothing throws', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 5000 });
    let calls = 0;
    const handler = createCameraCaptureHandler({
      requestCapture: async () => rawCapture,
      // Available for the pipeline (first call), gone when the cleanup asks again.
      loadFs: () => ((calls += 1) === 1 ? { ok: true, value: fs } : { ok: false, error: 'gone' }),
      newId: () => 'h1',
      now: () => NOW,
      onPhotoCaptured: () => {
        throw new Error('sink');
      },
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(store.has(`${STAGING}/h1.jpg`)).toBe(true); // an orphan, honestly left (cleanup policy: C8)
  });

  test('PRODUCTION behaviour is preserved: with no loadFs injected the default cleanup still uses the lazy RNFS loader', async () => {
    const photo = { id: 'p', uri: 'file:///data/user/0/mock/files/photos/staging/p.jpg' } as StagedPhotoMetadata;
    const pipeline: CapturePipeline = {
      capture: async () => ({ kind: 'captured', photo }),
      cancel: () => undefined,
      isRunning: () => false,
    };
    const handler = createCameraCaptureHandler({
      pipeline,
      onPhotoCaptured: () => {
        throw new Error('sink');
      },
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(RNFS.unlink).toHaveBeenCalledWith('/data/user/0/mock/files/photos/staging/p.jpg');
  });
});
