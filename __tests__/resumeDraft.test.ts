// Native Keychain replaced by a recording fake (the workspace needs it).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { createDraftAutosave } from '../src/features/observations/capture/draftAutosave';
import { resumeDraft } from '../src/features/observations/capture/resumeDraft';
import { setPhotoWorkspace } from '../src/services/camera/photoFolder';
import { getPhotoMetadata, hasPhotoMetadata, resetPhotoMetadataStoreForTests, setPhotoMetadata } from '../src/services/camera/photoMetadataStore';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { setDraftStores, unavailableDraftStore } from '../src/services/drafts/draftStoreHolder';
import type { DraftStore } from '../src/services/drafts/draftTypes';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { realDatabase } from '../test-utils/draftDbKit';
import { addPhoto, createCaptureStore, metaFor, photoFileOf, photoIdOf, SESSION_ID, startSession, tick } from '../test-utils/sessionFixtures';

async function world() {
  fakeKeychain.reset();
  const { db } = await realDatabase();
  const stores = new SqlDraftStores(() => db);
  const spy = { saves: 0 };
  const drafts: DraftStore = {
    ...stores.draftStore,
    save: draft => {
      spy.saves += 1;
      return stores.draftStore.save(draft);
    },
  };
  setDraftStores({ drafts, photos: stores.photoStore });
  const capture = createCaptureStore();
  const fs = new FakeCameraFs();
  const metadata = new Map<string, ReturnType<typeof metaFor>>();
  const autosave = createDraftAutosave({
    getState: capture.getState,
    subscribe: capture.subscribe,
    getDraftStore: () => drafts,
    loadFs: () => ({ ok: true, value: fs }),
    persistenceEnabled: () => true,
    metadataOf: id => metadata.get(id),
    now: () => 1_900_000_000_000,
    setTimer: () => 0,
    clearTimer: () => undefined,
    subscribeBackground: () => () => undefined,
  });
  autosave.start();
  const resume = (id: string, over: Parameters<typeof resumeDraft>[1] = {}) =>
    resumeDraft(id, { draftStore: () => drafts, photoStore: () => stores.photoStore, loadFs: () => ({ ok: true, value: fs }), getState: capture.getState, dispatch: capture.dispatch, autosave: () => autosave, ...over });
  return { db, stores, drafts, capture, fs, metadata, autosave, spy, resume };
}

type World = Awaited<ReturnType<typeof world>>;

async function saveAThreePhotoDraft(w: World) {
  startSession(w.capture, 'ASG-SYN-1');
  for (const n of [1, 2, 3]) {
    w.metadata.set(photoIdOf(n), metaFor(w.fs, n));
    addPhoto(w.capture, w.fs, n);
  }
  w.capture.dispatch({ type: 'goToStep', step: 'location', now: tick() });
  w.capture.dispatch({ type: 'detailsChanged', patch: { notes: 'synthetic notes' }, now: tick() });
  await w.autosave.flush();
  const before = w.capture.session();
  w.capture.dispatch({ type: 'reset' });
  await w.autosave.flush();
  return before;
}

beforeEach(() => {
  resetPhotoMetadataStoreForTests();
});
afterEach(() => {
  setDraftStores(null);
  resetPhotoMetadataStoreForTests();
});

