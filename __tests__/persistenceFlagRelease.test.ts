// Native modules replaced by fakes: the real engine and Keychain are device-only.
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn(), isSQLCipher: () => true }));
const mockRuntime: { current: unknown } = { current: null };
jest.mock('../src/dev/db/debugRuntime', () => ({
  ...jest.requireActual('../src/dev/db/debugRuntime'),
  getDebugRuntime: () => {
    if (!mockRuntime.current) throw new Error('no runtime');
    return mockRuntime.current;
  },
}));

import { createDraftAutosave } from '../src/features/observations/capture/draftAutosave';
import { createDebugRuntime } from '../src/dev/db/debugRuntime';
import { installDebugPersistence } from '../src/dev/db/installPersistence';
import { currentPhotoWorkspace, setPhotoWorkspace } from '../src/services/camera/photoFolder';
import { deleteStagedPhotoFile } from '../src/services/camera/photoFiles';
import { runSignInGate, setSignInGate } from '../src/features/auth/signInGate';
import { lockWorkspaceSession, setWorkspaceSession, unlockWorkspaceSession } from '../src/services/workspaceRuntime/workspaceSession';
import { getDraftStore, getPhotoStore, setDraftStores, unavailableDraftStore, unavailablePhotoStore } from '../src/services/drafts/draftStoreHolder';
import { isPersistenceEnabled, setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import type { KeyValueStore } from '../src/services/workspace/PersistentWorkspaceRegistry';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { createKit } from '../test-utils/workspaceTestKit';
import { addPhoto, createCaptureStore, startSession } from '../test-utils/sessionFixtures';

declare const __dirname: string;
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare function require(id: 'fs'): { readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[]; readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string; relative(from: string, to: string): string };
const nodeFs = require('fs');
const nodePath = require('path');

const setDev = (value: boolean) => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = value;
};

class MemoryStore implements KeyValueStore {
  items = new Map<string, string>();
  async getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

beforeEach(() => {
  fakeKeychain.reset();
  setPersistenceEnabled(false);
  setDraftStores(null);
  mockRuntime.current = null;
});
afterEach(() => {
  setDev(true);
  setPersistenceEnabled(false);
  setDraftStores(null);
  setWorkspaceSession(null);
  setSignInGate(null);
  setPhotoWorkspace(null);
});

describe('a release build can never turn persistence on', () => {
  test('turning it on is ignored in a release build, and it never latches for a later debug read', () => {
    setDev(false);
    setPersistenceEnabled(true);
    expect(isPersistenceEnabled()).toBe(false);
    setDev(true);
    expect(isPersistenceEnabled()).toBe(false); // it was never turned on
  });

  test('a flag turned on in a debug build reads false the moment the build is a release build', () => {
    setPersistenceEnabled(true);
    expect(isPersistenceEnabled()).toBe(true);
    setDev(false);
    expect(isPersistenceEnabled()).toBe(false);
  });

  test('in a release build the photo cleanup keeps today\'s immediate delete and never asks the store', async () => {
    setDev(false);
    setPersistenceEnabled(true); // ignored
    const spy = jest.fn();
    setDraftStores({ drafts: unavailableDraftStore, photos: { ...unavailablePhotoStore, deleteIfUnreferenced: spy } });
    const fs = new FakeCameraFs();
    fs.stage('ph_r_1.jpg');
    expect(await deleteStagedPhotoFile(fs, fs.uriOf('ph_r_1.jpg'))).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    expect(fs.has('ph_r_1.jpg')).toBe(false);
  });

  test('the autosave saves nothing in a release build, whatever the capture store does', async () => {
    setDev(false);
    const capture = createCaptureStore();
    const save = jest.fn();
    const fs = new FakeCameraFs();
    const autosave = createDraftAutosave({
      getState: capture.getState,
      subscribe: capture.subscribe,
      getDraftStore: () => ({ ...unavailableDraftStore, save }),
      loadFs: () => ({ ok: true, value: fs }),
      persistenceEnabled: isPersistenceEnabled,
      metadataOf: () => undefined,
      now: Date.now,
      setTimer: () => 0,
      clearTimer: () => undefined,
      subscribeBackground: () => () => undefined,
    });
    autosave.start();
    startSession(capture);
    addPhoto(capture, fs, 1);
    await autosave.flush();
    expect(save).not.toHaveBeenCalled();
    expect(autosave.status()).toEqual({ kind: 'off' });
  });

  test('the installer does nothing in a release build', async () => {
    setDev(false);
    expect(await installDebugPersistence()).toBe('unavailable');
    expect(isPersistenceEnabled()).toBe(false);
    expect(getDraftStore()).toBe(unavailableDraftStore);
  });

  test('source: only the debug installer turns the flag on, and index.js loads it only under __DEV__', () => {
    const callers: string[] = [];
    const walk = (folder: string) => {
      for (const entry of nodeFs.readdirSync(folder, { withFileTypes: true })) {
        const full = nodePath.join(folder, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
        } else if (/\.tsx?$/.test(entry.name) && /setPersistenceEnabled\(/.test(nodeFs.readFileSync(full, 'utf8'))) {
          callers.push(nodePath.relative(nodePath.join(__dirname, '..'), full).split('\\').join('/'));
        }
      }
    };
    walk(nodePath.join(__dirname, '..', 'src'));
    expect(callers.sort()).toEqual(['src/dev/db/installPersistence.ts', 'src/services/drafts/persistenceFlag.ts']);
    const entry = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'index.js'), 'utf8');
    expect(entry).toMatch(/if \(__DEV__\) \{\s*require\('\.\/src\/dev\/db\/installPersistence'\)\.installDebugPersistence\(\);\s*\}/);
    expect(entry.match(/installPersistence/g)).toHaveLength(1); // the one guarded require, nothing else
  });
});

