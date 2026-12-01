import { cleanupSessionPhotos } from '../../../services/camera/photoCleanup';
import type { PhotoRef } from '../../../services/camera/photoCleanup';
import type { StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import {
  getPhotoMetadata,
  hasPhotoMetadata,
  photoMetadataCount,
  resetPhotoMetadataStoreForTests,
} from '../../../services/camera/photoMetadataStore';
import {
  activeCaptureSessionId,
  createCapturedPhotoRemover,
  deliverCapturedPhoto,
  startSessionPhotoCleanup,
  stopSessionPhotoCleanupForTests,
} from '../camera/cameraCaptureSink';
import {
  discardCaptureSession,
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  startCaptureSession,
  subscribeCaptureState,
} from '../capture/useCaptureSession';

/**
 * C6.6: cleaning a session's photos when the session is discarded or reset, through the REAL session store and the
 * production wiring (`startSessionPhotoCleanup`), with the file system behind the RNFS Jest stand-in made observable.
 *
 * It proves the mechanism the design depends on: the store keeps only its CURRENT state (after a discard the photos are
 * gone from it) and notifies synchronously after every change, so a subscriber that remembers the photos at each
 * notification always holds the list from BEFORE the session ended.
 */
declare const process: { on(event: string, listener: (reason: unknown) => void): void; off(event: string, listener: (reason: unknown) => void): void };
const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;

const STAGING = '/data/user/0/mock/files/photos/staging';
const pathOf = (id: string) => `${STAGING}/${id}.jpg`;
const uriOf = (id: string) => `file://${STAGING}/${id}.jpg`;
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

let files = new Map<string, number>();
let unlinkCalls: string[] = [];
let failUnlink: Set<string> = new Set();
let gate: Promise<void> | null = null;

function installFakeFiles() {
  files = new Map();
  unlinkCalls = [];
  failUnlink = new Set();
  gate = null;
  (RNFS.exists as jest.Mock).mockImplementation(async (p: string) => files.has(p));
  (RNFS.stat as jest.Mock).mockImplementation(async (p: string) => ({ size: files.get(p) ?? 0 }));
  (RNFS.unlink as jest.Mock).mockImplementation(async (p: string) => {
    unlinkCalls.push(p);
    if (gate) await gate;
    if (failUnlink.has(p)) throw new Error('io');
    files.delete(p);
  });
}

const flush = async () => {
  for (let i = 0; i < 8; i += 1) await new Promise<void>(resolve => setTimeout(resolve, 0));
};
const items = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.photos.items : [];
};

/** A session whose photos were delivered through the sink, with their staged files present. */
function seed(photoIds: string[]) {
  startCaptureSession();
  const owner = activeCaptureSessionId();
  for (const id of photoIds) {
    files.set(pathOf(id), 100);
    deliverCapturedPhoto(meta(id), owner);
  }
  return owner;
}

beforeEach(() => {
  stopSessionPhotoCleanupForTests();
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
  installFakeFiles();
});

afterEach(() => {
  stopSessionPhotoCleanupForTests();
  resetCaptureSession();
});

// =====================================================================================================================
describe('the session store gives a subscriber what it needs (proof of the mechanism)', () => {
  test('a listener is called synchronously ONCE per accepted change, with no arguments, and not for a rejected action', () => {
    const calls: unknown[][] = [];
    const unsubscribe = subscribeCaptureState((...args: unknown[]) => {
      calls.push(args);
    });
    startCaptureSession(); // 1
    dispatchCapture({ type: 'photoAdded', photo: { id: 'a', uri: uriOf('a') }, now: 1 }); // 2
    dispatchCapture({ type: 'photoAdded', photo: { id: 'a', uri: uriOf('a') }, now: 2 }); // rejected: duplicate
    startCaptureSession(); // rejected: already active
    discardCaptureSession(); // 3
    expect(calls).toEqual([[], [], []]);
    unsubscribe();
    startCaptureSession();
    expect(calls).toHaveLength(3); // unsubscribed
  });

  test('after a discard the STORE has no photos (so a post-discard read alone is useless) but a snapshot taken at the previous notification still has them', () => {
    let remembered: readonly PhotoRef[] = [];
    let atDiscard: readonly PhotoRef[] | null = null;
    const unsubscribe = subscribeCaptureState(() => {
      const state = getCaptureState();
      if (state.kind === 'active') {
        remembered = state.session.photos.items.map(item => ({ id: item.id, uri: item.uri }));
      } else if (atDiscard === null) {
        atDiscard = remembered; // what we knew one change earlier
      }
    });
    seed(['a', 'b']);
    expect(getCaptureState().kind).toBe('active');
    discardCaptureSession();
    expect(getCaptureState()).toMatchObject({ kind: 'discarded' });
    expect(JSON.stringify(getCaptureState())).not.toContain(pathOf('a')); // the store itself kept no photo
    expect(atDiscard).toEqual([
      { id: 'a', uri: uriOf('a') },
      { id: 'b', uri: uriOf('b') },
    ]);
    unsubscribe();
  });
});