describe('resume: validators first, then the restore action', () => {
  test('a saved draft comes back as the active session, with its photos, details and metadata', async () => {
    const w = await world();
    const before = await saveAThreePhotoDraft(w);
    expect(w.capture.getState().kind).toBe('idle');

    const result = await w.resume(SESSION_ID);
    expect(result).toEqual({ status: 'resumed', sessionId: SESSION_ID, missingPhotoIds: [] });
    const restored = w.capture.session();
    expect(restored.id).toBe(before.id);
    expect(restored.assignmentId).toBe('ASG-SYN-1');
    expect(restored.step).toBe('location');
    expect(restored.photos.items).toEqual(before.photos.items);
    expect(restored.details.notes).toBe('synthetic notes');
    // The photo facts are back in the metadata store, so a later submit can use them.
    expect(hasPhotoMetadata(photoIdOf(2))).toBe(true);
    expect(getPhotoMetadata(photoIdOf(2))).toEqual(metaFor(w.fs, 2));
  });

  test('resume is OFFERED, never automatic: saving, resetting and starting the autosave restore nothing', async () => {
    const w = await world();
    await saveAThreePhotoDraft(w);
    await w.autosave.flush();
    expect(w.capture.getState().kind).toBe('idle');
    expect((await w.drafts.list()).status).toBe('loaded'); // listing is not resuming
    expect(w.capture.getState().kind).toBe('idle');
  });

  test('the restore itself writes nothing (the autosave was told what is already saved)', async () => {
    const w = await world();
    await saveAThreePhotoDraft(w);
    w.spy.saves = 0;
    await w.resume(SESSION_ID);
    await w.autosave.flush();
    expect(w.spy.saves).toBe(0);
    // ...and the next real change is saved.
    w.capture.dispatch({ type: 'goToStep', step: 'photos', now: tick() });
    await w.autosave.flush();
    expect(w.spy.saves).toBe(1);
  });

  test('a transient state saved with the draft is reset: location not attempted, camera not initialized, no running check', async () => {
    const w = await world();
    startSession(w.capture);
    w.metadata.set(photoIdOf(1), metaFor(w.fs, 1));
    addPhoto(w.capture, w.fs, 1);
    w.capture.dispatch({ type: 'locationAttemptStarted', attemptId: 'location-attempt-1', now: tick() });
    w.capture.dispatch({ type: 'cameraChanged', camera: { kind: 'checking' }, now: tick() });
    w.capture.dispatch({ type: 'photoCheckChanged', photoId: photoIdOf(1), check: { kind: 'running' }, now: tick() });
    await w.autosave.flush();
    w.capture.dispatch({ type: 'reset' });
    await w.autosave.flush();
    expect(await w.resume(SESSION_ID)).toMatchObject({ status: 'resumed' });
    const session = w.capture.session();
    expect(session.location).toEqual({ kind: 'notInitialized' });
    expect(session.photos.camera).toEqual({ kind: 'notInitialized' });
    expect(session.checks).toEqual({});
  });
});

describe('a photo file that is gone', () => {
  test('is marked missing in its row and listed in the result; the draft and its photo count are not changed; the state survives later saves', async () => {
    const w = await world();
    await saveAThreePhotoDraft(w);
    w.fs.files.delete(w.fs.pathOf(photoFileOf(2))); // gone while the app was closed
    const result = await w.resume(SESSION_ID);
    expect(result).toEqual({ status: 'resumed', sessionId: SESSION_ID, missingPhotoIds: [photoIdOf(2)] });
    expect(w.capture.session().photos.items).toHaveLength(3); // nothing was dropped silently
    const rows = await w.stores.photoStore.listForDraft(SESSION_ID);
    expect(rows.status === 'ok' && rows.value.map(p => p.fileState)).toEqual(['present', 'missing', 'present']);
    w.capture.dispatch({ type: 'goToStep', step: 'photos', now: tick() });
    await w.autosave.flush();
    const after = await w.stores.photoStore.listForDraft(SESSION_ID);
    expect(after.status === 'ok' && after.value.map(p => p.fileState)).toEqual(['present', 'missing', 'present']);
  });
});

