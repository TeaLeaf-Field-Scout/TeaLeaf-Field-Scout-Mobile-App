import type { CameraPermissionPort, CameraCaptureController } from '../cameraAdapterTypes';
import { createCameraCaptureHandler } from '../cameraCaptureHandler';
import type { CameraCaptureHandler } from '../cameraCaptureHandler';
import type { CameraFs } from '../cameraFs';
import { resetCaptureControllerForTests, setCaptureController } from '../captureControllerRegistry';
import type { CapturePipelineResult } from '../capturePipeline';
import { createNativeCameraPort } from '../createNativeCameraPort';
import type { StagedPhotoMetadata } from '../photoMetadata';
import { discardStagedPhoto } from '../photoStaging';

/**
 * C5.6: lifecycle and failure tests for the WHOLE capture foundation, end to end:
 * real registry -> real pipeline -> real validation and staging -> real handler -> real adapter,
 * over an in-memory file system that can fail at any step and records what happened to every file.
 * The unit suites cover each layer alone; this one covers the layers TOGETHER.
 */

declare const process: { on(event: string, listener: (...args: unknown[]) => void): void; off(event: string, listener: (...args: unknown[]) => void): void };

const ROOT = '/data/user/0/app/files';
const STAGING = `${ROOT}/photos/staging`;
const TEMP = '/data/user/0/app/cache/VisionCamera_1.jpg';
const NOW = Date.UTC(2026, 10, 20, 12, 0, 0, 0);

type Op = 'exists' | 'size' | 'readBase64' | 'mkdir' | 'moveFile' | 'unlink';

interface Faults {
  /** Throw when this returns true for (op, path). */
  fail?: (op: Op, path: string) => boolean;
  /** A move that fails leaves a partial destination behind. */
  partialMove?: boolean;
  /** Reports this size for a staged destination (to simulate a bad copy). */
  stagedSize?: number;
  head?: string;
  /** Called before every operation (lets a test cancel or dispose "during" a step). */
  onOp?: (op: Op, path: string) => void;
}

function lifeFs(files: Record<string, number>, faults: Faults = {}) {
  const store = new Map<string, number>(Object.entries(files));
  const overwrites: string[] = [];
  const unlinkAttempts: string[] = [];
  const step = (op: Op, path: string) => {
    faults.onOp?.(op, path);
    if (faults.fail?.(op, path)) throw new Error(`${op} failed`);
  };
  const fs: CameraFs = {
    privateRoot: ROOT,
    exists: async path => {
      step('exists', path);
      return store.has(path);
    },
    size: async path => {
      step('size', path);
      if (faults.stagedSize !== undefined && path.startsWith(STAGING)) return faults.stagedSize;
      const size = store.get(path);
      if (size === undefined) throw new Error('ENOENT');
      return size;
    },
    readBase64: async path => {
      step('readBase64', path);
      return faults.head ?? '/9j/';
    },
    mkdir: async path => {
      step('mkdir', path);
    },
    moveFile: async (from, to) => {
      try {
        step('moveFile', from);
      } catch (error) {
        if (faults.partialMove) store.set(to, 1);
        throw error;
      }
      if (store.has(to)) overwrites.push(to);
      const size = store.get(from);
      if (size === undefined) throw new Error('ENOENT');
      store.set(to, size);
      store.delete(from);
    },
    unlink: async path => {
      unlinkAttempts.push(path);
      step('unlink', path);
      store.delete(path);
    },
  };
  return { fs, store, overwrites, unlinkAttempts };
}

const jpegController = (overrides: Record<string, unknown> = {}): CameraCaptureController => ({
  capture: async () => ({ filePath: TEMP, width: 1440, height: 1920, orientation: 'right', isMirrored: false, ...overrides }),
});

const permission = (status: 'authorized' | 'denied' | 'restricted' | 'not-determined' = 'authorized') => {
  const port: CameraPermissionPort = { getInfo: jest.fn(() => ({ status })), request: jest.fn(async () => ({ status })) };
  return port;
};

