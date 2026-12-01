/**
 * @format
 * Defect D1 (C6.8): an interrupted capture leaves an EMPTY `cache/VisionCamera_*.jpg`. The sweep removes exactly those files and
 * nothing else, and never while a capture is running or when one started during the sweep.
 */
import { CAPTURE_TEMP_NAME, sweepEmptyCaptureTemps } from '../captureTempCleanup';
import type { CaptureTempFs, TempDirEntry } from '../loadCaptureTempFs';
import { captureActivity, resetCaptureControllerForTests, requestRawCapture, setCaptureController } from '../captureControllerRegistry';
import { createCameraCaptureHandler } from '../cameraCaptureHandler';
import type { CapturePipeline, CapturePipelineResult } from '../capturePipeline';

const CACHE = '/data/user/0/app/cache';

interface FakeEntry {
  name: string;
  size: number;
  isFile?: boolean;
}

/** An in-memory cache folder: the sweep sees a listing and deletes by path. */
function fakeCache(entries: FakeEntry[]) {
  const store = new Map<string, FakeEntry>(entries.map(entry => [`${CACHE}/${entry.name}`, entry]));
  const unlink = jest.fn(async (path: string) => {
    if (!store.has(path)) throw new Error('ENOENT');
    store.delete(path);
  });
  const listDir = jest.fn(async (_dir: string): Promise<TempDirEntry[]> =>
    [...store.entries()].map(([path, entry]) => ({ name: entry.name, path, size: entry.size, isFile: entry.isFile !== false })),
  );
  const fs: CaptureTempFs = { cacheRoot: CACHE, listDir, unlink };
  return { fs, store, unlink, listDir, names: () => [...store.values()].map(entry => entry.name).sort() };
}

const idle = () => ({ inFlight: false, epoch: 0 });

beforeEach(() => resetCaptureControllerForTests());

describe('what the sweep deletes', () => {
  test('the empty temporary files of an interrupted capture are deleted', async () => {
    const cache = fakeCache([
      { name: 'VisionCamera_2149389974153306192.jpg', size: 0 },
      { name: 'VisionCamera_6994682174281817170.jpg', size: 0 },
    ]);
    await expect(sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: cache.fs }), activity: idle })).resolves.toBe(2);
    expect(cache.names()).toEqual([]);
  });

  test('a NON-EMPTY VisionCamera file is never deleted (a real photo is never empty)', async () => {
    const cache = fakeCache([
      { name: 'VisionCamera_1.jpg', size: 0 },
      { name: 'VisionCamera_2.jpg', size: 618798 },
      { name: 'VisionCamera_3.jpg', size: 1 },
    ]);
    await expect(sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: cache.fs }), activity: idle })).resolves.toBe(1);
    expect(cache.names()).toEqual(['VisionCamera_2.jpg', 'VisionCamera_3.jpg']);
  });

  test('only the exact capture-temp name pattern is touched: other empty files, other extensions and folders stay', () => {
    expect(CAPTURE_TEMP_NAME.test('VisionCamera_123.jpg')).toBe(true);
    expect(CAPTURE_TEMP_NAME.test('VisionCamera_123.jpeg')).toBe(true);
    for (const name of ['VisionCamera.jpg', 'visioncamera_x', 'VisionCamera_1.png', 'photo.jpg', 'ph_abc.jpg', 'VisionCamera_1.jpg.tmp', 'x/VisionCamera_1.jpg', 'VisionCamera_/..']) {
      expect([name, CAPTURE_TEMP_NAME.test(name)]).toEqual([name, false]);
    }
  });

  test('other empty files, other extensions and DIRECTORIES in the cache are left alone', async () => {
    const cache = fakeCache([
      { name: 'VisionCamera_1.jpg', size: 0 },
      { name: 'empty.txt', size: 0 },
      { name: 'ph_abc.jpg', size: 0 },
      { name: 'VisionCamera_dir.jpg', size: 0, isFile: false },
      { name: 'image_cache', size: 0, isFile: false },
    ]);
    await expect(sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: cache.fs }), activity: idle })).resolves.toBe(1);
    expect(cache.names()).toEqual(['VisionCamera_dir.jpg', 'empty.txt', 'image_cache', 'ph_abc.jpg']);
  });

  test('it only lists the cache folder (never the staging folder with the observation\'s photos)', async () => {
    const cache = fakeCache([{ name: 'VisionCamera_1.jpg', size: 0 }]);
    await sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: cache.fs }), activity: idle });
    expect(cache.listDir).toHaveBeenCalledTimes(1);
    expect(cache.listDir).toHaveBeenCalledWith(CACHE);
    expect(cache.unlink.mock.calls.every(([path]) => path.startsWith(`${CACHE}/VisionCamera_`))).toBe(true);
  });
});

