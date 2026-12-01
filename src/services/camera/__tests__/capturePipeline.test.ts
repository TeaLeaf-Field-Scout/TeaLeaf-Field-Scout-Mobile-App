import type { CameraFs } from '../cameraFs';
import { createCapturePipeline } from '../capturePipeline';
import type { CapturePipelineDeps } from '../capturePipeline';
import type { RawCaptureOutcome } from '../captureControllerRegistry';

const ROOT = '/data/user/0/app/files';
const STAGING = `${ROOT}/photos/staging`;
const TEMP = '/data/user/0/app/cache/raw1.jpg';
const NOW = Date.UTC(2026, 10, 20, 12, 0, 0, 0);

interface FsOptions {
  failOn?: 'mkdir' | 'moveFile' | 'size';
  head?: string;
  /** Called when the file system is first touched (lets a test cancel "during" validation). */
  onTouch?: () => void;
}

/** In-memory file system: path -> size. Heads default to a JPEG signature. */
function memoryFs(files: Record<string, number>, options: FsOptions = {}) {
  const store = new Map<string, number>(Object.entries(files));
  const unlinked: string[] = [];
  const fs: CameraFs = {
    privateRoot: ROOT,
    exists: async path => {
      options.onTouch?.();
      return store.has(path);
    },
    size: async path => {
      if (options.failOn === 'size') throw new Error('io');
      const size = store.get(path);
      if (size === undefined) throw new Error('ENOENT');
      return size;
    },
    readBase64: async () => options.head ?? '/9j/',
    mkdir: async () => {
      if (options.failOn === 'mkdir') throw new Error('io');
    },
    moveFile: async (from, to) => {
      if (options.failOn === 'moveFile') throw new Error('io');
      const size = store.get(from);
      if (size === undefined) throw new Error('ENOENT');
      store.set(to, size);
      store.delete(from);
    },
    unlink: async path => {
      unlinked.push(path);
      store.delete(path);
    },
  };
  return { fs, store, unlinked };
}

const rawFile = (overrides: Record<string, unknown> = {}): RawCaptureOutcome => ({
  kind: 'captured',
  file: { filePath: TEMP, width: 1440, height: 1920, orientation: 'right', isMirrored: false, ...overrides },
});

function pipelineWith(fs: CameraFs | null, outcome: RawCaptureOutcome | (() => Promise<RawCaptureOutcome>), extra: Partial<CapturePipelineDeps> = {}) {
  const requestCapture = jest.fn(typeof outcome === 'function' ? outcome : async () => outcome);
  let n = 0;
  const pipeline = createCapturePipeline({
    requestCapture,
    loadFs: () => (fs === null ? { ok: false, error: 'no fs' } : { ok: true, value: fs }),
    newId: () => `id${(n += 1)}`,
    now: () => NOW,
    ...extra,
  });
  return { pipeline, requestCapture };
}