interface StackOptions {
  files?: Record<string, number>;
  faults?: Faults;
  fsAvailable?: boolean;
  ids?: string[];
  onPhotoCaptured?: (photo: StagedPhotoMetadata) => void | Promise<void>;
  discardFails?: boolean;
}

/** The whole stack: the real registry, pipeline, staging, handler and adapter. */
function stack(options: StackOptions = {}) {
  const lifeFsState = lifeFs(options.files ?? { [TEMP]: 5000 }, options.faults);
  const delivered: StagedPhotoMetadata[] = [];
  const ids = options.ids ?? ['life1', 'life2', 'life3', 'life4'];
  let index = 0;
  const handler = createCameraCaptureHandler({
    loadFs: () => (options.fsAvailable === false ? { ok: false, error: 'no fs' } : { ok: true, value: lifeFsState.fs }),
    newId: () => ids[Math.min(index++, ids.length - 1)],
    now: () => NOW,
    onPhotoCaptured: async photo => {
      delivered.push(photo);
      await options.onPhotoCaptured?.(photo);
    },
    discardPhoto: async uri => {
      if (options.discardFails) throw new Error('cannot delete');
      return discardStagedPhoto(lifeFsState.fs, uri);
    },
  });
  const perm = permission();
  const adapter = createNativeCameraPort({ handler, loadPermission: () => ({ ok: true, value: perm }) });
  return { ...lifeFsState, handler, adapter, delivered, perm };
}

