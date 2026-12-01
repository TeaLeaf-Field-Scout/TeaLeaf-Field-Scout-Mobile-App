import { createCameraCaptureHandler } from '../../../services/camera/cameraCaptureHandler';
import type { CameraFs } from '../../../services/camera/cameraFs';
import { cleanupPhotoArtifacts } from '../../../services/camera/photoCleanup';
import type { PhotoArtifactsCleanup, PhotoRef } from '../../../services/camera/photoCleanup';
import type { StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import {
  getPhotoMetadata,
  hasPhotoMetadata,
  photoMetadataCount,
  resetPhotoMetadataStoreForTests,
} from '../../../services/camera/photoMetadataStore';
import { discardStagedPhoto } from '../../../services/camera/photoStaging';
import {
  activeCaptureSessionId,
  CaptureDeliveryError,
  createCapturedPhotoRemover,
  createCapturedPhotoReplacer,
  deliverCapturedPhoto,
} from '../camera/cameraCaptureSink';
import type { CaptureSinkDeps } from '../camera/cameraCaptureSink';
import {
  discardCaptureSession,
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  startCaptureSession,
} from '../capture/useCaptureSession';

/**
 * C6.6: removal and retake (replacement) at the sink level, with the REAL session store and metadata store and an
 * in-memory file system (so every file that is staged or deleted is observable). The route, the camera screen and the
 * discard paths are covered in `__tests__/cameraRetakeCleanup.test.tsx`.
 */
const ROOT = '/data/user/0/app/files';
const STAGING = `${ROOT}/photos/staging`;
const pathOf = (id: string) => `${STAGING}/${id}.jpg`;
const uriOf = (id: string) => `file://${STAGING}/${id}.jpg`;

const meta = (id: string, overrides: Partial<StagedPhotoMetadata> = {}): StagedPhotoMetadata => ({
  id,
  uri: uriOf(id),
  width: 1440,
  height: 1920,
  sizeBytes: 100,
  mimeType: 'image/jpeg',
  capturedAt: '2026-11-20T12:00:00.000Z',
  orientation: 'right',
  isMirrored: false,
  flash: 'auto',
  ...overrides,
});

function memoryFs(options: { failUnlinkFor?: string[] } = {}) {
  const store = new Map<string, number>();
  const unlinkCalls: string[] = [];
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
      unlinkCalls.push(path);
      if (options.failUnlinkFor?.includes(path)) throw new Error('io');
      store.delete(path);
    },
  };
  return { fs, store, unlinkCalls };
}
type Fs = ReturnType<typeof memoryFs>;

/** The REAL cleanup over the in-memory file system. */
const cleanupOver = (fsState: Fs) => (photo: PhotoRef) => cleanupPhotoArtifacts(photo, { loadFs: () => ({ ok: true, value: fsState.fs }) });

const items = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.photos.items : [];
};
const ids = () => items().map(item => item.id);

/** A session with these photos delivered through the sink (session entry + metadata) and their staged files present. */
function seed(fsState: Fs, photoIds: string[]) {
  startCaptureSession();
  const owner = activeCaptureSessionId();
  for (const id of photoIds) {
    fsState.store.set(pathOf(id), 100);
    deliverCapturedPhoto(meta(id, { sizeBytes: 100 }), owner);
  }
  return owner;
}

const reasonOf = async (fn: () => Promise<unknown>): Promise<string> => {
  try {
    await fn();
  } catch (error) {
    return (error as CaptureDeliveryError).reason;
  }
  return 'no error';
};

beforeEach(() => {
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
});