// =====================================================================================================================
describe('every way a session can end cleans ITS photos (production wiring)', () => {
  const expectAllGone = (photoIds: string[]) => {
    for (const id of photoIds) {
      expect(files.has(pathOf(id))).toBe(false);
      expect(hasPhotoMetadata(id)).toBe(false);
    }
    expect(photoMetadataCount()).toBe(0);
  };

  test.each([
    ['discardCaptureSession() (the Capture tab and Review screens call this)', () => discardCaptureSession()],
    ['resetCaptureSession()', () => resetCaptureSession()],
    ['dispatchCapture({ type: "discard" })', () => dispatchCapture({ type: 'discard', now: 5 })],
    ['dispatchCapture({ type: "reset" })', () => dispatchCapture({ type: 'reset' })],
  ] as const)('%s: all photos of the session are removed (files and metadata)', async (_name, end) => {
    startSessionPhotoCleanup();
    seed(['a', 'b', 'c']);
    expect(files.size).toBe(3);
    end();
    await flush();
    expectAllGone(['a', 'b', 'c']);
    expect(files.size).toBe(0);
  });

  test('photos that were added by ANY code (not through the sink) are covered too: the cleanup is store-level', async () => {
    startSessionPhotoCleanup();
    startCaptureSession();
    files.set(pathOf('manual'), 100);
    dispatchCapture({ type: 'photoAdded', photo: { id: 'manual', uri: uriOf('manual') }, now: 1 });
    discardCaptureSession();
    await flush();
    expect(files.has(pathOf('manual'))).toBe(false);
  });

  test('photos that exist BEFORE the watcher starts are covered (the first snapshot is taken at start)', async () => {
    seed(['early1', 'early2']);
    startSessionPhotoCleanup();
    discardCaptureSession();
    await flush();
    expectAllGone(['early1', 'early2']);
  });

  test('only files inside the staging folder are ever deleted: other uris in the session are left alone', async () => {
    startSessionPhotoCleanup();
    startCaptureSession();
    files.set('/data/user/0/mock/files/other/keep.jpg', 100);
    files.set(pathOf('mine'), 100);
    dispatchCapture({ type: 'photoAdded', photo: { id: 'x', uri: 'file:///data/user/0/mock/files/other/keep.jpg' }, now: 1 });
    dispatchCapture({ type: 'photoAdded', photo: { id: 'y', uri: 'ref' }, now: 2 });
    dispatchCapture({ type: 'photoAdded', photo: { id: 'mine', uri: uriOf('mine') }, now: 3 });
    discardCaptureSession();
    await flush();
    expect(files.has('/data/user/0/mock/files/other/keep.jpg')).toBe(true);
    expect(files.has(pathOf('mine'))).toBe(false);
    expect(unlinkCalls).toEqual([pathOf('mine')]);
  });

  test('a session with no photos is discarded without any file activity', async () => {
    startSessionPhotoCleanup();
    startCaptureSession();
    discardCaptureSession();
    await flush();
    expect(unlinkCalls).toEqual([]);
  });

  test('without the watcher nothing is cleaned (the control: the cleanup is what does it)', async () => {
    seed(['a']);
    discardCaptureSession();
    await flush();
    expect(files.has(pathOf('a'))).toBe(true);
    expect(hasPhotoMetadata('a')).toBe(true);
  });
});