/** Every path/metadata fragment that must never appear in a public result (the staged file:// URI is the one allowed path). */
function expectPublic(value: unknown) {
  const text = JSON.stringify(value) ?? '';
  const withoutUri = text.replace(/"uri":"file:\/\/[^"]*"/g, '"uri":"<uri>"');
  expect(withoutUri).not.toContain('/data/');
  expect(withoutUri).not.toContain('VisionCamera_1');
  expect(withoutUri).not.toContain('cache');
  for (const key of ['gps', 'location', 'latitude', 'longitude', 'altitude', 'workspaceId', 'backendId', 'observationId', 'filePath', 'path']) {
    expect(text).not.toContain(`"${key}"`);
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => resetCaptureControllerForTests());

// ---------------------------------------------------------------------------------------------------
describe('1. capture lifecycle', () => {
  test('captures, validates, stages and delivers exactly once, leaving only the staged file', async () => {
    const s = stack();
    setCaptureController(jpegController());
    const result = await s.handler.captureAndDeliver({ flash: 'auto' });
    expect(result).toMatchObject({ kind: 'captured', photo: { id: 'life1', uri: `file://${STAGING}/life1.jpg`, orientation: 'right', isMirrored: false, flash: 'auto' } });
    expect(s.delivered).toHaveLength(1);
    expect([...s.store.keys()]).toEqual([`${STAGING}/life1.jpg`]);
  });

  test('a second capture while the first is running is rejected (handler AND adapter) and reaches the camera once', async () => {
    const s = stack();
    const gate = deferred<{ filePath: string; width: number; height: number }>();
    const capture = jest.fn(() => gate.promise);
    setCaptureController({ capture });
    const first = s.handler.handleCapture({ flash: 'off' });
    expect(s.handler.isBusy()).toBe(true);
    await expect(s.handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    await expect(s.adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    expect(capture).toHaveBeenCalledTimes(1);
    gate.resolve({ filePath: TEMP, width: 10, height: 10 });
    await expect(first).resolves.toBe(true);
    expect(s.delivered).toHaveLength(1);
    expect(s.handler.isBusy()).toBe(false);
  });

  test('cancellation during the NATIVE capture: the late file is removed and nothing is delivered', async () => {
    const s = stack();
    const gate = deferred<{ filePath: string; width: number; height: number }>();
    setCaptureController({ capture: () => gate.promise });
    const run = s.handler.captureAndDeliver({ flash: 'off' });
    s.handler.cancel();
    gate.resolve({ filePath: TEMP, width: 1440, height: 1920 });
    await expect(run).resolves.toEqual({ kind: 'cancelled' });
    expect(s.store.size).toBe(0);
    expect(s.delivered).toHaveLength(0);
  });

  test('cancellation during VALIDATION: temp removed, nothing staged, nothing delivered', async () => {
    let cancel = () => undefined as void;
    const s = stack({ faults: { onOp: op => op === 'readBase64' && cancel() } });
    cancel = () => s.handler.cancel();
    setCaptureController(jpegController());
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'cancelled' });
    expect(s.store.size).toBe(0);
    expect(s.delivered).toHaveLength(0);
  });

  test('cancellation during STAGING: the staged photo is removed again, nothing delivered, nothing overwritten', async () => {
    let cancel = () => undefined as void;
    const s = stack({ faults: { onOp: op => op === 'mkdir' && cancel() } });
    cancel = () => s.handler.cancel();
    setCaptureController(jpegController());
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'cancelled' });
    expect(s.store.size).toBe(0);
    expect(s.delivered).toHaveLength(0);
    expect(s.overwrites).toEqual([]);
  });

  test('disposal DURING the native capture: late file removed, handler refuses further captures', async () => {
    const s = stack();
    const gate = deferred<{ filePath: string; width: number; height: number }>();
    const capture = jest.fn(() => gate.promise);
    setCaptureController({ capture });
    const run = s.handler.handleCapture({ flash: 'off' });
    s.handler.dispose();
    gate.resolve({ filePath: TEMP, width: 10, height: 10 });
    await expect(run).resolves.toBe(false);
    expect(s.store.size).toBe(0);
    expect(s.delivered).toHaveLength(0);
    await expect(s.handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(capture).toHaveBeenCalledTimes(1);
  });

  test('disposal BEFORE a new capture starts, and a capture attempted after disposal, never reach the camera (handler and adapter)', async () => {
    const s = stack();
    const capture = jest.fn(async () => ({ filePath: TEMP, width: 10, height: 10 }));
    setCaptureController({ capture });
    s.adapter.dispose();
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'cancelled' });
    await expect(s.adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    expect(capture).not.toHaveBeenCalled();
    expect(s.store.get(TEMP)).toBe(5000);
  });

  test('a cancel issued AFTER a capture finished does not affect the next capture', async () => {
    const s = stack({ files: { [TEMP]: 5000, '/cache/second.jpg': 6000 } });
    setCaptureController(jpegController());
    await s.handler.handleCapture({ flash: 'off' });
    s.handler.cancel();
    setCaptureController(jpegController({ filePath: '/cache/second.jpg' }));
    await expect(s.handler.handleCapture({ flash: 'off' })).resolves.toBe(true);
    expect(s.delivered.map(p => p.id)).toEqual(['life1', 'life2']);
  });

  test('a cancelled run keeps the camera busy until the native capture returns; then a new capture works', async () => {
    const s = stack({ files: { [TEMP]: 5000, '/cache/second.jpg': 6000 } });
    const gate = deferred<{ filePath: string; width: number; height: number }>();
    let call = 0;
    setCaptureController({
      capture: () => (++call === 1 ? gate.promise : Promise.resolve({ filePath: '/cache/second.jpg', width: 10, height: 10 })),
    });
    const first = s.handler.captureAndDeliver({ flash: 'off' });
    s.handler.cancel();
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'busy' });
    gate.resolve({ filePath: TEMP, width: 10, height: 10 });
    await expect(first).resolves.toEqual({ kind: 'cancelled' });
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toMatchObject({ kind: 'captured' });
  });
});