describe('capture pipeline: success', () => {
  test('validates, stages and answers the photo with a file:// URI and full metadata', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 187_000 });
    const { pipeline, requestCapture } = pipelineWith(fs, rawFile());
    const result = await pipeline.capture({ flash: 'on' });
    expect(result).toEqual({
      kind: 'captured',
      photo: {
        id: 'id1',
        uri: `file://${STAGING}/id1.jpg`,
        width: 1440,
        height: 1920,
        sizeBytes: 187_000,
        mimeType: 'image/jpeg',
        capturedAt: '2026-11-20T12:00:00.000Z',
        orientation: 'right',
        isMirrored: false,
        flash: 'on',
      },
    });
    expect(requestCapture).toHaveBeenCalledWith({ flash: 'on' });
    expect(store.get(`${STAGING}/id1.jpg`)).toBe(187_000);
    expect(store.has(TEMP)).toBe(false);
  });

  test('orientation and mirroring the library reported are propagated; null stays null', async () => {
    for (const [orientation, isMirrored] of [['up', true], ['down', false], ['left', true]] as const) {
      const { fs } = memoryFs({ [TEMP]: 10 });
      const { pipeline } = pipelineWith(fs, rawFile({ orientation, isMirrored }));
      await expect(pipeline.capture({ flash: 'off' })).resolves.toMatchObject({ photo: { orientation, isMirrored } });
    }
    const { fs } = memoryFs({ [TEMP]: 10 });
    const { pipeline } = pipelineWith(fs, rawFile({ orientation: null, isMirrored: null }));
    await expect(pipeline.capture({ flash: 'off' })).resolves.toMatchObject({ photo: { orientation: null, isMirrored: null } });
  });

  test('the flash mode REQUESTED is recorded for each of off, auto and on', async () => {
    for (const flash of ['off', 'auto', 'on'] as const) {
      const { fs } = memoryFs({ [TEMP]: 10 });
      const { pipeline } = pipelineWith(fs, rawFile());
      await expect(pipeline.capture({ flash })).resolves.toMatchObject({ photo: { flash } });
    }
  });

  test('the capture time is taken when the native capture returned (before validation and staging)', async () => {
    const { fs } = memoryFs({ [TEMP]: 10 });
    const times = [NOW, NOW + 5_000, NOW + 9_000];
    const { pipeline } = pipelineWith(fs, rawFile(), { now: () => times.shift() ?? 0 });
    await expect(pipeline.capture({ flash: 'off' })).resolves.toMatchObject({ photo: { capturedAt: '2026-11-20T12:00:00.000Z' } });
  });

  test('the public result never contains an absolute temp or staging path outside the URI, GPS or any other id', async () => {
    const { fs } = memoryFs({ [TEMP]: 10 });
    const { pipeline } = pipelineWith(fs, rawFile());
    const result = await pipeline.capture({ flash: 'off' });
    if (result.kind !== 'captured') throw new Error('expected a photo');
    const { uri, ...rest } = result.photo;
    expect(uri.startsWith('file:///')).toBe(true);
    const text = JSON.stringify(rest);
    expect(text).not.toContain('/data/');
    expect(text).not.toContain('raw1');
    expect(Object.keys(rest)).not.toEqual(expect.arrayContaining(['latitude']));
    for (const key of ['gps', 'location', 'latitude', 'longitude', 'workspaceId', 'observationId', 'backendId', 'filePath']) {
      expect(Object.keys(result.photo)).not.toContain(key);
    }
  });

  test('the default id generator makes file-name-safe ids that differ', async () => {
    const a = memoryFs({ [TEMP]: 10 });
    const b = memoryFs({ [TEMP]: 10 });
    const ids: string[] = [];
    for (const { fs } of [a, b]) {
      const pipeline = createCapturePipeline({
        requestCapture: async () => rawFile(),
        loadFs: () => ({ ok: true, value: fs }),
        now: () => NOW,
      });
      const result = await pipeline.capture({ flash: 'off' });
      if (result.kind !== 'captured') throw new Error('expected a photo');
      ids.push(result.photo.id);
    }
    expect(ids[0]).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe('capture pipeline: raw outcomes', () => {
  test.each([
    [{ kind: 'noController' }, { kind: 'noController' }],
    [{ kind: 'busy' }, { kind: 'busy' }],
    [{ kind: 'failed', message: '/data/user/0/app/cache/secret.jpg exploded' }, { kind: 'captureFailed' }],
  ] as Array<[RawCaptureOutcome, unknown]>)('%j -> %j (no library message or path leaks)', async (outcome, expected) => {
    const { fs, store } = memoryFs({});
    const { pipeline } = pipelineWith(fs, outcome);
    await expect(pipeline.capture({ flash: 'auto' })).resolves.toEqual(expected);
    expect(store.size).toBe(0);
  });

  test('a throwing capture dependency never escapes', async () => {
    const { fs } = memoryFs({});
    const { pipeline } = pipelineWith(fs, async () => {
      throw new Error('boom');
    });
    await expect(pipeline.capture({ flash: 'auto' })).resolves.toEqual({ kind: 'storageFailed', reason: 'unexpected', tempRemoved: true });
  });
});

describe('capture pipeline: validation failures clean up the temp file', () => {
  test.each([
    ['empty file', { [TEMP]: 0 }, {}, 'empty'],
    ['not a JPEG', { [TEMP]: 50 }, { head: 'iVBO' }, 'notJpeg'],
    ['missing file', {}, {}, 'missing'],
    ['unreadable', { [TEMP]: 50 }, { failOn: 'size' as const }, 'unreadable'],
  ])('%s', async (_name, files, options, reason) => {
    const { fs, store, unlinked } = memoryFs(files, options);
    const { pipeline } = pipelineWith(fs, rawFile());
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'invalidPhoto', reason, tempRemoved: true });
    expect(store.has(TEMP)).toBe(false);
    expect(store.size).toBe(0);
    if (reason !== 'missing') expect(unlinked).toContain(TEMP);
  });

  test('invalid dimensions are rejected and the temp file removed', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 50 });
    const { pipeline } = pipelineWith(fs, rawFile({ width: 0 }));
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'invalidPhoto', reason: 'badDimensions', tempRemoved: true });
    expect(store.size).toBe(0);
  });

  test('an unavailable file system is reported without throwing (nothing can be cleaned)', async () => {
    const { pipeline } = pipelineWith(null, rawFile());
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'invalidPhoto', reason: 'fsUnavailable', tempRemoved: false });
  });
});

