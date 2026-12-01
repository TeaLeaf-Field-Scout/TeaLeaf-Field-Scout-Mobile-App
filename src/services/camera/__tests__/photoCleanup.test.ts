import type { CameraFs } from '../cameraFs';
import {
  cleanupPhotoArtifacts,
  cleanupSessionPhotos,
  createSessionPhotoCleanupWatcher,
} from '../photoCleanup';
import type { PhotoRef, SessionPhotoSnapshot } from '../photoCleanup';
import type { StagedPhotoMetadata } from '../photoMetadata';
import { getPhotoMetadata, photoMetadataCount, resetPhotoMetadataStoreForTests, setPhotoMetadata } from '../photoMetadataStore';

/**
 * C6.6: the cleanup service. Pure: an in-memory file system, the real metadata store and (for the watcher) a fake session
 * store. The watcher over the REAL session store, and the production wiring, are in
 * `observations/__tests__/sessionPhotoCleanup.test.ts`.
 */
const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;
declare const process: { on(event: string, listener: (reason: unknown) => void): void; off(event: string, listener: (reason: unknown) => void): void };

const ROOT = '/data/user/0/app/files';
const STAGING = `${ROOT}/photos/staging`;

const uriOf = (id: string) => `file://${STAGING}/${id}.jpg`;
const pathOf = (id: string) => `${STAGING}/${id}.jpg`;
const ref = (id: string): PhotoRef => ({ id, uri: uriOf(id) });
const meta = (id: string): StagedPhotoMetadata => ({
  id,
  uri: uriOf(id),
  width: 10,
  height: 20,
  sizeBytes: 30,
  mimeType: 'image/jpeg',
  capturedAt: '2026-11-20T12:00:00.000Z',
  orientation: null,
  isMirrored: null,
  flash: 'auto',
});

/** In-memory file system; `failUnlinkFor` makes deleting those paths throw. */
function memoryFs(initial: string[], options: { failUnlinkFor?: string[]; failExists?: boolean } = {}) {
  const store = new Map<string, number>(initial.map(path => [path, 100]));
  const unlinkCalls: string[] = [];
  const fs: CameraFs = {
    privateRoot: ROOT,
    exists: async path => {
      if (options.failExists) throw new Error('io');
      return store.has(path);
    },
    size: async path => store.get(path) ?? 0,
    readBase64: async () => '/9j/',
    mkdir: async () => undefined,
    moveFile: async () => undefined,
    unlink: async path => {
      unlinkCalls.push(path);
      if (options.failUnlinkFor?.includes(path)) throw new Error('io');
      store.delete(path);
    },
  };
  return { fs, store, unlinkCalls };
}

const loader = (fs: CameraFs) => () => ({ ok: true as const, value: fs });

beforeEach(() => {
  resetPhotoMetadataStoreForTests();
  for (const value of Object.values(RNFS)) {
    if (typeof value === 'function') value.mockClear();
  }
});