// =====================================================================================================================
describe('removing ONE photo (C6.6)', () => {
  test('removes it from the session, removes its metadata, deletes its staged file, and returns a typed result', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a', 'b', 'c']);
    const remove = createCapturedPhotoRemover(undefined, cleanupOver(fsState));

    await expect(remove('b')).resolves.toEqual({ kind: 'removed', metadataRemoved: true, fileRemoved: true });

    expect(ids()).toEqual(['a', 'c']);
    expect(hasPhotoMetadata('b')).toBe(false);
    expect(fsState.store.has(pathOf('b'))).toBe(false);
  });

  test('every OTHER photo stays exactly as it was: the session entries, their metadata and their files', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a', 'b', 'c']);
    const before = { a: items()[0], c: items()[2], metaA: getPhotoMetadata('a'), metaC: getPhotoMetadata('c') };
    await createCapturedPhotoRemover(undefined, cleanupOver(fsState))('b');
    expect(items()[0]).toBe(before.a);
    expect(items()[1]).toBe(before.c);
    expect(getPhotoMetadata('a')).toEqual(before.metaA);
    expect(getPhotoMetadata('c')).toEqual(before.metaC);
    expect(photoMetadataCount()).toBe(2);
    expect([...fsState.store.keys()].sort()).toEqual([pathOf('a'), pathOf('c')]);
  });

  test('FILE DELETION FAILURE: the photo is still removed from the session and its metadata is removed; the file is reported "not removed" (orphan)', async () => {
    const fsState = memoryFs({ failUnlinkFor: [pathOf('b')] });
    seed(fsState, ['a', 'b']);
    const result = await createCapturedPhotoRemover(undefined, cleanupOver(fsState))('b');
    expect(result).toEqual({ kind: 'removed', metadataRemoved: true, fileRemoved: false });
    expect(ids()).toEqual(['a']);
    expect(hasPhotoMetadata('b')).toBe(false);
    expect(fsState.store.has(pathOf('b'))).toBe(true); // the orphan, documented
    expect(getCaptureState().kind).toBe('active'); // the session is not corrupted
  });

  test('an unknown photo id is refused and NOTHING changes (not the session, not the metadata, no file)', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a']);
    const before = getCaptureState();
    const cleanup = jest.fn(cleanupOver(fsState));
    await expect(createCapturedPhotoRemover(undefined, cleanup)('nope')).resolves.toEqual({ kind: 'refused', reason: 'unknownPhoto' });
    expect(getCaptureState()).toBe(before);
    expect(cleanup).not.toHaveBeenCalled();
    expect(fsState.unlinkCalls).toEqual([]);
    expect(photoMetadataCount()).toBe(1);
  });

  test('removing the same photo twice is safe: the second is refused (unknownPhoto), nothing more is deleted', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a', 'b']);
    const remove = createCapturedPhotoRemover(undefined, cleanupOver(fsState));
    await remove('a');
    const stateAfterFirst = getCaptureState();
    const unlinksAfterFirst = fsState.unlinkCalls.length;
    await expect(remove('a')).resolves.toEqual({ kind: 'refused', reason: 'unknownPhoto' });
    expect(getCaptureState()).toBe(stateAfterFirst);
    expect(fsState.unlinkCalls).toHaveLength(unlinksAfterFirst);
    expect(ids()).toEqual(['b']);
    expect(fsState.store.has(pathOf('b'))).toBe(true);
  });

  test('removing the LAST photo leaves an empty, valid photo list', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a']);
    await expect(createCapturedPhotoRemover(undefined, cleanupOver(fsState))('a')).resolves.toMatchObject({ kind: 'removed' });
    expect(items()).toEqual([]);
    expect(getCaptureState().kind).toBe('active');
    expect(fsState.store.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
  });

  test('no active session: refused, nothing deleted', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a']);
    discardCaptureSession();
    const cleanup = jest.fn(cleanupOver(fsState));
    await expect(createCapturedPhotoRemover(undefined, cleanup)('a')).resolves.toEqual({ kind: 'refused', reason: 'noActiveSession' });
    expect(cleanup).not.toHaveBeenCalled();
  });

  test('an expected session that is no longer active is refused (sessionChanged) and nothing is deleted', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a']);
    discardCaptureSession();
    startCaptureSession(); // B
    const before = getCaptureState();
    const cleanup = jest.fn(cleanupOver(fsState));
    await expect(createCapturedPhotoRemover(undefined, cleanup)('a', { expectedSessionId: owner })).resolves.toEqual({
      kind: 'refused',
      reason: 'sessionChanged',
    });
    expect(getCaptureState()).toBe(before);
    expect(cleanup).not.toHaveBeenCalled();
  });

  test('if the SESSION refuses the removal, no metadata and no file is touched', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a', 'b']);
    const deps: CaptureSinkDeps = {
      getState: getCaptureState,
      dispatch: () => ({ accepted: false, reason: 'unknownPhoto', state: getCaptureState() }),
      now: () => 1,
    };
    const cleanup = jest.fn(cleanupOver(fsState));
    await expect(createCapturedPhotoRemover(deps, cleanup)('a')).resolves.toEqual({ kind: 'refused', reason: 'unknownPhoto' });
    expect(cleanup).not.toHaveBeenCalled();
    expect(getPhotoMetadata('a')).toBeDefined();
    expect(fsState.store.has(pathOf('a'))).toBe(true);
    expect(ids()).toEqual(['a', 'b']);
  });

  test('the ORDER is session first, then metadata and file: the cleanup starts only after the photo left the session', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a', 'b']);
    const seen: string[] = [];
    const deps: CaptureSinkDeps = {
      getState: getCaptureState,
      dispatch: action => {
        seen.push(`dispatch:${action.type}`);
        return dispatchCapture(action);
      },
      now: () => 1,
    };
    const cleanup = async (photo: PhotoRef) => {
      seen.push(`cleanup:${photo.id}:sessionHasIt=${ids().includes(photo.id)}`);
      return cleanupOver(fsState)(photo);
    };
    await createCapturedPhotoRemover(deps, cleanup)('a');
    expect(seen).toEqual(['dispatch:photoRemoved', 'cleanup:a:sessionHasIt=false']);
  });

  test('a cleanup that throws or rejects still leaves the photo logically removed, with both flags false, and never throws', async () => {
    for (const cleanup of [
      () => {
        throw new Error('sync');
      },
      () => Promise.reject(new Error('async')),
    ] as Array<(photo: PhotoRef) => Promise<PhotoArtifactsCleanup>>) {
      resetCaptureSession();
      resetPhotoMetadataStoreForTests();
      const fsState = memoryFs();
      seed(fsState, ['a', 'b']);
      await expect(createCapturedPhotoRemover(undefined, cleanup)('a')).resolves.toEqual({ kind: 'removed', metadataRemoved: false, fileRemoved: false });
      expect(ids()).toEqual(['b']);
    }
  });

  test('a session store that throws is a refusal, never an exception', async () => {
    const deps: CaptureSinkDeps = {
      getState: () => {
        throw new Error('store bug');
      },
      dispatch: dispatchCapture,
      now: () => 1,
    };
    await expect(createCapturedPhotoRemover(deps)('a')).resolves.toEqual({ kind: 'refused', reason: 'rejected' });
  });
});

