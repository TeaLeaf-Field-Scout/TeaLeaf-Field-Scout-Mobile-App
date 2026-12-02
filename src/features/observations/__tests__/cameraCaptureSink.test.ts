import { createCameraCaptureHandler } from '../../../services/camera/cameraCaptureHandler';
import type { CameraFs } from '../../../services/camera/cameraFs';
import type { StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import { discardStagedPhoto } from '../../../services/camera/photoStaging';
import {
  getPhotoMetadata,
  photoMetadataCount,
  resetPhotoMetadataStoreForTests,
} from '../../../services/camera/photoMetadataStore';
import { activeCaptureSessionId, CaptureDeliveryError, createCameraCaptureSink, deliverCapturedPhoto } from '../camera/cameraCaptureSink';
import { initialCaptureState } from '../capture/captureReducer';
import {
  discardCaptureSession,
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  startCaptureSession,
} from '../capture/useCaptureSession';

/**
 * C6.1: the capture sink delivers a staged photo into the REAL in-memory capture session and the camera
 * module's metadata store, and throws when it cannot, so the C5 handler cleans up the staged file.
 */

const meta = (id: string, overrides: Partial<StagedPhotoMetadata> = {}): StagedPhotoMetadata => ({
  id,
  uri: `file:///data/user/0/app/files/photos/staging/${id}.jpg`,
  width: 1440,
  height: 1920,
  sizeBytes: 5000,
  mimeType: 'image/jpeg',
  capturedAt: '2026-11-20T12:00:00.000Z',
  orientation: 'right',
  isMirrored: false,
  flash: 'on',
  ...overrides,
});

const photos = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.photos.items : [];
};

beforeEach(() => {
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
});

describe('delivery to an active session', () => {
  test('adds the photo to the session as { id, uri } ONLY and stores the full metadata', () => {
    startCaptureSession();
    deliverCapturedPhoto(meta('p1'));
    expect(photos()).toEqual([{ id: 'p1', uri: 'file:///data/user/0/app/files/photos/staging/p1.jpg' }]);
    expect(Object.keys(photos()[0]).sort()).toEqual(['id', 'uri']);
    expect(getPhotoMetadata('p1')).toEqual(meta('p1'));
  });

  test('the session never receives the dimensions, size, time, orientation, flash, a path or a location', () => {
    startCaptureSession();
    deliverCapturedPhoto(meta('p1'));
    const text = JSON.stringify(getCaptureState());
    for (const fragment of ['1440', '1920', '5000', 'image/jpeg', '2026-11-20T12', 'orientation', 'isMirrored', 'flash', 'sizeBytes', 'latitude', 'gps']) {
      expect(text).not.toContain(fragment);
    }
  });

  test('delivers several photos in order, each with its own metadata', () => {
    startCaptureSession();
    deliverCapturedPhoto(meta('a', { width: 1 }));
    deliverCapturedPhoto(meta('b', { width: 2 }));
    expect(photos().map(p => p.id)).toEqual(['a', 'b']);
    expect(getPhotoMetadata('a')?.width).toBe(1);
    expect(getPhotoMetadata('b')?.width).toBe(2);
  });

  test('the session time is the injected clock (deterministic)', () => {
    startCaptureSession();
    const sink = createCameraCaptureSink({ getState: getCaptureState, dispatch: dispatchCapture, now: () => 424242 });
    sink(meta('p1'));
    const state = getCaptureState();
    expect(state.kind === 'active' && state.session.updatedAt).toBe(424242);
  });
});