describe('cleanupPhotoArtifacts', () => {
  test('removes the photo\'s metadata AND its staged file, and says so', async () => {
    setPhotoMetadata(meta('a'));
    const { fs, store } = memoryFs([pathOf('a')]);
    await expect(cleanupPhotoArtifacts(ref('a'), { loadFs: loader(fs) })).resolves.toEqual({ metadataRemoved: true, fileRemoved: true });
    expect(getPhotoMetadata('a')).toBeUndefined();
    expect(store.has(pathOf('a'))).toBe(false);
  });

  test('other photos are untouched: their metadata and files stay exactly as they were', async () => {
    setPhotoMetadata(meta('a'));
    setPhotoMetadata(meta('b'));
    const { fs, store } = memoryFs([pathOf('a'), pathOf('b')]);
    await cleanupPhotoArtifacts(ref('a'), { loadFs: loader(fs) });
    expect(getPhotoMetadata('b')).toEqual(meta('b'));
    expect(store.has(pathOf('b'))).toBe(true);
    expect(photoMetadataCount()).toBe(1);
  });

  test('is idempotent: repeating it is safe and still reports the photo as gone', async () => {
    setPhotoMetadata(meta('a'));
    const { fs } = memoryFs([pathOf('a')]);
    await cleanupPhotoArtifacts(ref('a'), { loadFs: loader(fs) });
    await expect(cleanupPhotoArtifacts(ref('a'), { loadFs: loader(fs) })).resolves.toEqual({ metadataRemoved: true, fileRemoved: true });
  });

  test('a photo that never had metadata is not an error (metadata counts as removed: it is absent)', async () => {
    const { fs } = memoryFs([pathOf('a')]);
    await expect(cleanupPhotoArtifacts(ref('a'), { loadFs: loader(fs) })).resolves.toEqual({ metadataRemoved: true, fileRemoved: true });
  });

  test('FILE DELETION FAILURE: the metadata is still removed, the file is reported "not removed" (a possible orphan), nothing throws', async () => {
    setPhotoMetadata(meta('a'));
    const { fs, store } = memoryFs([pathOf('a')], { failUnlinkFor: [pathOf('a')] });
    await expect(cleanupPhotoArtifacts(ref('a'), { loadFs: loader(fs) })).resolves.toEqual({ metadataRemoved: true, fileRemoved: false });
    expect(getPhotoMetadata('a')).toBeUndefined();
    expect(store.has(pathOf('a'))).toBe(true); // the orphan
  });

  test('a file system that cannot even be checked: reported not removed, never thrown', async () => {
    setPhotoMetadata(meta('a'));
    const { fs } = memoryFs([pathOf('a')], { failExists: true });
    await expect(cleanupPhotoArtifacts(ref('a'), { loadFs: loader(fs) })).resolves.toEqual({ metadataRemoved: true, fileRemoved: false });
  });

  test('the file-system LOADER failing or throwing: metadata removed, file not removed, never thrown', async () => {
    setPhotoMetadata(meta('a'));
    await expect(cleanupPhotoArtifacts(ref('a'), { loadFs: () => ({ ok: false, error: 'no fs' }) })).resolves.toEqual({
      metadataRemoved: true,
      fileRemoved: false,
    });
    setPhotoMetadata(meta('b'));
    await expect(
      cleanupPhotoArtifacts(ref('b'), {
        loadFs: () => {
          throw new Error('loader bug');
        },
      }),
    ).resolves.toEqual({ metadataRemoved: true, fileRemoved: false });
  });

  test.each([
    ['a file outside the staging folder', 'file:///data/user/0/app/files/other/a.jpg'],
    ['a path that climbs out of it', `file://${STAGING}/../a.jpg`],
    ['a nested path', `file://${STAGING}/sub/a.jpg`],
    ['a non-jpeg name', `file://${STAGING}/a.png`],
    ['an opaque reference', 'ref'],
  ])('NEVER deletes %s: nothing is unlinked and the file is reported not removed', async (_name, uri) => {
    setPhotoMetadata(meta('a'));
    const outside = ['/data/user/0/app/files/other/a.jpg', `${STAGING}/a.png`, `${STAGING}/sub/a.jpg`, `${ROOT}/photos/a.jpg`];
    const { fs, store, unlinkCalls } = memoryFs(outside);
    await expect(cleanupPhotoArtifacts({ id: 'a', uri }, { loadFs: loader(fs) })).resolves.toEqual({ metadataRemoved: true, fileRemoved: false });
    expect(unlinkCalls).toEqual([]);
    expect(store.size).toBe(outside.length);
  });
});