// =====================================================================================================================
describe('RETAKE: replacing a photo (C6.6)', () => {
  test('the replacement takes the original\'s POSITION and the COUNT stays; the original\'s metadata and file are removed', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b', 'c']);
    fsState.store.set(pathOf('b2'), 200);
    const replace = createCapturedPhotoReplacer(undefined, cleanupOver(fsState));

    const outcome = await replace(meta('b2', { sizeBytes: 200, width: 1920 }), owner, 'b');
    expect(ids()).toEqual(['a', 'b2', 'c']); // same position, same count
    expect(items()[1]).toEqual({ id: 'b2', uri: uriOf('b2') });
    expect(getPhotoMetadata('b2')).toMatchObject({ sizeBytes: 200, width: 1920 });

    await expect(outcome.cleanup).resolves.toEqual({ metadataRemoved: true, fileRemoved: true });
    expect(hasPhotoMetadata('b')).toBe(false);
    expect(fsState.store.has(pathOf('b'))).toBe(false);
    // the neighbours and the replacement are untouched
    expect(fsState.store.has(pathOf('b2'))).toBe(true);
    expect(getPhotoMetadata('a')).toBeDefined();
    expect(getPhotoMetadata('c')).toBeDefined();
  });

  test('the original is removed ONLY AFTER the replacement is in place; before that it is completely intact', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b']);
    fsState.store.set(pathOf('b2'), 200);
    const seen: string[] = [];
    const deps: CaptureSinkDeps = {
      getState: getCaptureState,
      dispatch: action => {
        // At the moment of the dispatch the replacement metadata is already stored and the original is still intact.
        seen.push(`dispatch:${action.type}:newMeta=${hasPhotoMetadata('b2')}:origMeta=${hasPhotoMetadata('b')}:origFile=${fsState.store.has(pathOf('b'))}`);
        return dispatchCapture(action);
      },
      now: () => 1,
    };
    const cleanup = jest.fn(async (photo: PhotoRef) => {
      seen.push(`cleanup:${photo.id}:sessionIds=${ids().join(',')}`);
      return cleanupOver(fsState)(photo);
    });
    const outcome = await createCapturedPhotoReplacer(deps, cleanup)(meta('b2'), owner, 'b');
    await outcome.cleanup;
    expect(seen).toEqual(['dispatch:photoReplaced:newMeta=true:origMeta=true:origFile=true', 'cleanup:b:sessionIds=a,b2']);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['no session at all', async (fsState: Fs) => {
      seed(fsState, ['a']);
      discardCaptureSession();
      return { owner: 'x' as string | null | undefined, target: 'a' };
    }, 'noActiveSession'],
    ['the observation was REPLACED by a new one (C6.5.1 ownership)', async (fsState: Fs) => {
      const owner = seed(fsState, ['a']);
      discardCaptureSession();
      startCaptureSession();
      return { owner, target: 'a' };
    }, 'sessionChanged'],
    ['the original was already REMOVED', async (fsState: Fs) => {
      const owner = seed(fsState, ['a', 'b']);
      await createCapturedPhotoRemover(undefined, cleanupOver(fsState))('a');
      return { owner, target: 'a' };
    }, 'photoMissing'],
    ['the original never existed', async (fsState: Fs) => {
      const owner = seed(fsState, ['a']);
      return { owner, target: 'ghost' };
    }, 'photoMissing'],
  ] as const)('FAILURE before the replacement: %s -> %s; the replacement stores nothing, nothing is deleted, the original is intact', async (_name, arrange, reason) => {
    const fsState = memoryFs();
    const { owner, target } = await arrange(fsState);
    fsState.store.set(pathOf('new1'), 200);
    const stateBefore = getCaptureState();
    const metaCountBefore = photoMetadataCount();
    const filesBefore = [...fsState.store.entries()];
    const cleanup = jest.fn(cleanupOver(fsState));

    expect(await reasonOf(() => createCapturedPhotoReplacer(undefined, cleanup)(meta('new1'), owner, target))).toBe(reason);

    expect(getCaptureState()).toBe(stateBefore); // not a single dispatch reached the session
    expect(hasPhotoMetadata('new1')).toBe(false); // the replacement's metadata was never stored
    expect(photoMetadataCount()).toBe(metaCountBefore);
    expect(cleanup).not.toHaveBeenCalled(); // the original is NOT cleaned
    expect([...fsState.store.entries()]).toEqual(filesBefore);
  });

  test.each([
    ['the same id as the original', 'b'],
    ['the id of ANOTHER photo in the session', 'c'],
  ])('DUPLICATE replacement id (%s): refused, the original stays intact, nothing is stored or deleted', async (_name, newId) => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b', 'c']);
    const before = getCaptureState();
    const cleanup = jest.fn(cleanupOver(fsState));
    expect(await reasonOf(() => createCapturedPhotoReplacer(undefined, cleanup)(meta(newId), owner, 'b'))).toBe('duplicatePhotoId');
    expect(getCaptureState()).toBe(before);
    expect(cleanup).not.toHaveBeenCalled();
    expect(photoMetadataCount()).toBe(3);
  });

  test('DUPLICATE replacement id that only exists in the metadata store is refused too', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b']);
    await createCapturedPhotoRemover(undefined, async photo => ({ metadataRemoved: false, fileRemoved: !!photo }))('a'); // 'a' leaves the session but its metadata stays
    expect(hasPhotoMetadata('a')).toBe(true);
    const cleanup = jest.fn(cleanupOver(fsState));
    expect(await reasonOf(() => createCapturedPhotoReplacer(undefined, cleanup)(meta('a'), owner, 'b'))).toBe('duplicatePhotoId');
    expect(ids()).toEqual(['b']);
    expect(cleanup).not.toHaveBeenCalled();
  });

  test('if the SESSION refuses the replacement after the metadata was stored, the replacement metadata is removed and the original is intact', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b']);
    const deps: CaptureSinkDeps = {
      getState: getCaptureState,
      dispatch: () => ({ accepted: false, reason: 'unknownPhoto', state: getCaptureState() }),
      now: () => 1,
    };
    const cleanup = jest.fn(cleanupOver(fsState));
    expect(await reasonOf(() => createCapturedPhotoReplacer(deps, cleanup)(meta('b2'), owner, 'b'))).toBe('photoMissing');
    expect(hasPhotoMetadata('b2')).toBe(false); // rolled back
    expect(getPhotoMetadata('b')).toBeDefined(); // the original's metadata is untouched
    expect(fsState.store.has(pathOf('b'))).toBe(true); // and so is its file
    expect(cleanup).not.toHaveBeenCalled();
    expect(ids()).toEqual(['a', 'b']);
  });

  test('CLEANUP FAILURE after a successful replacement: the replacement STANDS, the failure is reported, the original\'s file is an orphan', async () => {
    const fsState = memoryFs({ failUnlinkFor: [pathOf('b')] });
    const owner = seed(fsState, ['a', 'b']);
    fsState.store.set(pathOf('b2'), 200);
    const outcome = await createCapturedPhotoReplacer(undefined, cleanupOver(fsState))(meta('b2'), owner, 'b');
    await expect(outcome.cleanup).resolves.toEqual({ metadataRemoved: true, fileRemoved: false });
    expect(ids()).toEqual(['a', 'b2']);
    expect(getPhotoMetadata('b2')).toBeDefined();
    expect(hasPhotoMetadata('b')).toBe(false);
    expect(fsState.store.has(pathOf('b'))).toBe(true); // the orphan, documented
    expect(getCaptureState().kind).toBe('active');
  });

  test('a cleanup that throws or rejects never makes a successful replacement fail', async () => {
    for (const cleanup of [
      () => {
        throw new Error('sync');
      },
      () => Promise.reject(new Error('async')),
    ] as Array<(photo: PhotoRef) => Promise<PhotoArtifactsCleanup>>) {
      resetCaptureSession();
      resetPhotoMetadataStoreForTests();
      const fsState = memoryFs();
      const owner = seed(fsState, ['a', 'b']);
      const outcome = await createCapturedPhotoReplacer(undefined, cleanup)(meta('b2'), owner, 'b');
      expect(outcome.replaced).toBe(true);
      await expect(outcome.cleanup).resolves.toEqual({ metadataRemoved: false, fileRemoved: false });
      expect(ids()).toEqual(['a', 'b2']);
    }
  });

  test('without an expected session id only "a session is active" is required (the earlier behaviour)', async () => {
    const fsState = memoryFs();
    seed(fsState, ['a']);
    const outcome = await createCapturedPhotoReplacer(undefined, cleanupOver(fsState))(meta('a2'), undefined, 'a');
    await outcome.cleanup;
    expect(ids()).toEqual(['a2']);
  });

  test('a refusal carries no photo uri, path or session id', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a']);
    let message = '';
    try {
      await createCapturedPhotoReplacer(undefined, cleanupOver(fsState))(meta('x'), owner, 'ghost');
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('Photo delivery failed: photoMissing');
    expect(message).not.toContain('file://');
    expect(message).not.toContain('capture-session');
  });

  test('retaking the same position twice in a row keeps the count and the order, and leaves exactly one file per photo', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b', 'c']);
    const replace = createCapturedPhotoReplacer(undefined, cleanupOver(fsState));
    fsState.store.set(pathOf('b2'), 100);
    await (await replace(meta('b2'), owner, 'b')).cleanup;
    fsState.store.set(pathOf('b3'), 100);
    await (await replace(meta('b3'), owner, 'b2')).cleanup;
    expect(ids()).toEqual(['a', 'b3', 'c']);
    expect([...fsState.store.keys()].sort()).toEqual([pathOf('a'), pathOf('b3'), pathOf('c')]);
    expect(photoMetadataCount()).toBe(3);
  });
});