describe('what cannot be resumed is reported and left exactly as it is', () => {
  const rawRow = (w: World, id: string, json: string, version: number) =>
    w.db.execute("INSERT INTO capture_draft(id, step, capture_mode, assignment_id, session_json, session_version, created_at, updated_at) VALUES (?, 'location', 'specialized', NULL, ?, ?, 1, 1)", [id, json, version]);
  const rowCount = async (w: World, id: string) => Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft WHERE id = ?', [id])).rows[0].n);

  test.each([
    ['a newer session version', '{"v":99}', 99],
    ['JSON that does not parse', '{not json', 1],
    ['valid JSON that is not a session', '{"v":1,"step":"finish"}', 1],
  ])('%s is "unreadable": nothing is restored, the row is kept', async (_name, json, version) => {
    const w = await world();
    await rawRow(w, 'draft-unreadable-1', json, version);
    expect(await w.resume('draft-unreadable-1')).toEqual({ status: 'unreadable' });
    expect(w.capture.getState().kind).toBe('idle');
    expect(await rowCount(w, 'draft-unreadable-1')).toBe(1);
    expect(hasPhotoMetadata('anything')).toBe(false);
  });

  test('a draft whose rows were damaged after saving is unreadable and kept, and nothing was added to the metadata store', async () => {
    const w = await world();
    await saveAThreePhotoDraft(w);
    await w.db.execute("UPDATE observation_photo SET quality_json = '{broken' WHERE id = ?", [photoIdOf(2)]);
    expect(await w.resume(SESSION_ID)).toEqual({ status: 'unreadable' });
    expect(w.capture.getState().kind).toBe('idle');
    expect(await rowCount(w, SESSION_ID)).toBe(1);
    expect(hasPhotoMetadata(photoIdOf(1))).toBe(false);
  });

  test('not found, no database, no file system, and a session already running are each their own answer, and change nothing', async () => {
    const w = await world();
    expect(await w.resume('draft-does-not-exist')).toEqual({ status: 'notFound' });
    expect(await w.resume(SESSION_ID, { draftStore: () => unavailableDraftStore })).toEqual({ status: 'unavailable' });
    await saveAThreePhotoDraft(w);
    expect(await w.resume(SESSION_ID, { loadFs: () => ({ ok: false, error: 'no fs' }) })).toEqual({ status: 'noFileSystem' });
    startSession(w.capture);
    const active = w.capture.getState();
    expect(await w.resume(SESSION_ID)).toEqual({ status: 'sessionActive' });
    expect(w.capture.getState()).toBe(active);
  });

  test('a session that starts while the draft is being checked is never replaced', async () => {
    const w = await world();
    await saveAThreePhotoDraft(w);
    let first = true;
    const slowFs = { ...w.fs, privateRoot: w.fs.privateRoot, exists: async (path: string) => {
      if (first) {
        first = false;
        startSession(w.capture); // the worker starts a new observation meanwhile
      }
      return w.fs.exists(path);
    } };
    const result = await w.resume(SESSION_ID, { loadFs: () => ({ ok: true, value: slowFs as unknown as FakeCameraFs }) });
    expect(result).toEqual({ status: 'sessionActive' });
    expect(w.capture.session().photos.items).toHaveLength(0);
    expect(setPhotoMetadata).toBeDefined();
  });
});

describe('resume with the workspace photo folder (DB-2 step 7)', () => {
  afterEach(() => setPhotoWorkspace(null));

  test('files are looked up in photos/<workspace_id>; the same draft read against the legacy folder comes back with its files missing, and is kept', async () => {
    setPhotoWorkspace('a1b2c3d4e5f60718293a4b5c6d7e8f90');
    const w = await world();
    await saveAThreePhotoDraft(w);
    expect(w.fs.stagingDir).toContain('/photos/a1b2c3d4e5f60718293a4b5c6d7e8f90');
    const inWorkspace = await w.resume(SESSION_ID);
    expect(inWorkspace).toEqual({ status: 'resumed', sessionId: SESSION_ID, missingPhotoIds: [] });

    w.capture.dispatch({ type: 'reset' });
    await w.autosave.flush();
    setPhotoWorkspace(null); // the files are not in photos/staging: rows must not pretend they are
    const legacy = await w.resume(SESSION_ID);
    expect(legacy.status === 'resumed' && legacy.missingPhotoIds).toHaveLength(3);
    expect(w.fs.unlinked).toEqual([]);
  });
});