describe('capture pipeline: staging failures', () => {
  test.each([
    ['mkdir', 'storageUnavailable'],
    ['moveFile', 'moveFailed'],
  ] as const)('%s failure -> %s, temp file removed, nothing staged', async (failOn, reason) => {
    const { fs, store } = memoryFs({ [TEMP]: 10 }, { failOn });
    const { pipeline } = pipelineWith(fs, rawFile());
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'storageFailed', reason, tempRemoved: true });
    expect(store.size).toBe(0);
  });

  test('an existing photo with the same id is never overwritten (the next id is used)', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 10, [`${STAGING}/id1.jpg`]: 99 });
    const { pipeline } = pipelineWith(fs, rawFile());
    await expect(pipeline.capture({ flash: 'off' })).resolves.toMatchObject({ photo: { id: 'id2' } });
    expect(store.get(`${STAGING}/id1.jpg`)).toBe(99);
  });
});

describe('capture pipeline: single flight, cancellation and late results', () => {
  function deferred() {
    let resolve!: (value: RawCaptureOutcome) => void;
    const promise = new Promise<RawCaptureOutcome>(r => {
      resolve = r;
    });
    return { promise, resolve };
  }

  test('a second capture while one is running answers busy and does not start another native capture', async () => {
    const { fs } = memoryFs({ [TEMP]: 10 });
    const gate = deferred();
    const { pipeline, requestCapture } = pipelineWith(fs, () => gate.promise);
    const first = pipeline.capture({ flash: 'off' });
    expect(pipeline.isRunning()).toBe(true);
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'busy' });
    expect(requestCapture).toHaveBeenCalledTimes(1);
    gate.resolve(rawFile());
    await expect(first).resolves.toMatchObject({ kind: 'captured' });
    expect(pipeline.isRunning()).toBe(false);
  });

  test('a new capture is allowed after one finishes, including after a failure', async () => {
    const { fs } = memoryFs({ [TEMP]: 10 });
    const outcomes: RawCaptureOutcome[] = [{ kind: 'failed', message: 'x' }, rawFile()];
    const { pipeline } = pipelineWith(fs, async () => outcomes.shift() as RawCaptureOutcome);
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'captureFailed' });
    await expect(pipeline.capture({ flash: 'off' })).resolves.toMatchObject({ kind: 'captured' });
  });

  test('cancelled while the native capture is running: the LATE file is removed and the result is cancelled', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 10 });
    const gate = deferred();
    const { pipeline } = pipelineWith(fs, () => gate.promise);
    const run = pipeline.capture({ flash: 'off' });
    pipeline.cancel();
    // The cancelled run is still waiting for the native capture, so a new one is busy.
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'busy' });
    gate.resolve(rawFile());
    await expect(run).resolves.toEqual({ kind: 'cancelled' });
    expect(store.size).toBe(0);
    expect(pipeline.isRunning()).toBe(false);
  });

  test('cancelled during validation: nothing is staged and the temp file is removed', async () => {
    let pipelineRef: { cancel(): void } | null = null;
    let touched = 0;
    const { fs, store } = memoryFs({ [TEMP]: 10 }, { onTouch: () => { touched += 1; if (touched === 1) pipelineRef?.cancel(); } });
    const { pipeline } = pipelineWith(fs, rawFile());
    pipelineRef = pipeline;
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'cancelled' });
    expect(store.size).toBe(0);
  });

  test('cancelled during staging: the staged photo is removed again and the result is cancelled', async () => {
    let pipelineRef: { cancel(): void } | null = null;
    const { fs, store } = memoryFs({ [TEMP]: 10 });
    const original = fs.moveFile;
    fs.moveFile = async (from, to) => {
      await original(from, to);
      pipelineRef?.cancel();
    };
    const { pipeline } = pipelineWith(fs, rawFile());
    pipelineRef = pipeline;
    await expect(pipeline.capture({ flash: 'off' })).resolves.toEqual({ kind: 'cancelled' });
    expect(store.size).toBe(0);
  });

  test('cancel with nothing running does nothing, and does not cancel the next capture', async () => {
    const { fs } = memoryFs({ [TEMP]: 10 });
    const { pipeline } = pipelineWith(fs, rawFile());
    pipeline.cancel();
    await expect(pipeline.capture({ flash: 'off' })).resolves.toMatchObject({ kind: 'captured' });
  });

  test('a late native FAILURE after cancel is simply reported, with no cleanup needed', async () => {
    const { fs } = memoryFs({});
    const gate = deferred();
    const { pipeline } = pipelineWith(fs, () => gate.promise);
    const run = pipeline.capture({ flash: 'off' });
    pipeline.cancel();
    gate.resolve({ kind: 'failed', message: 'x' });
    await expect(run).resolves.toEqual({ kind: 'captureFailed' });
  });
});