describe('it never disturbs a capture', () => {
  test('while a capture is running the sweep does nothing (its own temp file is empty until it finishes)', async () => {
    const cache = fakeCache([{ name: 'VisionCamera_live.jpg', size: 0 }]);
    const listed = await sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: cache.fs }), activity: () => ({ inFlight: true, epoch: 1 }) });
    expect(listed).toBe(0);
    expect(cache.listDir).not.toHaveBeenCalled();
    expect(cache.unlink).not.toHaveBeenCalled();
    expect(cache.names()).toEqual(['VisionCamera_live.jpg']);
  });

  test('a capture that STARTS while the cache is being listed stops the sweep: nothing is deleted', async () => {
    const cache = fakeCache([{ name: 'VisionCamera_new.jpg', size: 0 }]);
    let epoch = 0;
    const slowList = jest.fn(async (dir: string) => {
      epoch += 1; // a capture starts during the listing (its empty temp file may be in the result)
      return cache.fs.listDir(dir);
    });
    const fs: CaptureTempFs = { ...cache.fs, listDir: slowList };
    const removed = await sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: fs }), activity: () => ({ inFlight: false, epoch }) });
    expect(removed).toBe(0);
    expect(cache.unlink).not.toHaveBeenCalled();
    expect(cache.names()).toEqual(['VisionCamera_new.jpg']);
  });

  test('a capture that starts BETWEEN two deletions stops the rest', async () => {
    const cache = fakeCache([
      { name: 'VisionCamera_a.jpg', size: 0 },
      { name: 'VisionCamera_b.jpg', size: 0 },
      { name: 'VisionCamera_c.jpg', size: 0 },
    ]);
    let epoch = 0;
    const unlink = jest.fn(async (path: string) => {
      await cache.fs.unlink(path);
      epoch += 1; // a capture started right after the first deletion
    });
    const fs: CaptureTempFs = { ...cache.fs, unlink };
    const removed = await sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: fs }), activity: () => ({ inFlight: false, epoch }) });
    expect(removed).toBe(1);
    expect(cache.names()).toHaveLength(2);
  });

  test('with the REAL registry: a capture in flight blocks the sweep, and once it has finished the empty file can be removed', async () => {
    const cache = fakeCache([{ name: 'VisionCamera_1.jpg', size: 0 }]);
    let release!: () => void;
    setCaptureController({
      capture: () =>
        new Promise((_resolve, reject) => {
          release = () => reject(new Error('aborted'));
        }),
    });
    const running = requestRawCapture({ flash: 'off' });
    expect(captureActivity()).toEqual({ inFlight: true, epoch: 1 });
    await expect(sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: cache.fs }) })).resolves.toBe(0);
    expect(cache.names()).toEqual(['VisionCamera_1.jpg']);

    release();
    await expect(running).resolves.toEqual({ kind: 'failed', message: 'aborted' });
    expect(captureActivity().inFlight).toBe(false);
    await expect(sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: cache.fs }) })).resolves.toBe(1);
    expect(cache.names()).toEqual([]);
  });

  test('the registry counts every capture it starts, and the counter is reset for tests', async () => {
    setCaptureController({ capture: async () => ({ filePath: '/x.jpg', width: 1, height: 1, orientation: null, isMirrored: null }) });
    await requestRawCapture({ flash: 'off' });
    await requestRawCapture({ flash: 'off' });
    expect(captureActivity().epoch).toBe(2);
    resetCaptureControllerForTests();
    expect(captureActivity()).toEqual({ inFlight: false, epoch: 0 });
  });
});