describe('refused deliveries throw and leave nothing behind', () => {
  const expectUntouched = () => {
    expect(photoMetadataCount()).toBe(0);
  };

  test.each([
    ['no session at all (idle)', () => undefined],
    ['a discarded session', () => {
      startCaptureSession();
      discardCaptureSession();
    }],
  ])('%s -> noActiveSession', (_name, setup) => {
    setup();
    const stateBefore = getCaptureState();
    expect(() => deliverCapturedPhoto(meta('p1'))).toThrow(CaptureDeliveryError);
    try {
      deliverCapturedPhoto(meta('p1'));
    } catch (error) {
      expect((error as CaptureDeliveryError).reason).toBe('noActiveSession');
    }
    expect(getCaptureState()).toBe(stateBefore);
    expectUntouched();
  });

  test('a photo id already in the session -> duplicatePhotoId, the first photo and its metadata are untouched', () => {
    startCaptureSession();
    deliverCapturedPhoto(meta('p1', { width: 1440 }));
    const before = getCaptureState();
    let reason = '';
    try {
      deliverCapturedPhoto(meta('p1', { width: 9999 }));
    } catch (error) {
      reason = (error as CaptureDeliveryError).reason;
    }
    expect(reason).toBe('duplicatePhotoId');
    expect(getCaptureState()).toBe(before);
    expect(photos()).toHaveLength(1);
    expect(getPhotoMetadata('p1')?.width).toBe(1440);
  });

  test('a duplicate id that only exists in the metadata store is refused before the session changes', () => {
    startCaptureSession();
    deliverCapturedPhoto(meta('p1'));
    // The photo leaves the session (C8 will own removal) but its metadata remains: the id is still taken.
    dispatchCapture({ type: 'photoRemoved', photoId: 'p1', now: 1 });
    const before = getCaptureState();
    expect(() => deliverCapturedPhoto(meta('p1', { width: 7 }))).toThrow(/duplicatePhotoId/);
    expect(getCaptureState()).toBe(before);
    expect(getPhotoMetadata('p1')?.width).toBe(1440);
  });

  test('a session that refuses the photo -> rejected, no metadata is stored', () => {
    startCaptureSession();
    const sink = createCameraCaptureSink({
      getState: getCaptureState,
      dispatch: () => ({ accepted: false, reason: 'unknownStep', state: getCaptureState() }),
      now: () => 1,
    });
    let reason = '';
    try {
      sink(meta('p1'));
    } catch (error) {
      reason = (error as CaptureDeliveryError).reason;
    }
    expect(reason).toBe('rejected');
    expectUntouched();
  });

  test('a session whose dispatch throws propagates the error and stores no metadata', () => {
    startCaptureSession();
    const sink = createCameraCaptureSink({
      getState: getCaptureState,
      dispatch: () => {
        throw new Error('store failure');
      },
      now: () => 1,
    });
    expect(() => sink(meta('p1'))).toThrow('store failure');
    expectUntouched();
    expect(photos()).toHaveLength(0);
  });

  test('a rejection reported as duplicate or no-session by the session keeps its meaning', () => {
    startCaptureSession();
    for (const reason of ['duplicatePhotoId', 'noActiveSession'] as const) {
      const sink = createCameraCaptureSink({
        getState: getCaptureState,
        dispatch: () => ({ accepted: false, reason, state: getCaptureState() }),
        now: () => 1,
      });
      try {
        sink(meta(`x-${reason}`));
      } catch (error) {
        expect((error as CaptureDeliveryError).reason).toBe(reason);
      }
    }
  });

  test('the error never contains the photo URI or any path', () => {
    let message = '';
    try {
      deliverCapturedPhoto(meta('p1'));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('noActiveSession');
    expect(message).not.toContain('file://');
    expect(message).not.toContain('/data/');
  });

  test('a failed delivery to a rolled-back state leaves the session as it was (all or nothing)', () => {
    startCaptureSession();
    deliverCapturedPhoto(meta('keep'));
    const before = getCaptureState();
    expect(() => deliverCapturedPhoto(meta('keep'))).toThrow(CaptureDeliveryError);
    expect(getCaptureState()).toBe(before);
    expect(photoMetadataCount()).toBe(1);
  });
});

describe('error propagation to the C5 cleanup (the real handler, pipeline and staging)', () => {
  const ROOT = '/data/user/0/app/files';
  const TEMP = '/data/user/0/app/cache/raw1.jpg';

  function memoryFs() {
    const store = new Map<string, number>([[TEMP, 5000]]);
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

  function handlerOver(fsState: ReturnType<typeof memoryFs>, id = 'h1') {
    return createCameraCaptureHandler({
      requestCapture: async () => ({ kind: 'captured', file: { filePath: TEMP, width: 1440, height: 1920, orientation: 'right', isMirrored: false } }),
      loadFs: () => ({ ok: true, value: fsState.fs }),
      newId: () => id,
      now: () => Date.UTC(2026, 10, 20, 12, 0, 0, 0),
      onPhotoCaptured: deliverCapturedPhoto,
      // The handler's DEFAULT discard goes through the lazy RNFS loader, not an injected `loadFs`, so the in-memory
      // file system is also given to the discard (as the C5.6 lifecycle tests do): the real staging `discardStagedPhoto`.
      discardPhoto: uri => discardStagedPhoto(fsState.fs, uri),
    });
  }

  test('with an active session a capture is delivered: the session has the photo, the metadata is stored, the staged file stays', async () => {
    startCaptureSession();
    const fsState = memoryFs();
    await expect(handlerOver(fsState).handleCapture({ flash: 'on' })).resolves.toBe(true);
    expect(photos().map(p => p.id)).toEqual(['h1']);
    expect(getPhotoMetadata('h1')).toMatchObject({ id: 'h1', width: 1440, height: 1920, sizeBytes: 5000, orientation: 'right', isMirrored: false, flash: 'on' });
    expect([...fsState.store.keys()]).toEqual([`${ROOT}/photos/staging/h1.jpg`]);
  });

  test('with NO active session the sink throws: the handler reports failure and the staged file and temp file are removed', async () => {
    const fsState = memoryFs();
    await expect(handlerOver(fsState).handleCapture({ flash: 'on' })).resolves.toBe(false);
    expect(fsState.store.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
    expect(getCaptureState()).toEqual(initialCaptureState);
  });

  test('a duplicate photo id: the second capture fails, ITS staged file is removed and the first photo is untouched', async () => {
    startCaptureSession();
    const first = memoryFs();
    await handlerOver(first, 'same').handleCapture({ flash: 'on' });
    const second = memoryFs();
    // The id generator keeps answering "same": staging picks a free file name, but the photo id the metadata
    // carries is what the session compares. Use a fresh file system so the file name is free again.
    await expect(handlerOver(second, 'same').handleCapture({ flash: 'on' })).resolves.toBe(false);
    expect(second.store.size).toBe(0);
    expect(photos().map(p => p.id)).toEqual(['same']);
    expect(photoMetadataCount()).toBe(1);
    expect([...first.store.keys()]).toEqual([`${ROOT}/photos/staging/same.jpg`]);
  });

  test('a discarded session behaves like no session: failure and cleanup, nothing delivered', async () => {
    startCaptureSession();
    discardCaptureSession();
    const fsState = memoryFs();
    await expect(handlerOver(fsState).handleCapture({ flash: 'on' })).resolves.toBe(false);
    expect(fsState.store.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
  });
});

describe('session ownership (C6.5.1): a photo is delivered only to the session the capture started in', () => {
  const reasonOf = (fn: () => void): string => {
    try {
      fn();
    } catch (error) {
      return (error as CaptureDeliveryError).reason;
    }
    return 'no error';
  };
  const activeId = () => {
    const state = getCaptureState();
    return state.kind === 'active' ? state.session.id : null;
  };

  test('activeCaptureSessionId is the id of the active session, and null when there is none (idle or discarded)', () => {
    expect(activeCaptureSessionId()).toBeNull();
    startCaptureSession();
    expect(activeCaptureSessionId()).toBe(activeId());
    expect(activeCaptureSessionId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    discardCaptureSession();
    expect(activeCaptureSessionId()).toBeNull();
  });

  test('the owner still matches: the photo is delivered normally; an omitted expected id behaves as before', () => {
    startCaptureSession();
    const owner = activeCaptureSessionId();
    deliverCapturedPhoto(meta('a'), owner);
    deliverCapturedPhoto(meta('b')); // no expected id: only "a session is active" is required
    expect(photos().map(p => p.id)).toEqual(['a', 'b']);
    expect(getPhotoMetadata('a')).toBeDefined();
    expect(getPhotoMetadata('b')).toBeDefined();
  });

  test('session A discarded and session B started: the late photo of A is refused (sessionChanged); B and the store are untouched', () => {
    startCaptureSession();
    const owner = activeCaptureSessionId(); // A
    discardCaptureSession();
    startCaptureSession(); // B
    const sessionB = getCaptureState();
    expect(activeId()).not.toBe(owner);

    expect(reasonOf(() => deliverCapturedPhoto(meta('late'), owner))).toBe('sessionChanged');
    expect(getCaptureState()).toBe(sessionB); // the very same state object: nothing was dispatched
    expect(photos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
  });

  test("B keeps its own photos exactly: a refused photo of A changes neither B's items nor B's metadata", () => {
    startCaptureSession();
    const owner = activeCaptureSessionId(); // A
    discardCaptureSession();
    startCaptureSession(); // B
    const ownerB = activeCaptureSessionId();
    deliverCapturedPhoto(meta('b1'), ownerB);
    const before = getCaptureState();
    const metaBefore = getPhotoMetadata('b1');

    expect(reasonOf(() => deliverCapturedPhoto(meta('late'), owner))).toBe('sessionChanged');
    expect(getCaptureState()).toBe(before);
    expect(photos().map(p => p.id)).toEqual(['b1']);
    expect(getPhotoMetadata('b1')).toEqual(metaBefore);
    expect(photoMetadataCount()).toBe(1);
  });

  test('also after a RESET (not only a discard) and a new start: the old capture is refused', () => {
    startCaptureSession();
    const owner = activeCaptureSessionId();
    resetCaptureSession();
    startCaptureSession();
    expect(reasonOf(() => deliverCapturedPhoto(meta('late'), owner))).toBe('sessionChanged');
    expect(photos()).toHaveLength(0);
  });

  test('a capture that started with NO session (null): refused with sessionChanged if a session is active by delivery, noActiveSession if none is', () => {
    const owner = activeCaptureSessionId(); // null
    expect(owner).toBeNull();
    expect(reasonOf(() => deliverCapturedPhoto(meta('x'), owner))).toBe('noActiveSession');
    startCaptureSession();
    expect(reasonOf(() => deliverCapturedPhoto(meta('x'), owner))).toBe('sessionChanged');
    expect(photos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
  });

  test('an ended session with an expected id is still noActiveSession (the earlier meaning is kept)', () => {
    startCaptureSession();
    const owner = activeCaptureSessionId();
    discardCaptureSession();
    expect(reasonOf(() => deliverCapturedPhoto(meta('x'), owner))).toBe('noActiveSession');
  });

  test('session ids are never reused in a run: every new session has a new id, so an old owner can never match a later session', () => {
    const ids = new Set<string | null>();
    for (let i = 0; i < 4; i += 1) {
      startCaptureSession();
      ids.add(activeCaptureSessionId());
      if (i % 2 === 0) {
        discardCaptureSession();
      } else {
        resetCaptureSession();
      }
    }
    expect(ids.size).toBe(4);
  });

  test('the refusal message carries no photo URI, path or session id', () => {
    startCaptureSession();
    const owner = activeCaptureSessionId();
    discardCaptureSession();
    startCaptureSession();
    let message = '';
    try {
      deliverCapturedPhoto(meta('late'), owner);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('Photo delivery failed: sessionChanged');
    expect(message).not.toContain('file://');
    expect(message).not.toContain('capture-session');
  });

  test('a refused photo of the OLD session never makes the sink unusable for the NEW session', () => {
    startCaptureSession();
    const owner = activeCaptureSessionId();
    discardCaptureSession();
    startCaptureSession();
    const ownerB = activeCaptureSessionId();
    expect(reasonOf(() => deliverCapturedPhoto(meta('late'), owner))).toBe('sessionChanged');
    deliverCapturedPhoto(meta('fresh'), ownerB);
    expect(photos().map(p => p.id)).toEqual(['fresh']);
  });
});

describe('session ownership with the REAL handler: the refusal removes the staged file and its metadata (C6.5.1)', () => {
  const ROOT = '/data/user/0/app/files';
  const TEMP = '/data/user/0/app/cache/raw1.jpg';

  function memoryFs() {
    const store = new Map<string, number>([[TEMP, 5000]]);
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

  test('the session is replaced while the capture runs: the handler reports failure, the staged and temp files are gone, session B and the store are untouched', async () => {
    startCaptureSession();
    const owner = activeCaptureSessionId(); // A: recorded when the capture starts
    const fsState = memoryFs();
    const handler = createCameraCaptureHandler({
      // The native capture "completes" only after the observation was replaced.
      requestCapture: async () => {
        discardCaptureSession();
        startCaptureSession(); // B
        return { kind: 'captured', file: { filePath: TEMP, width: 1440, height: 1920, orientation: 'up', isMirrored: false } };
      },
      loadFs: () => ({ ok: true, value: fsState.fs }),
      newId: () => 'late1',
      now: () => Date.UTC(2026, 10, 20, 12, 0, 0, 0),
      onPhotoCaptured: photo => deliverCapturedPhoto(photo, owner),
    });

    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(false);

    expect(fsState.store.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
    expect(photos()).toHaveLength(0);
    expect(getCaptureState().kind).toBe('active'); // B is still there and empty
  });

  test('the same capture in the SAME session is delivered and keeps its staged file (the fix does not break normal delivery)', async () => {
    startCaptureSession();
    const owner = activeCaptureSessionId();
    const fsState = memoryFs();
    const handler = createCameraCaptureHandler({
      requestCapture: async () => ({ kind: 'captured', file: { filePath: TEMP, width: 1440, height: 1920, orientation: 'up', isMirrored: false } }),
      loadFs: () => ({ ok: true, value: fsState.fs }),
      newId: () => 'ok1',
      now: () => Date.UTC(2026, 10, 20, 12, 0, 0, 0),
      onPhotoCaptured: photo => deliverCapturedPhoto(photo, owner),
    });
    await expect(handler.handleCapture({ flash: 'off' })).resolves.toBe(true);
    expect(photos().map(p => p.id)).toEqual(['ok1']);
    expect(getPhotoMetadata('ok1')).toBeDefined();
    expect([...fsState.store.keys()]).toEqual([`${ROOT}/photos/staging/ok1.jpg`]);
  });
});
