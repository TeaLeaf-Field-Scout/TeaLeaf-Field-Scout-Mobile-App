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
const mockFs: { current: unknown } = { current: null };
jest.mock('../src/services/camera/loadCameraFs', () => ({
  loadCameraFs: () => (mockFs.current ? { ok: true, value: mockFs.current } : { ok: false, error: 'unavailable' }),
}));
const mockEntries: { current: { name: string; size: number; isFile: boolean; legacy?: boolean }[] } = { current: [] };
jest.mock('../src/services/camera/loadStagingList', () => ({
  loadStagingLister: () => ({ ok: true, value: { listStaging: async () => mockEntries.current } }),
}));

import { createDebugRuntime } from '../src/dev/db/debugRuntime';
import * as dev from '../src/dev/db/draftDevActions';
import { installDebugPersistence } from '../src/dev/db/installPersistence';
import { stopDraftAutosaveForTests } from '../src/features/observations/capture/draftPersistence';
import { getCaptureState, resetCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { setPhotoWorkspace } from '../src/services/camera/photoFolder';
import { getDraftStore, setDraftStores } from '../src/services/drafts/draftStoreHolder';
import { setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import { setSignInGate } from '../src/features/auth/signInGate';
import { setObservationRepositories } from '../src/features/observations/repositories';
import { setWorkspaceSession, unlockWorkspaceSession } from '../src/services/workspaceRuntime/workspaceSession';
import type { KeyValueStore } from '../src/services/workspace/PersistentWorkspaceRegistry';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { createKit } from '../test-utils/workspaceTestKit';
import { makeDraft } from '../test-utils/draftStoreContract';

class MemoryStore implements KeyValueStore {
  items = new Map<string, string>();
  async getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

async function signedInWorld() {
  fakeKeychain.reset();
  const kit = await createKit();
  mockRuntime.current = createDebugRuntime({ driver: kit.driver, keyStore: kit.keyStore, store: new MemoryStore() });
  mockFs.current = new FakeCameraFs();
  await installDebugPersistence();
  expect(await unlockWorkspaceSession()).toEqual({ status: 'ready' }); // what a sign-in does
  return { kit, fs: mockFs.current as FakeCameraFs };
}

beforeEach(() => {
  resetCaptureSession();
  mockEntries.current = [];
});
afterEach(() => {
  dev.storageFull(false);
  stopDraftAutosaveForTests();
  resetCaptureSession();
  setWorkspaceSession(null);
  setSignInGate(null);
  setDraftStores(null);
  setPersistenceEnabled(false);
  setPhotoWorkspace(null);
  setObservationRepositories(null);
  mockRuntime.current = null;
  mockFs.current = null;
});

describe('debug device hooks for drafts and photos (DB-2 step 10)', () => {
  test('counts: an empty workspace has no drafts, and the schema is at version 2', async () => {
    await signedInWorld();
    expect(await dev.counts()).toEqual(['drafts=0', 'photoRows=0', 'photoRowsMissing=0', 'user_version=2']);
  });

  test('createDraft: the note is saved and the autosave says "saved" only after the commit', async () => {
    await signedInWorld();
    const lines = await dev.createDraft('synthetic');
    expect(lines[0]).toBe('autosave status: saved');
    expect(lines).toContain('drafts=1');
    expect(dev.saveStatus()).toEqual(['autosave status: saved']);
  });

  test('100 autosaves: all commit, still one draft row for the session', async () => {
    await signedInWorld();
    const lines = await dev.autosaves(100);
    expect(lines[0]).toMatch(/^autosaves asked=100 committed=100 notCommitted=0 /);
    expect(lines[1]).toMatch(/rowsOfThisSession=1$/);
    expect(lines[2]).toBe('last status: saved');
  });

  test('integrity and cipher checks report on the open database', async () => {
    await signedInWorld();
    const lines = await dev.integrity();
    expect(lines.join('|')).toMatch(/quick_check=ok ok=true/);
    expect(lines).toContain('integrity_check=ok');
    expect(lines).toContain('foreign_key_check rows=0');
    expect(lines).toContain('user_version=2');
  });

  test('locked: every database hook says so instead of throwing', async () => {
    await signedInWorld();
    await (mockRuntime.current as { manager: { lock(): Promise<void> } }).manager.lock();
    expect(await dev.counts()).toEqual(['counts: the database is locked or unavailable']);
    expect(await dev.integrity()).toEqual(['integrity: the database is locked or unavailable']);
  });

  test('storage full injected in JavaScript: the save is refused, the notice is not "saved", the stored draft is untouched, and removing it recovers', async () => {
    await signedInWorld();
    await dev.createDraft('first');
    const before = await getDraftStore().list();
    expect(dev.storageFull(true)[0]).toMatch(/ON/);
    const lines = await dev.createDraft('second');
    expect(lines[0]).toBe('autosave status: storageFull');
    // The session is still open with the new note; nothing was lost silently and nothing was written.
    expect(getCaptureState().kind).toBe('active');
    const during = await getDraftStore().list();
    expect(during).toEqual(before);
    expect(dev.storageFull(false)[0]).toMatch(/OFF/);
    expect((await dev.createDraft('third'))[0]).toBe('autosave status: saved');
  });

  test('photo consistency: a row without a file, a workspace file without a row and the legacy files are told apart; nothing is changed', async () => {
    const { fs } = await signedInWorld();
    await getDraftStore().save(makeDraft(1, 2)); // rows reference ph_1_1.jpg and ph_1_2.jpg
    mockEntries.current = [
      { name: 'ph_1_1.jpg', size: 10, isFile: true }, // the first row's file exists
      { name: 'ph_orphan_1.jpg', size: 10, isFile: true }, // nothing references it
      { name: 'ph_old_1.jpg', size: 10, isFile: true, legacy: true },
    ];
    const lines = await dev.photoConsistency();
    expect(lines[0]).toMatch(/rowsReferencing=2/);
    expect(lines[1]).toMatch(/^rowsWithoutFile=1 ph_1_2\.jpg/);
    expect(lines[2]).toMatch(/^workspaceFilesWithoutRow=1 ph_orphan_1\.jpg/);
    expect(lines[3]).toMatch(/^legacyStagingFiles=1 /);
    expect(fs.unlinked).toEqual([]); // read only
  });
});
