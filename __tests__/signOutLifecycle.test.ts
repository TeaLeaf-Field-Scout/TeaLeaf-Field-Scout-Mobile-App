// Native Keychain replaced by a recording fake (the workspace needs it).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn(), isSQLCipher: () => true }));
const mockFs: { current: unknown } = { current: null };
jest.mock('../src/services/camera/loadCameraFs', () => ({
  loadCameraFs: () => (mockFs.current ? { ok: true, value: mockFs.current } : { ok: false, error: 'unavailable' }),
}));

import { setAuthAdapter } from '../src/features/auth/authPort';
import { runSignInGate, setSignInGate } from '../src/features/auth/signInGate';
import { useAuthStore } from '../src/features/auth/authStore';
import { startTaskPhotos, taskPhotoTarget } from '../src/features/observations/camera/taskPhotos';
import { saveActiveDraftNow, startDraftAutosave, stopDraftAutosaveForTests } from '../src/features/observations/capture/draftPersistence';
import { dispatchCapture, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { afterSignOut } from '../src/features/sync/localWork';
import { resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import type { StagedPhotoMetadata } from '../src/services/camera/photoMetadata';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { areDraftStoresAvailable, setDraftStores, unavailableDraftStore } from '../src/services/drafts/draftStoreHolder';
import type { DraftStore } from '../src/services/drafts/draftTypes';
import { setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import { setWorkspaceSession, unlockWorkspaceSession } from '../src/services/workspaceRuntime/workspaceSession';
import type { UnlockOutcome } from '../src/services/workspaceRuntime/workspaceSession';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { realDatabase } from '../test-utils/draftDbKit';

/**
 * DB-2 step 8: sign-in opens the workspace (a different one than the first is refused), sign-out deletes the in-memory Task photos
 * BEFORE the workspace locks, finishes the draft saves, then locks; "saved" is claimed only after a commit.
 */
const TASK_FILE = 'ph_task_1.jpg';
const meta = (fs: FakeCameraFs): StagedPhotoMetadata => ({
  id: 'task-photo-a',
  uri: fs.uriOf(TASK_FILE),
  width: 1600,
  height: 1200,
  sizeBytes: 100_000,
  mimeType: 'image/jpeg',
  capturedAt: '2026-12-02T00:00:00.000Z',
  orientation: null,
  isMirrored: null,
  flash: 'off',
});

beforeEach(() => {
  fakeKeychain.reset();
  mockFs.current = null;
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
  setAuthAdapter({ signIn: async () => ({ kind: 'success' }), unlockOffline: async () => ({ kind: 'success' }) });
  useAuthStore.setState({ signedIn: false });
});
afterEach(() => {
  setWorkspaceSession(null);
  setSignInGate(null);
  setDraftStores(null);
  setPersistenceEnabled(false);
  stopDraftAutosaveForTests();
  setAuthAdapter(null);
  useAuthStore.setState({ signedIn: false });
  resetCaptureSession();
});

describe('sign-in opens the workspace', () => {
  const handlers = (outcome: UnlockOutcome | Error) => {
    const unlock = jest.fn(async () => {
      if (outcome instanceof Error) throw outcome;
      return outcome;
    });
    setWorkspaceSession({ unlock, lock: async () => undefined });
    // What the debug installer registers: the gate opens the workspace and only "restartRequired" blocks the sign-in.
    setSignInGate(async () => ((await unlockWorkspaceSession()).status === 'restartRequired' ? 'restartRequired' : 'allow'));
    return unlock;
  };

  test('ready: signed in', async () => {
    const unlock = handlers({ status: 'ready' });
    await expect(useAuthStore.getState().signIn({ workerId: 'W-1', password: 'pw' })).resolves.toEqual({ kind: 'success' });
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().signedIn).toBe(true);
  });

  test('restartRequired (a different workspace than the first of this process, D2-2): NOT signed in, told so', async () => {
    handlers({ status: 'restartRequired' });
    await expect(useAuthStore.getState().signIn({ workerId: 'W-2', password: 'pw' })).resolves.toEqual({ kind: 'restartRequired' });
    expect(useAuthStore.getState().signedIn).toBe(false);
    await expect(useAuthStore.getState().unlockOffline()).resolves.toEqual({ kind: 'restartRequired' });
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test.each([['unavailable (release, or the database could not be opened)', { status: 'unavailable' } as UnlockOutcome], ['a handler that throws', new Error('boom')]])(
    '%s: signed in anyway, drafts are simply unavailable',
    async (_name, outcome) => {
      handlers(outcome);
      await expect(useAuthStore.getState().signIn({ workerId: 'W-1', password: 'pw' })).resolves.toEqual({ kind: 'success' });
      expect(useAuthStore.getState().signedIn).toBe(true);
    },
  );

  test('a failed sign-in never touches the workspace', async () => {
    const unlock = handlers({ status: 'ready' });
    setAuthAdapter({ signIn: async () => ({ kind: 'failed' }), unlockOffline: async () => ({ kind: 'failed' }) });
    await useAuthStore.getState().signIn({ workerId: 'W-1', password: 'bad' });
    expect(unlock).not.toHaveBeenCalled();
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('a gate that throws never blocks the sign-in', async () => {
    setSignInGate(async () => Promise.reject(new Error('gate failed')));
    await expect(runSignInGate()).resolves.toBe('allow');
    await expect(useAuthStore.getState().signIn({ workerId: 'W-1', password: 'pw' })).resolves.toEqual({ kind: 'success' });
    expect(useAuthStore.getState().signedIn).toBe(true);
  });

  test('no gate and no handlers (a release build): nothing is opened and the sign-in behaves as before', async () => {
    await expect(useAuthStore.getState().signIn({ workerId: 'W-1', password: 'pw' })).resolves.toEqual({ kind: 'success' });
    expect(useAuthStore.getState().signedIn).toBe(true);
  });
});

describe('sign-out: Task photos first, then the pending saves, then the lock', () => {
  test('the in-memory Task photo file is deleted while the database is still open; the lock comes after', async () => {
    const { db, kit } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    const fs = new FakeCameraFs();
    mockFs.current = fs;
    setPersistenceEnabled(true);
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    fs.stage(TASK_FILE);
    startTaskPhotos(10);
    taskPhotoTarget.deliver(meta(fs), taskPhotoTarget.activeSessionId());

    const events: string[] = [];
    setWorkspaceSession({
      unlock: async () => ({ status: 'ready' }),
      lock: async () => {
        events.push(`lock (task file still present: ${fs.has(TASK_FILE)})`);
        setDraftStores(null);
        await kit.manager.lock();
      },
    });
    useAuthStore.setState({ signedIn: true });
    useAuthStore.getState().signOut();
    for (let i = 0; i < 40 && events.length === 0; i++) {
      await new Promise<void>(resolve => setTimeout(resolve, 5));
    }
    expect(events).toEqual(['lock (task file still present: false)']);
    expect(fs.unlinked).toEqual([fs.pathOf(TASK_FILE)]);
  });

  test('control: when the store is already locked the same file is KEPT (rule R2), which is why the order matters', async () => {
    const { db, kit } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    const fs = new FakeCameraFs();
    mockFs.current = fs;
    setPersistenceEnabled(true);
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    fs.stage(TASK_FILE);
    startTaskPhotos(10);
    taskPhotoTarget.deliver(meta(fs), taskPhotoTarget.activeSessionId());
    await kit.manager.lock();
    useAuthStore.setState({ signedIn: true });
    useAuthStore.getState().signOut();
    await afterSignOut();
    expect(fs.has(TASK_FILE)).toBe(true);
    expect(fs.unlinked).toEqual([]);
  });

  test('a sign-out during an IN-FLIGHT save neither loses nor half-saves the draft: the lock waits for the commit, and the draft is whole', async () => {
    const { db, kit } = await realDatabase();
    const real = new SqlDraftStores(() => db);
    mockFs.current = new FakeCameraFs();
    setPersistenceEnabled(true);
    let open: () => void = () => undefined;
    const gate = new Promise<void>(resolve => {
      open = resolve;
    });
    let started = 0;
    const slow: DraftStore = {
      ...real.draftStore,
      save: async draft => {
        started += 1;
        await gate; // the save is "in flight" until the test lets it go
        return real.draftStore.save(draft);
      },
    };
    setDraftStores({ drafts: slow, photos: real.photoStore });
    startDraftAutosave();
    startCaptureSession();
    dispatchCapture({ type: 'detailsChanged', patch: { notes: 'synthetic in flight' }, now: Date.now() });
    dispatchCapture({ type: 'goToStep', step: 'location', now: Date.now() }); // an immediate save is now waiting on the gate
    expect(started).toBe(1);

    const events: string[] = [];
    setWorkspaceSession({
      unlock: async () => ({ status: 'ready' }),
      lock: async () => {
        // What the database holds at the moment the lock is asked for.
        const rows = (await db.execute('SELECT step, session_json FROM capture_draft')).rows;
        events.push(`lock: drafts=${rows.length} step=${String(rows[0]?.step)} hasNote=${String(rows[0]?.session_json).includes('synthetic in flight')}`);
        setDraftStores(null);
        await kit.manager.lock();
      },
    });
    useAuthStore.setState({ signedIn: true });
    useAuthStore.getState().signOut(); // signed out while the save is still waiting
    await new Promise<void>(resolve => setTimeout(resolve, 30));
    expect(events).toEqual([]); // the lock did NOT go ahead of the commit

    open();
    for (let i = 0; i < 60 && events.length === 0; i++) {
      await new Promise<void>(resolve => setTimeout(resolve, 10));
    }
    expect(events).toEqual(['lock: drafts=1 step=location hasNote=true']); // committed whole: the latest step AND the note
  });

  test('afterSignOut never throws, even when the lock handler does', async () => {
    setWorkspaceSession({ unlock: async () => ({ status: 'ready' }), lock: async () => Promise.reject(new Error('lock failed')) });
    await expect(afterSignOut()).resolves.toBeUndefined();
  });
});

describe('saveActiveDraftNow: "saved" only after a commit', () => {
  const fileSystem = () => {
    const fs = new FakeCameraFs();
    mockFs.current = fs;
    return fs;
  };
  const withNotes = () => {
    startCaptureSession();
    dispatchCapture({ type: 'detailsChanged', patch: { notes: 'synthetic notes' }, now: Date.now() });
  };

  test('persistence off, or no store registered: false (nothing is saved, so nothing may be signed out as "saved")', async () => {
    fileSystem();
    startDraftAutosave();
    withNotes();
    await expect(saveActiveDraftNow()).resolves.toBe(false);
    setPersistenceEnabled(true);
    expect(areDraftStoresAvailable()).toBe(false);
    await expect(saveActiveDraftNow()).resolves.toBe(false);
  });

  test('a committed save: true, and the row is really there', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    fileSystem();
    setPersistenceEnabled(true);
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    startDraftAutosave();
    withNotes();
    await expect(saveActiveDraftNow()).resolves.toBe(true);
    const listed = await stores.draftStore.list();
    expect(listed.status === 'loaded' && listed.drafts).toHaveLength(1);
  });

  test.each(['storageFull', 'failed', 'unavailable'] as const)('the store answers %s: false, and the draft stays pending (nothing is dropped)', async status => {
    fileSystem();
    setPersistenceEnabled(true);
    const refusing: DraftStore = { ...unavailableDraftStore, save: async () => ({ status }) };
    setDraftStores({ drafts: refusing, photos: new SqlDraftStores(() => null).photoStore });
    startDraftAutosave();
    withNotes();
    await expect(saveActiveDraftNow()).resolves.toBe(false);
  });

  test('nothing entered yet: nothing to save, so leaving is safe (true)', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    fileSystem();
    setPersistenceEnabled(true);
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    startDraftAutosave();
    startCaptureSession();
    await expect(saveActiveDraftNow()).resolves.toBe(true);
  });
});