// =====================================================================================================================
describe('a REPLACEMENT session is never cleaned', () => {
  test('discard A, start B and capture a photo in B WHILE A\'s cleanup is still running: B\'s photo, metadata and file survive', async () => {
    startSessionPhotoCleanup();
    seed(['a1', 'a2']);
    let release!: () => void;
    gate = new Promise<void>(resolve => {
      release = resolve;
    }); // A's file deletions are slow
    discardCaptureSession();
    startCaptureSession(); // B
    const ownerB = activeCaptureSessionId();
    files.set(pathOf('b1'), 100);
    deliverCapturedPhoto(meta('b1'), ownerB);
    await flush(); // A's cleanup is mid-flight
    expect(unlinkCalls).toContain(pathOf('a1'));
    release();
    await flush();

    expect(files.has(pathOf('a1'))).toBe(false);
    expect(files.has(pathOf('a2'))).toBe(false);
    expect(hasPhotoMetadata('a1')).toBe(false);
    expect(files.has(pathOf('b1'))).toBe(true); // B's photo is intact
    expect(getPhotoMetadata('b1')).toBeDefined();
    expect(items().map(item => item.id)).toEqual(['b1']);
    expect(unlinkCalls).not.toContain(pathOf('b1'));
  });

  test('B ending later cleans only B\'s photos, and A is not cleaned a second time', async () => {
    startSessionPhotoCleanup();
    seed(['a1']);
    discardCaptureSession();
    await flush();
    seed(['b1']);
    discardCaptureSession();
    await flush();
    expect(files.size).toBe(0);
    expect(unlinkCalls.filter(p => p === pathOf('a1'))).toHaveLength(1);
    expect(unlinkCalls.filter(p => p === pathOf('b1'))).toHaveLength(1);
  });
});

// =====================================================================================================================
describe('idempotence and safety', () => {
  test('starting the watcher many times still cleans each photo once', async () => {
    startSessionPhotoCleanup();
    startSessionPhotoCleanup();
    startSessionPhotoCleanup();
    seed(['a']);
    discardCaptureSession();
    await flush();
    expect(unlinkCalls).toEqual([pathOf('a')]);
  });

  test('a second discard (rejected by the store) and repeating the cleanup by hand are harmless', async () => {
    startSessionPhotoCleanup();
    seed(['a', 'b']);
    discardCaptureSession();
    expect(discardCaptureSession().accepted).toBe(false);
    await flush();
    const refs: PhotoRef[] = [
      { id: 'a', uri: uriOf('a') },
      { id: 'b', uri: uriOf('b') },
    ];
    await expect(cleanupSessionPhotos(refs)).resolves.toMatchObject({ photos: 2, metadataRemoved: 2, filesRemoved: 2 });
    expect(files.size).toBe(0);
  });

  test('a photo removed individually before the discard is not cleaned twice (it is not in the session any more)', async () => {
    startSessionPhotoCleanup();
    seed(['a', 'b']);
    await createCapturedPhotoRemover()('a');
    expect(unlinkCalls).toEqual([pathOf('a')]);
    discardCaptureSession();
    await flush();
    expect(unlinkCalls.filter(p => p === pathOf('a'))).toHaveLength(1);
    expect(unlinkCalls.filter(p => p === pathOf('b'))).toHaveLength(1);
  });

  test('FILE DELETION FAILURE during a discard: the session stays discarded, no error escapes, the metadata is still removed, and a new session works', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      startSessionPhotoCleanup();
      seed(['a', 'b']);
      failUnlink.add(pathOf('a'));
      expect(() => discardCaptureSession()).not.toThrow();
      const discarded = getCaptureState();
      await flush();

      expect(getCaptureState()).toBe(discarded); // the cleanup never touched the session
      expect(discarded.kind).toBe('discarded');
      expect(files.has(pathOf('a'))).toBe(true); // the orphan (documented: best-effort, no retry)
      expect(files.has(pathOf('b'))).toBe(false); // the others are still cleaned
      expect(hasPhotoMetadata('a')).toBe(false);
      expect(hasPhotoMetadata('b')).toBe(false);

      startCaptureSession();
      files.set(pathOf('c'), 100);
      deliverCapturedPhoto(meta('c'), activeCaptureSessionId());
      expect(items().map(item => item.id)).toEqual(['c']);
      await flush();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
    expect(unhandled).toEqual([]);
  });

  test('stopping the watcher stops the cleanup', async () => {
    startSessionPhotoCleanup();
    seed(['a']);
    stopSessionPhotoCleanupForTests();
    discardCaptureSession();
    await flush();
    expect(files.has(pathOf('a'))).toBe(true);
  });
});