describe('it never throws', () => {
  test('the file system cannot be loaded', async () => {
    await expect(sweepEmptyCaptureTemps({ loadFs: () => ({ ok: false, error: 'no fs' }), activity: idle })).resolves.toBe(0);
  });

  test('the listing fails', async () => {
    const cache = fakeCache([]);
    const fs: CaptureTempFs = { ...cache.fs, listDir: async () => { throw new Error('EACCES'); } };
    await expect(sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: fs }), activity: idle })).resolves.toBe(0);
  });

  test('one deletion fails: the others still go and the failure is not an error', async () => {
    const cache = fakeCache([
      { name: 'VisionCamera_a.jpg', size: 0 },
      { name: 'VisionCamera_b.jpg', size: 0 },
    ]);
    const unlink = jest.fn(async (path: string) => {
      if (path.endsWith('_a.jpg')) throw new Error('EBUSY');
      await cache.fs.unlink(path);
    });
    const fs: CaptureTempFs = { ...cache.fs, unlink };
    await expect(sweepEmptyCaptureTemps({ loadFs: () => ({ ok: true, value: fs }), activity: idle })).resolves.toBe(1);
    expect(cache.names()).toEqual(['VisionCamera_a.jpg']);
  });

  test('a throwing activity reader is contained', async () => {
    await expect(
      sweepEmptyCaptureTemps({
        loadFs: () => ({ ok: true, value: fakeCache([]).fs }),
        activity: () => {
          throw new Error('boom');
        },
      }),
    ).resolves.toBe(0);
  });
});

describe('the capture handler sweeps after a capture that produced no photo', () => {
  const photo = { id: 'p1', uri: 'file:///staged/p1.jpg' } as unknown as Extract<CapturePipelineResult, { kind: 'captured' }>['photo'];

  function handlerWith(result: CapturePipelineResult) {
    const pipeline: CapturePipeline = { capture: jest.fn(async () => result), cancel: jest.fn(), isRunning: () => false };
    const sweepTemps = jest.fn(async () => 1);
    const handler = createCameraCaptureHandler({ pipeline, sweepTemps });
    return { handler, sweepTemps };
  }

  const flush = async () => {
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
  };

  test.each([
    ['captureFailed', { kind: 'captureFailed' }],
    ['cancelled', { kind: 'cancelled' }],
    ['invalidPhoto', { kind: 'invalidPhoto', reason: 'notJpeg', tempRemoved: true }],
    ['storageFailed', { kind: 'storageFailed', reason: 'unexpected', tempRemoved: true }],
  ] as const)('after %s', async (_name, result) => {
    const { handler, sweepTemps } = handlerWith(result as unknown as CapturePipelineResult);
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    await flush();
    expect(sweepTemps).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['captured', { kind: 'captured', photo }],
    ['busy', { kind: 'busy' }],
    ['noController', { kind: 'noController' }],
  ] as const)('NOT after %s (no native capture was interrupted)', async (_name, result) => {
    const { handler, sweepTemps } = handlerWith(result as unknown as CapturePipelineResult);
    await handler.capture({ flash: 'off' });
    await flush();
    expect(sweepTemps).not.toHaveBeenCalled();
  });

  test('a sweep that rejects or throws never reaches the capture result', async () => {
    const pipeline: CapturePipeline = { capture: jest.fn(async () => ({ kind: 'captureFailed' }) as CapturePipelineResult), cancel: jest.fn(), isRunning: () => false };
    const handler = createCameraCaptureHandler({
      pipeline,
      sweepTemps: () => {
        throw new Error('sweep boom');
      },
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    await flush();
  });
});