// =====================================================================================================================
describe('retake through the REAL capture handler (capture and delivery failures preserve the original)', () => {
  const TEMP = '/data/user/0/app/cache/raw1.jpg';

  function handlerFor(fsState: Fs, owner: string | null, targetId: string, requestCapture: Parameters<typeof createCameraCaptureHandler>[0] extends infer D ? (D extends { requestCapture?: infer R } ? R : never) : never, newId = 'new1') {
    const replace = createCapturedPhotoReplacer(undefined, cleanupOver(fsState));
    return createCameraCaptureHandler({
      requestCapture,
      loadFs: () => ({ ok: true, value: fsState.fs }),
      newId: () => newId,
      now: () => Date.UTC(2026, 10, 20, 12, 0, 0, 0),
      discardPhoto: uri => discardStagedPhoto(fsState.fs, uri),
      onPhotoCaptured: async photo => {
        await replace(photo, owner, targetId);
      },
    });
  }
  const goodShot = async () => {
    return { kind: 'captured' as const, file: { filePath: TEMP, width: 1440, height: 1920, orientation: 'up' as const, isMirrored: false } };
  };

  test('success: the replacement is delivered in place, and the original\'s file and metadata are gone', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b']);
    fsState.store.set(TEMP, 300);
    const handler = handlerFor(fsState, owner, 'a', goodShot);
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(true);
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(ids()).toEqual(['new1', 'b']);
    expect(fsState.store.has(pathOf('a'))).toBe(false);
    expect(fsState.store.has(pathOf('new1'))).toBe(true);
    expect(getPhotoMetadata('a')).toBeUndefined();
    expect(getPhotoMetadata('new1')).toMatchObject({ sizeBytes: 300 });
  });

  test('CAPTURE failure: the original is completely intact (session, metadata and file)', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b']);
    const before = getCaptureState();
    const filesBefore = [...fsState.store.entries()];
    const handler = handlerFor(fsState, owner, 'a', async () => ({ kind: 'failed' as const, message: 'native boom' }));
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(getCaptureState()).toBe(before);
    expect([...fsState.store.entries()]).toEqual(filesBefore);
    expect(photoMetadataCount()).toBe(2);
  });

  test('DELIVERY failure (the original vanished meanwhile): the handler removes the replacement\'s file, the other photos are intact', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a', 'b']);
    fsState.store.set(TEMP, 300);
    const handler = handlerFor(fsState, owner, 'a', async () => {
      await createCapturedPhotoRemover(undefined, cleanupOver(fsState))('a'); // removed while the capture runs
      fsState.store.set(TEMP, 300);
      return goodShot();
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(ids()).toEqual(['b']);
    expect([...fsState.store.keys()]).toEqual([pathOf('b')]); // no replacement file, no temp file, no original
    expect(photoMetadataCount()).toBe(1);
  });

  test('DELIVERY failure (the session was replaced meanwhile): the replacement file is removed and the new session gets nothing', async () => {
    const fsState = memoryFs();
    const owner = seed(fsState, ['a']);
    const handler = handlerFor(fsState, owner, 'a', async () => {
      discardCaptureSession();
      startCaptureSession(); // B
      fsState.store.set(TEMP, 300);
      return goodShot();
    });
    const sessionBCheck = () => getCaptureState();
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);
    expect(items()).toEqual([]);
    expect(sessionBCheck().kind).toBe('active');
    expect(fsState.store.has(pathOf('new1'))).toBe(false);
    expect(fsState.store.has(TEMP)).toBe(false);
    expect(hasPhotoMetadata('new1')).toBe(false);
  });
});