describe('cleanupSessionPhotos', () => {
  test('cleans every photo of the list and counts what happened', async () => {
    for (const id of ['a', 'b', 'c']) setPhotoMetadata(meta(id));
    const { fs, store } = memoryFs([pathOf('a'), pathOf('b'), pathOf('c')]);
    await expect(cleanupSessionPhotos([ref('a'), ref('b'), ref('c')], { loadFs: loader(fs) })).resolves.toEqual({
      photos: 3,
      metadataRemoved: 3,
      filesRemoved: 3,
      filesNotRemoved: 0,
    });
    expect(store.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
  });

  test('one failing file does not stop the others: the rest are cleaned and the failure is counted', async () => {
    for (const id of ['a', 'b', 'c']) setPhotoMetadata(meta(id));
    const { fs, store } = memoryFs([pathOf('a'), pathOf('b'), pathOf('c')], { failUnlinkFor: [pathOf('b')] });
    await expect(cleanupSessionPhotos([ref('a'), ref('b'), ref('c')], { loadFs: loader(fs) })).resolves.toEqual({
      photos: 3,
      metadataRemoved: 3,
      filesRemoved: 2,
      filesNotRemoved: 1,
    });
    expect([...store.keys()]).toEqual([pathOf('b')]);
  });

  test('an empty list is fine, and repeating a cleanup is safe', async () => {
    const { fs } = memoryFs([]);
    await expect(cleanupSessionPhotos([], { loadFs: loader(fs) })).resolves.toEqual({ photos: 0, metadataRemoved: 0, filesRemoved: 0, filesNotRemoved: 0 });
    setPhotoMetadata(meta('a'));
    const files = memoryFs([pathOf('a')]);
    await cleanupSessionPhotos([ref('a')], { loadFs: loader(files.fs) });
    await expect(cleanupSessionPhotos([ref('a')], { loadFs: loader(files.fs) })).resolves.toMatchObject({ photos: 1, metadataRemoved: 1, filesRemoved: 1 });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('the session cleanup watcher (with a fake session store)', () => {
  /** A store that notifies like the real one: synchronously, after every change, with no arguments. */
  function fakeStore() {
    let current: SessionPhotoSnapshot = { sessionId: null, photos: [] };
    const listeners = new Set<() => void>();
    return {
      set(next: SessionPhotoSnapshot) {
        current = next;
        [...listeners].forEach(listener => listener());
      },
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      snapshot: () => current,
      listenerCount: () => listeners.size,
    };
  }
  const session = (id: string | null, ...photoIds: string[]): SessionPhotoSnapshot => ({ sessionId: id, photos: photoIds.map(ref) });
  const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

  test('a session that ends is cleaned with the photos it had BEFORE it ended (the store no longer has them)', async () => {
    const store = fakeStore();
    const cleanup = jest.fn();
    const watcher = createSessionPhotoCleanupWatcher({ ...store, cleanup });
    watcher.start();
    store.set(session('A'));
    store.set(session('A', 'a1'));
    store.set(session('A', 'a1', 'a2'));
    store.set(session(null)); // discarded: the store's state has no photos any more
    expect(store.snapshot().photos).toEqual([]);
    await flush();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(cleanup.mock.calls[0][0]).toEqual([ref('a1'), ref('a2')]);
  });

  test('a REPLACEMENT session is never cleaned: only the ended session\'s photos are', async () => {
    const store = fakeStore();
    const cleanup = jest.fn();
    createSessionPhotoCleanupWatcher({ ...store, cleanup }).start();
    store.set(session('A', 'a1'));
    store.set(session(null));
    store.set(session('B', 'b1'));
    store.set(session('B', 'b1', 'b2'));
    await flush();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(cleanup.mock.calls[0][0]).toEqual([ref('a1')]);
  });

  test('B replacing A with no change in between (a different id at once) cleans A, never B', async () => {
    const store = fakeStore();
    const cleanup = jest.fn();
    createSessionPhotoCleanupWatcher({ ...store, cleanup }).start();
    store.set(session('A', 'a1'));
    store.set(session('B', 'b1'));
    await flush();
    expect(cleanup.mock.calls.map(call => call[0])).toEqual([[ref('a1')]]);
  });

  test('removing or replacing a photo INSIDE the session cleans nothing (those paths clean their own photo)', async () => {
    const store = fakeStore();
    const cleanup = jest.fn();
    createSessionPhotoCleanupWatcher({ ...store, cleanup }).start();
    store.set(session('A', 'a1', 'a2'));
    store.set(session('A', 'a1')); // a2 removed
    store.set(session('A', 'a3')); // a1 replaced by a3
    await flush();
    expect(cleanup).not.toHaveBeenCalled();
    store.set(session(null));
    await flush();
    expect(cleanup.mock.calls[0][0]).toEqual([ref('a3')]); // the LATEST list, not an old one
  });

  test('photos that already exist when it starts are covered (the first snapshot is taken at start)', async () => {
    const store = fakeStore();
    store.set(session('A', 'a1', 'a2'));
    const cleanup = jest.fn();
    createSessionPhotoCleanupWatcher({ ...store, cleanup }).start();
    store.set(session(null));
    await flush();
    expect(cleanup.mock.calls[0][0]).toEqual([ref('a1'), ref('a2')]);
  });

  test('IDEMPOTENT: repeated notifications of the same state, and a session that ends twice, clean once', async () => {
    const store = fakeStore();
    const cleanup = jest.fn();
    createSessionPhotoCleanupWatcher({ ...store, cleanup }).start();
    store.set(session('A', 'a1'));
    store.set(session('A', 'a1'));
    store.set(session(null));
    store.set(session(null));
    store.set(session(null));
    await flush();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  test('a session that ended with no photos cleans nothing', async () => {
    const store = fakeStore();
    const cleanup = jest.fn();
    createSessionPhotoCleanupWatcher({ ...store, cleanup }).start();
    store.set(session('A'));
    store.set(session(null));
    await flush();
    expect(cleanup).not.toHaveBeenCalled();
  });

  test('starting twice subscribes once; stop unsubscribes and cleans nothing afterwards', async () => {
    const store = fakeStore();
    const cleanup = jest.fn();
    const watcher = createSessionPhotoCleanupWatcher({ ...store, cleanup });
    watcher.start();
    watcher.start();
    expect(store.listenerCount()).toBe(1);
    expect(watcher.isRunning()).toBe(true);
    store.set(session('A', 'a1'));
    watcher.stop();
    expect(watcher.isRunning()).toBe(false);
    expect(store.listenerCount()).toBe(0);
    store.set(session(null));
    await flush();
    expect(cleanup).not.toHaveBeenCalled();
  });

  test('a cleanup that throws or rejects never reaches the store: the listener returns normally and nothing is unhandled', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      for (const cleanup of [
        () => {
          throw new Error('sync boom');
        },
        () => Promise.reject(new Error('async boom')),
      ]) {
        const store = fakeStore();
        createSessionPhotoCleanupWatcher({ ...store, cleanup }).start();
        store.set(session('A', 'a1'));
        expect(() => store.set(session(null))).not.toThrow();
        await flush();
      }
      await flush();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
    expect(unhandled).toEqual([]);
  });

  test('a snapshot function that throws is swallowed (the store is never broken), and the watcher keeps working afterwards', async () => {
    const store = fakeStore();
    const cleanup = jest.fn();
    let broken = false;
    createSessionPhotoCleanupWatcher({
      subscribe: store.subscribe,
      snapshot: () => {
        if (broken) throw new Error('snapshot bug');
        return store.snapshot();
      },
      cleanup,
    }).start();
    store.set(session('A', 'a1'));
    broken = true;
    expect(() => store.set(session('A', 'a1', 'a2'))).not.toThrow();
    broken = false;
    store.set(session(null));
    await flush();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  test('with no cleanup injected the REAL cleanup runs: the metadata is removed and the staged file is deleted through the file system', async () => {
    // The RNFS stand-in's private root is /data/user/0/mock/files, so a staged photo of this run lives under it.
    const mockUri = 'file:///data/user/0/mock/files/photos/staging/a1.jpg';
    setPhotoMetadata({ ...meta('a1'), uri: mockUri });
    const store = fakeStore();
    createSessionPhotoCleanupWatcher({ subscribe: store.subscribe, snapshot: store.snapshot }).start();
    store.set({ sessionId: 'A', photos: [{ id: 'a1', uri: mockUri }] });
    store.set(session(null));
    await flush();
    await flush();
    expect(getPhotoMetadata('a1')).toBeUndefined();
    expect(RNFS.unlink).toHaveBeenCalledWith('/data/user/0/mock/files/photos/staging/a1.jpg');
  });
});