// ---------------------------------------------------------------------------------------------------
describe('2. failure handling (every step, through the real registry)', () => {
  test('no controller mounted -> noController (handler) and unavailable (adapter)', async () => {
    const s = stack();
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'noController' });
    await expect(s.adapter.port.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
  });

  test.each([
    ['rejects', { capture: async () => Promise.reject(new Error('/data/user/0/app/cache/x.jpg native boom')) }],
    ['throws synchronously', { capture: () => { throw new Error('sync boom'); } }],
  ] as Array<[string, CameraCaptureController]>)('native capture %s -> captureFailed, nothing created, no message leak', async (_name, controller) => {
    const s = stack();
    setCaptureController(controller);
    const result = await s.handler.captureAndDeliver({ flash: 'off' });
    expect(result).toEqual({ kind: 'captureFailed' });
    expect(s.store.get(TEMP)).toBe(5000);
    expect(s.delivered).toHaveLength(0);
    expectPublic(result);
    // The registry is free again after a failure.
    setCaptureController(jpegController());
    await expect(s.handler.handleCapture({ flash: 'off' })).resolves.toBe(true);
  });

  test.each([
    ['null', null],
    ['no path', { width: 1, height: 1 }],
    ['text width', { filePath: TEMP, width: '1', height: 1 }],
    ['missing height', { filePath: TEMP, width: 1 }],
    ['a string', 'file.jpg'],
  ])('native capture returns malformed data (%s) -> captureFailed, never a throw', async (_name, bad) => {
    const s = stack();
    setCaptureController({ capture: async () => bad as never });
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'captureFailed' });
    expect(s.delivered).toHaveLength(0);
  });

  test.each([
    ['invalid dimensions', jpegController({ width: 0 }), {}, 'badDimensions', {}],
    ['fractional dimensions', jpegController({ height: 10.5 }), {}, 'badDimensions', {}],
    ['missing file', jpegController(), {}, 'missing', { files: {} as Record<string, number> }],
    ['empty file', jpegController(), {}, 'empty', { files: { [TEMP]: 0 } }],
    ['non-JPEG file', jpegController(), { head: 'iVBO' }, 'notJpeg', {}],
    ['read failure', jpegController(), { fail: (op: Op) => op === 'readBase64' }, 'unreadable', {}],
  ] as Array<[string, CameraCaptureController, Faults, string, Partial<StackOptions>]>)('%s -> invalidPhoto, temp removed, nothing staged or delivered', async (_name, controller, faults, reason, extra) => {
    const s = stack({ faults, ...extra });
    setCaptureController(controller);
    const result = await s.handler.captureAndDeliver({ flash: 'off' });
    expect(result).toEqual({ kind: 'invalidPhoto', reason, tempRemoved: true });
    expect(s.store.size).toBe(0);
    expect(s.delivered).toHaveLength(0);
    expectPublic(result);
  });

  test('file-system LOADER failure -> invalidPhoto fsUnavailable (handler) / failed (adapter); nothing is attempted, nothing delivered', async () => {
    const s = stack({ fsAvailable: false });
    setCaptureController(jpegController());
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'invalidPhoto', reason: 'fsUnavailable', tempRemoved: false });
    setCaptureController(jpegController());
    await expect(s.adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    expect(s.delivered).toHaveLength(0);
  });

  test('directory creation failure -> storageUnavailable, temp removed, no move tried', async () => {
    const s = stack({ faults: { fail: op => op === 'mkdir' } });
    setCaptureController(jpegController());
    const result = await s.handler.captureAndDeliver({ flash: 'off' });
    expect(result).toEqual({ kind: 'storageFailed', reason: 'storageUnavailable', tempRemoved: true });
    expect(s.store.size).toBe(0);
    expect(s.delivered).toHaveLength(0);
  });

  test('staging MOVE failure (with a partial destination) -> moveFailed, partial removed, temp removed', async () => {
    const s = stack({ faults: { fail: op => op === 'moveFile', partialMove: true } });
    setCaptureController(jpegController());
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'storageFailed', reason: 'moveFailed', tempRemoved: true });
    expect(s.store.size).toBe(0);
    expect(s.delivered).toHaveLength(0);
  });

  test('staging VERIFICATION failure (wrong size at the destination) -> verifyFailed, destination removed, never delivered', async () => {
    const s = stack({ faults: { stagedSize: 1 } });
    setCaptureController(jpegController());
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'storageFailed', reason: 'verifyFailed', tempRemoved: true });
    expect(s.store.size).toBe(0);
    expect(s.delivered).toHaveLength(0);
  });

  test.each([
    ['throws', () => { throw new Error('sink'); }],
    ['rejects', async () => { throw new Error('sink'); }],
  ] as Array<[string, () => void | Promise<void>]>)('a sink that %s -> not captured, staged photo removed, delivered once (no retry), temp gone', async (_name, onPhotoCaptured) => {
    const s = stack({ onPhotoCaptured });
    setCaptureController(jpegController());
    await expect(s.handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(s.store.has(`${STAGING}/life1.jpg`)).toBe(false);
    expect(s.store.has(TEMP)).toBe(false);
    expect(s.delivered.filter(p => p.id === 'life1')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------
describe('3. cleanup and safety', () => {
  test('cleanup that itself fails (unlink always throws) never throws or rejects, and is reported honestly', async () => {
    const s = stack({ files: { [TEMP]: 0 }, faults: { fail: op => op === 'unlink' } });
    setCaptureController(jpegController());
    const result = await s.handler.captureAndDeliver({ flash: 'off' });
    expect(result).toEqual({ kind: 'invalidPhoto', reason: 'empty', tempRemoved: false });
    expect(s.unlinkAttempts).toContain(TEMP);
  });

  test('cleanup failing while a cancelled/disposed/sink-failed photo is discarded does not throw either', async () => {
    const a = stack({ discardFails: true, onPhotoCaptured: () => { throw new Error('sink'); } });
    setCaptureController(jpegController());
    await expect(a.handler.handleCapture({ flash: 'off' })).resolves.toBe(false);

    const b = stack({ faults: { fail: op => op === 'unlink' } });
    const gate = deferred<{ filePath: string; width: number; height: number }>();
    setCaptureController({ capture: () => gate.promise });
    const run = b.handler.captureAndDeliver({ flash: 'off' });
    b.handler.cancel();
    gate.resolve({ filePath: TEMP, width: 10, height: 10 });
    await expect(run).resolves.toEqual({ kind: 'cancelled' });
  });

  test('no unhandled promise rejection escapes any cleanup failure', async () => {
    const seen: unknown[] = [];
    const listener = (reason: unknown) => {
      seen.push(reason);
    };
    process.on('unhandledRejection', listener);
    try {
      const s = stack({ faults: { fail: op => op === 'unlink' || op === 'moveFile' }, discardFails: true, onPhotoCaptured: () => { throw new Error('sink'); } });
      setCaptureController(jpegController());
      await s.handler.handleCapture({ flash: 'off' });
      await s.adapter.port.capturePhoto();
      s.adapter.cancel();
      s.adapter.dispose();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    } finally {
      process.off('unhandledRejection', listener);
    }
    expect(seen).toEqual([]);
  });

  test('temporary files are removed on every failure path of the matrix', async () => {
    const cases: Array<[Partial<StackOptions>, CameraCaptureController]> = [
      [{ files: { [TEMP]: 0 } }, jpegController()],
      [{ faults: { head: 'iVBO' } }, jpegController()],
      [{ faults: { fail: op => op === 'mkdir' } }, jpegController()],
      [{ faults: { fail: op => op === 'moveFile' } }, jpegController()],
      [{ faults: { stagedSize: 1 } }, jpegController()],
      [{}, jpegController({ width: 0 })],
    ];
    for (const [options, controller] of cases) {
      const s = stack(options);
      setCaptureController(controller);
      await s.handler.captureAndDeliver({ flash: 'off' });
      expect(s.store.size).toBe(0);
      resetCaptureControllerForTests();
    }
  });

  test('an existing staged photo is never overwritten: the next id is used, and the old file is intact', async () => {
    const s = stack({ files: { [TEMP]: 5000, [`${STAGING}/life1.jpg`]: 42 } });
    setCaptureController(jpegController());
    const result = await s.handler.captureAndDeliver({ flash: 'off' });
    expect(result).toMatchObject({ kind: 'captured', photo: { id: 'life2' } });
    expect(s.store.get(`${STAGING}/life1.jpg`)).toBe(42);
    expect(s.overwrites).toEqual([]);
  });

  test('when every name is taken the capture fails with nameCollision, existing photos untouched, temp removed', async () => {
    const s = stack({ ids: ['same'], files: { [TEMP]: 5000, [`${STAGING}/same.jpg`]: 42 } });
    setCaptureController(jpegController());
    await expect(s.handler.captureAndDeliver({ flash: 'off' })).resolves.toEqual({ kind: 'storageFailed', reason: 'nameCollision', tempRemoved: true });
    expect([...s.store.entries()]).toEqual([[`${STAGING}/same.jpg`, 42]]);
    expect(s.overwrites).toEqual([]);
  });

  test('repeated captures stage distinct files, deliver each exactly once, and never overwrite', async () => {
    const s = stack({ files: { [TEMP]: 5000 } });
    const ids = new Set<string>();
    for (let i = 0; i < 3; i += 1) {
      s.store.set(TEMP, 5000);
      setCaptureController(jpegController());
      const result = await s.handler.captureAndDeliver({ flash: 'off' });
      if (result.kind !== 'captured') throw new Error('expected a photo');
      ids.add(result.photo.id);
      resetCaptureControllerForTests();
    }
    expect(ids.size).toBe(3);
    expect(s.delivered).toHaveLength(3);
    expect(s.overwrites).toEqual([]);
    expect(s.store.size).toBe(3);
  });

  test('no duplicate sink delivery, even when the adapter and the handler are both used', async () => {
    const s = stack();
    setCaptureController(jpegController());
    await s.adapter.port.capturePhoto();
    expect(s.delivered).toHaveLength(1);
  });

  test('NO public result (any outcome) leaks an absolute path, a library message, GPS or an unrelated id', async () => {
    const outcomes: Array<() => Promise<CapturePipelineResult>> = [
      async () => { const s = stack(); setCaptureController(jpegController()); return s.handler.captureAndDeliver({ flash: 'on' }); },
      async () => { const s = stack(); setCaptureController({ capture: async () => { throw new Error(`${TEMP} exploded`); } }); return s.handler.captureAndDeliver({ flash: 'off' }); },
      async () => { const s = stack({ files: { [TEMP]: 0 } }); setCaptureController(jpegController()); return s.handler.captureAndDeliver({ flash: 'off' }); },
      async () => { const s = stack({ faults: { fail: op => op === 'moveFile' } }); setCaptureController(jpegController()); return s.handler.captureAndDeliver({ flash: 'off' }); },
      async () => { const s = stack(); return s.handler.captureAndDeliver({ flash: 'off' }); },
    ];
    for (const run of outcomes) {
      const result = await run();
      expectPublic(result);
      resetCaptureControllerForTests();
    }
    const s = stack();
    setCaptureController(jpegController());
    const port = await s.adapter.port.capturePhoto();
    expectPublic(port);
    expect(Object.keys(port.kind === 'captured' ? port.photo : {}).sort()).toEqual(['id', 'uri']);
  });

  test('the metadata of a captured photo carries exactly the approved fields (no GPS, no path, no ids of other systems)', async () => {
    const s = stack();
    setCaptureController(jpegController());
    const result = await s.handler.captureAndDeliver({ flash: 'on' });
    if (result.kind !== 'captured') throw new Error('expected a photo');
    expect(Object.keys(result.photo).sort()).toEqual(['capturedAt', 'flash', 'height', 'id', 'isMirrored', 'mimeType', 'orientation', 'sizeBytes', 'uri', 'width']);
  });
});

// ---------------------------------------------------------------------------------------------------
describe('4. adapter behaviour on top of the real stack', () => {
  test.each([
    ['authorized', 'ready'],
    ['not-determined', 'ready'],
    ['denied', 'permissionDenied'],
    ['restricted', 'permissionDenied'],
  ] as const)('permission %s -> availability %s, and checking never prompts or touches the camera', async (status, kind) => {
    const perm = permission(status);
    const capture = jest.fn();
    setCaptureController({ capture });
    const adapter = createNativeCameraPort({ loadPermission: () => ({ ok: true, value: perm }) });
    await expect(adapter.port.checkAvailability()).resolves.toEqual({ kind });
    expect(perm.request).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  test('capturePhoto with a refused permission never touches the camera or the file system', async () => {
    const s = stack();
    const capture = jest.fn();
    setCaptureController({ capture });
    const perm = permission('denied');
    const adapter = createNativeCameraPort({ handler: s.handler, loadPermission: () => ({ ok: true, value: perm }) });
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'permissionDenied' });
    expect(capture).not.toHaveBeenCalled();
    expect(perm.request).not.toHaveBeenCalled();
  });

  test('cancel() and dispose() on the adapter reach the real handler (a running capture is cancelled)', async () => {
    const s = stack();
    const gate = deferred<{ filePath: string; width: number; height: number }>();
    setCaptureController({ capture: () => gate.promise });
    const run = s.adapter.port.capturePhoto();
    await Promise.resolve();
    expect(s.adapter.isBusy()).toBe(true);
    s.adapter.cancel();
    gate.resolve({ filePath: TEMP, width: 10, height: 10 });
    await expect(run).resolves.toEqual({ kind: 'failed' });
    expect(s.store.size).toBe(0);
    expect(s.adapter.isBusy()).toBe(false);
  });

  test('a throwing flash provider and a throwing handler both answer failed, never an exception', async () => {
    const s = stack();
    setCaptureController(jpegController());
    const perm = permission();
    const badFlash = createNativeCameraPort({ handler: s.handler, loadPermission: () => ({ ok: true, value: perm }), getFlash: () => { throw new Error('flash'); } });
    await expect(badFlash.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    const broken: CameraCaptureHandler = { ...s.handler, captureAndDeliver: async () => { throw new Error('bug'); } };
    const badHandler = createNativeCameraPort({ handler: broken, loadPermission: () => ({ ok: true, value: perm }) });
    await expect(badHandler.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    expect(s.store.get(TEMP)).toBe(5000);
  });

  test('concurrent adapter captures: exactly one reaches the camera, the others answer failed, one photo is delivered', async () => {
    const s = stack();
    const gate = deferred<{ filePath: string; width: number; height: number }>();
    const capture = jest.fn(() => gate.promise);
    setCaptureController({ capture });
    const runs = [s.adapter.port.capturePhoto(), s.adapter.port.capturePhoto(), s.adapter.port.capturePhoto()];
    await Promise.resolve();
    gate.resolve({ filePath: TEMP, width: 10, height: 10 });
    const results = await Promise.all(runs);
    expect(results.filter(r => r.kind === 'captured')).toHaveLength(1);
    expect(results.filter(r => r.kind === 'failed')).toHaveLength(2);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(s.delivered).toHaveLength(1);
  });

  test('adapter calls after dispose: availability still answers (read-only), captures answer failed without any file activity', async () => {
    const s = stack();
    setCaptureController(jpegController());
    s.adapter.dispose();
    await expect(s.adapter.port.checkAvailability()).resolves.toEqual({ kind: 'ready' });
    await expect(s.adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    expect(s.unlinkAttempts).toEqual([]);
    expect(s.store.get(TEMP)).toBe(5000);
  });
});