describe('the debug installer (fake engine)', () => {
  async function debugRuntime() {
    const kit = await createKit();
    const runtime = createDebugRuntime({ driver: kit.driver, keyStore: kit.keyStore, store: new MemoryStore() });
    mockRuntime.current = runtime;
    return { kit, runtime };
  }

  test('the flag is on BEFORE the first await: there is no gap in which a delete could run unguarded', async () => {
    await debugRuntime();
    const pending = installDebugPersistence();
    expect(isPersistenceEnabled()).toBe(true); // synchronously, before anything was opened
    // While the workspace is still opening, no store is registered: a delete is refused, not allowed.
    const fs = new FakeCameraFs();
    fs.stage('ph_g_1.jpg');
    expect(getPhotoStore()).toBe(unavailablePhotoStore);
    expect(await deleteStagedPhotoFile(fs, fs.uriOf('ph_g_1.jpg'))).toBe(false);
    expect(fs.has('ph_g_1.jpg')).toBe(true);
    expect(await pending).toBe('ready');
  });

  test('it registers the workspace session but opens NOTHING: the app starts signed out, so no key sits in memory behind the sign-in screen', async () => {
    const { runtime } = await debugRuntime();
    expect(await installDebugPersistence()).toBe('ready');
    expect(runtime.manager.activeWorkspace()).toBeNull();
    expect(getDraftStore()).toBe(unavailableDraftStore);
    expect(currentPhotoWorkspace()).toBeNull();
    expect((await runtime.manager.listWorkspaces()).length).toBe(0);
  });

  test('sign-in opens the synthetic workspace (created the first time), points the photo folder and the stores at it; sign-out locks it and clears both; the next sign-in finds the same workspace', async () => {
    const { runtime } = await debugRuntime();
    await installDebugPersistence();
    expect(await unlockWorkspaceSession()).toEqual({ status: 'ready' });
    const first = runtime.manager.activeWorkspace();
    expect(first).not.toBeNull();
    expect(getDraftStore()).not.toBe(unavailableDraftStore);
    expect(currentPhotoWorkspace()).toBe(first?.workspaceId);

    await lockWorkspaceSession();
    expect(runtime.manager.activeWorkspace()).toBeNull();
    expect(getDraftStore()).toBe(unavailableDraftStore);
    expect(getPhotoStore()).toBe(unavailablePhotoStore);
    expect(currentPhotoWorkspace()).toBeNull();

    expect(await unlockWorkspaceSession()).toEqual({ status: 'ready' });
    expect(runtime.manager.activeWorkspace()?.workspaceId).toBe(first?.workspaceId); // not a new workspace
    expect((await runtime.manager.listWorkspaces()).length).toBe(1);
  });

  test('a lock deletes nothing: the files of a draft stay and the stores simply become unavailable (rule R4)', async () => {
    await debugRuntime();
    await installDebugPersistence();
    await unlockWorkspaceSession();
    const fs = new FakeCameraFs();
    fs.stage('ph_k_1.jpg');
    const path = fs.pathOf('ph_k_1.jpg'); // in the workspace folder, which the lock leaves alone
    await lockWorkspaceSession();
    expect(fs.files.has(path)).toBe(true);
    expect(fs.unlinked).toEqual([]);
    expect(getPhotoStore()).toBe(unavailablePhotoStore); // a later delete asks this store and is refused (draftAwareCleanup, "database locked")
  });

  test('the installer registers the sign-in gate: a successful sign-in opens the workspace, and only "restartRequired" blocks it', async () => {
    const { runtime } = await debugRuntime();
    await installDebugPersistence();
    expect(await runSignInGate()).toBe('allow');
    expect(runtime.manager.activeWorkspace()).not.toBeNull();
    jest.spyOn(runtime.manager, 'unlock').mockResolvedValue({ ok: false, reason: 'RESTART_REQUIRED' });
    expect(await runSignInGate()).toBe('restartRequired');
    jest.spyOn(runtime.manager, 'unlock').mockResolvedValue({ ok: false, reason: 'UNREADABLE' });
    expect(await runSignInGate()).toBe('allow'); // a database problem never blocks the sign-in
  });

  test('another workspace than the first of this process: restartRequired, and nothing is registered', async () => {
    const { runtime } = await debugRuntime();
    await installDebugPersistence();
    jest.spyOn(runtime.manager, 'unlock').mockResolvedValue({ ok: false, reason: 'RESTART_REQUIRED' });
    expect(await unlockWorkspaceSession()).toEqual({ status: 'restartRequired' });
    expect(getDraftStore()).toBe(unavailableDraftStore);
    expect(currentPhotoWorkspace()).toBeNull();
  });

  test('a database that cannot be opened leaves the stores unavailable: nothing is saved and nothing is deleted', async () => {
    const { runtime } = await debugRuntime();
    await installDebugPersistence();
    jest.spyOn(runtime.manager, 'unlock').mockResolvedValue({ ok: false, reason: 'UNREADABLE' });
    expect(await unlockWorkspaceSession()).toEqual({ status: 'unavailable' });
    expect(isPersistenceEnabled()).toBe(true); // flag stays on: no unguarded delete after a failed open
    expect(getPhotoStore()).toBe(unavailablePhotoStore);
    const fs = new FakeCameraFs();
    fs.stage('ph_g_2.jpg');
    expect(await deleteStagedPhotoFile(fs, fs.uriOf('ph_g_2.jpg'))).toBe(false);
  });

  test('a runtime that cannot be created is reported as unavailable at sign-in, never thrown', async () => {
    mockRuntime.current = null; // getDebugRuntime throws
    expect(await installDebugPersistence()).toBe('ready');
    expect(await unlockWorkspaceSession()).toEqual({ status: 'unavailable' });
    expect(isPersistenceEnabled()).toBe(true);
  });
});
