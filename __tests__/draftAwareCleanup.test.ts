// Native Keychain replaced by a recording fake (the workspace needs it).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);
// The camera file system is replaced by an in-memory one: every cleanup path loads it through `loadCameraFs`.
const mockFs: { current: unknown } = { current: null };
jest.mock('../src/services/camera/loadCameraFs', () => ({
  loadCameraFs: () => (mockFs.current ? { ok: true, value: mockFs.current } : { ok: false, error: 'unavailable' }),
}));

import { deliverReplacementPhoto, removeCapturedPhoto, startSessionPhotoCleanup, stopSessionPhotoCleanupForTests } from '../src/features/observations/camera/cameraCaptureSink';
import { discardTaskPhotos, startTaskPhotos, taskPhotoTarget } from '../src/features/observations/camera/taskPhotos';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { discardLocalWork } from '../src/features/sync/localWork';
import { resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import type { StagedPhotoMetadata } from '../src/services/camera/photoMetadata';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { setDraftStores, unavailablePhotoStore } from '../src/services/drafts/draftStoreHolder';
import type { PhotoStore } from '../src/services/drafts/draftTypes';
import { setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import { getSubmissionStore, setSubmissionStore } from '../src/services/sync/submissionStore';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { realDatabase } from '../test-utils/draftDbKit';
import { makeDraft, makePhoto } from '../test-utils/draftStoreContract';

/**
 * DB-2 step 5: photo cleanup is draft-aware. FIVE entry points that can delete a photo file, each run against eight
 * situations. The same file is always the one under test: `ph_1_1.jpg`, the first photo of synthetic draft 1.
 */
const FILE = 'ph_1_1.jpg';
const settle = async () => {
  for (let i = 0; i < 25; i++) {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
};
const meta = (id: string, fileName: string, fs: FakeCameraFs): StagedPhotoMetadata => ({
  id,
  uri: fs.uriOf(fileName),
  width: 1600,
  height: 1200,
  sizeBytes: 100_000,
  mimeType: 'image/jpeg',
  capturedAt: '2026-12-02T00:00:00.000Z',
  orientation: null,
  isMirrored: null,
  flash: 'off',
});

type EntryPoint = { name: string; run: (fs: FakeCameraFs) => Promise<void> };

/** Each driver leaves the staged file `FILE` orphaned in memory and asks the real cleanup path to delete it. */
const entryPoints: EntryPoint[] = [
  {
    name: 'worker removes a photo (createCapturedPhotoRemover)',
    run: async fs => {
      startCaptureSession();
      dispatchCapture({ type: 'photoAdded', photo: { id: 'photo-a', uri: fs.uriOf(FILE) }, now: 1 });
      await removeCapturedPhoto('photo-a');
    },
  },
  {
    name: 'worker retakes a photo (createCapturedPhotoReplacer deletes the original)',
    run: async fs => {
      startCaptureSession();
      dispatchCapture({ type: 'photoAdded', photo: { id: 'photo-a', uri: fs.uriOf(FILE) }, now: 1 });
      fs.stage('ph_9_9.jpg');
      const id = getCaptureState().kind === 'active' ? (getCaptureState() as { session: { id: string } }).session.id : '';
      await deliverReplacementPhoto(meta('photo-b', 'ph_9_9.jpg', fs), id, 'photo-a');
    },
  },
  {
    name: 'an observation session ends (session cleanup watcher, discard)',
    run: async fs => {
      startSessionPhotoCleanup();
      startCaptureSession();
      dispatchCapture({ type: 'photoAdded', photo: { id: 'photo-a', uri: fs.uriOf(FILE) }, now: 1 });
      dispatchCapture({ type: 'discard', now: 2 });
      await settle();
    },
  },
  {
    name: 'a Task photo set ends (Task cleanup watcher, discard)',
    run: async fs => {
      startTaskPhotos(10);
      const sessionId = taskPhotoTarget.activeSessionId();
      taskPhotoTarget.deliver(meta('task-photo-a', FILE, fs), sessionId);
      discardTaskPhotos();
      await settle();
    },
  },
  {
    name: 'sign-out discards queued Task work (discardLocalWork, cleanupSessionPhotos)',
    run: async fs => {
      getSubmissionStore().enqueue({ kind: 'taskCompletion', subjectId: 'task-synthetic', title: 'Synthetic', payload: { photos: [{ id: 'photo-a', uri: fs.uriOf(FILE) }] } });
      discardLocalWork();
      await settle();
    },
  },
];

const throwingStore: PhotoStore = { ...unavailablePhotoStore, deleteIfUnreferenced: async () => Promise.reject(new Error('store exploded')) };

type Situation = {
  name: string;
  /** Sets up the stores and the flag for one run and returns what to expect of the file and the draft row. */
  setup: (fs: FakeCameraFs) => Promise<{ fileSurvives: boolean; rowSurvives: boolean; check?: () => Promise<void> }>;
};

let stores: SqlDraftStores;
let faulty: Awaited<ReturnType<typeof realDatabase>>;

const draftWithFile = () => makeDraft(1, 1); // its photo 1 is `ph_1_1.jpg`
const rowCount = async () => Number((await faulty.db.execute('SELECT count(*) AS n FROM observation_photo WHERE file_name = ?', [FILE])).rows[0].n);

const situations: Situation[] = [
  {
    name: 'REFERENCED by a saved draft (flag on)',
    setup: async () => {
      setPersistenceEnabled(true);
      await stores.draftStore.save(draftWithFile());
      return { fileSurvives: true, rowSurvives: true };
    },
  },
  {
    name: 'UNREFERENCED (flag on, store available, no row)',
    setup: async () => {
      setPersistenceEnabled(true);
      return { fileSurvives: false, rowSurvives: false };
    },
  },
  {
    name: 'DATABASE LOCKED (flag on, a draft references the file, workspace locked)',
    setup: async () => {
      setPersistenceEnabled(true);
      await stores.draftStore.save(draftWithFile());
      await faulty.kit.manager.lock();
      return {
        fileSurvives: true,
        rowSurvives: true,
        check: async () => {
          await faulty.kit.manager.unlock({ accountRef: 'acct-ref-ALPHA-7f3a', companyRef: 'company-ref-NORTH-91c2' });
        },
      };
    },
  },
  {
    name: 'DATABASE ERROR (flag on, a draft references the file, the next transaction fails)',
    setup: async () => {
      setPersistenceEnabled(true);
      await stores.draftStore.save(draftWithFile());
      faulty.db.failNext = 'failed';
      return { fileSurvives: true, rowSurvives: true };
    },
  },
  {
    name: 'ROW INSERTED CONCURRENTLY (flag on, a save that references the file is queued first)',
    setup: async () => {
      setPersistenceEnabled(true);
      stores.draftStore.save(draftWithFile()).catch(() => undefined); // not awaited: it is ahead of the cleanup in the database queue
      return { fileSurvives: true, rowSurvives: true };
    },
  },
  {
    name: 'FLAG OFF, store unavailable (release and debug before step 6): deleted at once (R5)',
    setup: async () => {
      setPersistenceEnabled(false);
      setDraftStores(null); // default unavailable stores
      return { fileSurvives: false, rowSurvives: false };
    },
  },
  {
    name: 'FLAG ON, store unavailable (nothing registered): nothing is deleted (R2)',
    setup: async () => {
      setPersistenceEnabled(true);
      setDraftStores(null);
      return { fileSurvives: true, rowSurvives: false };
    },
  },
  {
    name: 'FLAG ON, store throws: nothing is deleted (R2)',
    setup: async () => {
      setPersistenceEnabled(true);
      setDraftStores({ drafts: stores.draftStore, photos: throwingStore });
      return { fileSurvives: true, rowSurvives: false };
    },
  },
];

beforeEach(async () => {
  fakeKeychain.reset();
  faulty = await realDatabase();
  stores = new SqlDraftStores(() => faulty.db);
  setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
  setPersistenceEnabled(false);
  setSubmissionStore(null);
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
  mockFs.current = null;
});

afterEach(async () => {
  stopSessionPhotoCleanupForTests();
  discardTaskPhotos();
  resetCaptureSession();
  setPersistenceEnabled(false);
  setDraftStores(null);
  setSubmissionStore(null);
  mockFs.current = null;
  await settle();
});

describe('draft-aware cleanup: 5 entry points x 8 situations', () => {
  for (const entry of entryPoints) {
    describe(entry.name, () => {
      test.each(situations.map(s => [s.name, s] as const))('%s', async (_label, situation) => {
        const fs = new FakeCameraFs();
        fs.stage(FILE);
        mockFs.current = fs;
        const expected = await situation.setup(fs);

        await entry.run(fs);
        await settle();

        expect(fs.has(FILE)).toBe(expected.fileSurvives);
        // The unlink was attempted exactly when the file was supposed to go.
        expect(fs.unlinked.filter(p => p === fs.pathOf(FILE))).toHaveLength(expected.fileSurvives ? 0 : 1);
        // Whatever the cleanup did, it never touched the draft row, and it left no other staged file deleted by mistake.
        if (expected.check) {
          await expected.check();
        }
        expect(await rowCount()).toBe(expected.rowSurvives ? 1 : 0);
      });
    });
  }
});

describe('the persistence flag decides, not the availability of the store', () => {
  test('flag OFF never consults the store at all (R5)', async () => {
    const fs = new FakeCameraFs();
    fs.stage(FILE);
    mockFs.current = fs;
    const spy = jest.fn();
    setDraftStores({ drafts: stores.draftStore, photos: { ...unavailablePhotoStore, deleteIfUnreferenced: spy } });
    setPersistenceEnabled(false);
    await entryPoints[0].run(fs);
    expect(spy).not.toHaveBeenCalled();
    expect(fs.has(FILE)).toBe(false);
  });

  test('flag ON consults the store for every deletion and never unlinks on its own (R1)', async () => {
    const fs = new FakeCameraFs();
    fs.stage(FILE);
    mockFs.current = fs;
    const spy = jest.fn(async () => ({ status: 'kept' as const }));
    setDraftStores({ drafts: stores.draftStore, photos: { ...unavailablePhotoStore, deleteIfUnreferenced: spy } });
    setPersistenceEnabled(true);
    await entryPoints[0].run(fs);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual([FILE, expect.any(Function)]);
    expect(fs.unlinked).toEqual([]);
  });

  test('a uri that is not a staged photo is never passed on or deleted, flag on or off', async () => {
    const fs = new FakeCameraFs();
    fs.files.set('/data/user/0/synthetic.app/files/other/ph_1_1.jpg', 5);
    mockFs.current = fs;
    for (const flag of [false, true]) {
      setPersistenceEnabled(flag);
      startCaptureSession();
      dispatchCapture({ type: 'photoAdded', photo: { id: 'photo-x', uri: 'file:///data/user/0/synthetic.app/files/other/ph_1_1.jpg' }, now: 1 });
      await removeCapturedPhoto('photo-x');
      resetCaptureSession();
    }
    expect(fs.unlinked).toEqual([]);
    expect(fs.files.size).toBe(1);
  });
});

describe('the other photos of the same draft are never touched', () => {
  test('removing one unreferenced file leaves every referenced file in place', async () => {
    const fs = new FakeCameraFs();
    setPersistenceEnabled(true);
    mockFs.current = fs;
    await stores.draftStore.save(makeDraft(1, 3));
    for (const n of [1, 2, 3]) fs.stage(`ph_1_${n}.jpg`);
    fs.stage('ph_7_7.jpg'); // an orphan: no row
    startCaptureSession();
    dispatchCapture({ type: 'photoAdded', photo: { id: 'p-orphan', uri: fs.uriOf('ph_7_7.jpg') }, now: 1 });
    dispatchCapture({ type: 'photoAdded', photo: { id: 'p-ref', uri: fs.uriOf('ph_1_2.jpg') }, now: 2 });
    await removeCapturedPhoto('p-orphan');
    await removeCapturedPhoto('p-ref'); // referenced by the saved draft: kept
    expect(fs.names()).toEqual(['ph_1_1.jpg', 'ph_1_2.jpg', 'ph_1_3.jpg']);
    expect((await stores.photoStore.referencedFiles()).status).toBe('ok');
    expect(makePhoto(1, 1).fileName).toBe('ph_1_1.jpg');
  });
});
