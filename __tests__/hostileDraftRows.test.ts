// Native Keychain replaced by a recording fake (the workspace needs it).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { buildPersistedDraft, restoreDraft, stagedFileNameOf } from '../src/features/observations/capture/draftSessionCodec';
import { resumeDraft } from '../src/features/observations/capture/resumeDraft';
import { emptyDetails } from '../src/features/observations/capture/stepDetails';
import type { CaptureSession } from '../src/features/observations/capture/session';
import { discardSavedDraft } from '../src/features/observations/capture/discardSavedDraft';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { isSafePhotoFileName, isSafePhotoId, isValidCapturedAt, MAX_PHOTO_ID_LENGTH, photoPathIn } from '../src/services/camera/photoNames';
import { isWorkspaceFolderId, setPhotoWorkspace } from '../src/services/camera/photoFolder';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { setDraftStores } from '../src/services/drafts/draftStoreHolder';
import type { PersistedDraft } from '../src/services/drafts/draftTypes';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { realDatabase } from '../test-utils/draftDbKit';
import { metaFor, photoFileOf, photoIdOf, SEA_EVIDENCE, SESSION_ID } from '../test-utils/sessionFixtures';

/**
 * Follow-up to DB-2 step 9 (security review): a stored file name and capture time are DATA FROM STORAGE. They are re-validated on
 * restore, with one shared name check and one length limit; a bad row makes the draft unreadable (kept, reported) and is never
 * used as a path and never crashes the restore.
 */
const fs = new FakeCameraFs();
const uriFor = (name: string) => fs.uriOf(name);
const metaStore = new Map([1, 2].map(n => [photoIdOf(n), metaFor(fs, n)]));

const session = (): CaptureSession => ({
  id: SESSION_ID,
  assignmentId: 'ASG-SYN-1',
  step: 'details',
  createdAt: 1_800_000_000_000,
  updatedAt: 1_800_000_000_500,
  location: { kind: 'located' },
  locationEvidence: SEA_EVIDENCE,
  photos: { camera: { kind: 'notInitialized' }, items: [1, 2].map(n => ({ id: photoIdOf(n), uri: fs.uriOf(photoFileOf(n)) })) },
  checks: { [photoIdOf(1)]: { kind: 'unavailable' }, [photoIdOf(2)]: { kind: 'unavailable' } },
  reviews: {},
  details: { ...emptyDetails(), notes: 'synthetic note' },
});
const good = (): PersistedDraft => {
  const draft = buildPersistedDraft(session(), { metadataOf: id => metaStore.get(id) });
  if (!draft) throw new Error('not built');
  return draft;
};
const withRow = (change: Partial<PersistedDraft['photos'][number]>): PersistedDraft => {
  const draft = good();
  return { ...draft, photos: draft.photos.map((photo, i) => (i === 0 ? { ...photo, ...change } : photo)) };
};

const LONG = 'a'.repeat(MAX_PHOTO_ID_LENGTH + 1);
const HOSTILE_NAMES: [string, string][] = [
  ['a path separator', 'x/y.jpg'],
  ['a backslash', 'x\\y.jpg'],
  ['dot dot', '../evil.jpg'],
  ['dot dot alone', '...jpg'],
  ['an absolute path', '/etc/passwd.jpg'],
  ['a drive path', 'C:\\x.jpg'],
  ['empty', ''],
  ['only the extension', '.jpg'],
  ['a name longer than the limit', `${LONG}.jpg`],
  ['a very long name', `${'a'.repeat(5000)}.jpg`],
  ['a space', 'a b.jpg'],
  ['a null character', 'a\u0000b.jpg'],
  ['a newline', 'a\nb.jpg'],
  ['unicode', 'ph_ñ.jpg'],
  ['another extension', 'ph_1.png'],
  ['no extension', 'ph_1'],
  ['upper case extension', 'ph_1.JPG'],
  ['a percent escape', '%2e%2e.jpg'],
  ['a colon', 'a:b.jpg'],
  ['a dot inside', 'a.b.jpg'],
];

describe('the one shared name check', () => {
  test.each(HOSTILE_NAMES)('refuses a photo file name with %s', (_why, name) => {
    expect(isSafePhotoFileName(name)).toBe(false);
    expect(photoPathIn('/data/files/photos/x', name)).toBeNull();
  });

  test('accepts a plain id at exactly the limit, and joins it to the folder', () => {
    const name = `${'a'.repeat(MAX_PHOTO_ID_LENGTH)}.jpg`;
    expect(isSafePhotoFileName(name)).toBe(true);
    expect(photoPathIn('/data/files/photos/x/', name)).toBe(`/data/files/photos/x/${name}`);
    expect(isSafePhotoId('ph_mwrhfk2d_oivh5stq')).toBe(true);
    expect(isSafePhotoId('a'.repeat(MAX_PHOTO_ID_LENGTH + 1))).toBe(false);
  });

  test.each([NaN, Infinity, -1, 0, 1.5, 8.64e15 + 1, '1800000000000', null, undefined])('refuses the stored time %p', time => {
    expect(isValidCapturedAt(time)).toBe(false);
  });
  test('accepts a real time, and one that can be turned into a date', () => {
    expect(isValidCapturedAt(1_800_000_000_000)).toBe(true);
    expect(() => new Date(8.64e15).toISOString()).not.toThrow();
    expect(isValidCapturedAt(8.64e15)).toBe(true);
  });

  test.each(['', 'staging', '../x', 'A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33), `${'a'.repeat(31)}/`, 'g'.repeat(32), null, 7])('a workspace folder id must pass WORKSPACE_ID_PATTERN: refuses %p', id => {
    expect(isWorkspaceFolderId(id)).toBe(false);
    setPhotoWorkspace(id as string | null);
    expect(require('../src/services/camera/photoFolder').photoDirectoryName()).toBe('photos/staging');
  });
  afterEach(() => setPhotoWorkspace(null));

  test('a name inside a folder is read only from the legacy folder or a valid workspace folder', () => {
    const ws = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    expect(stagedFileNameOf(`file:///x/photos/${ws}/ph_1.jpg`)).toBe('ph_1.jpg');
    expect(stagedFileNameOf('file:///x/photos/staging/ph_1.jpg')).toBe('ph_1.jpg');
    for (const uri of [`file:///x/photos/${ws}/../ph_1.jpg`, `file:///x/photos/${ws.toUpperCase()}/ph_1.jpg`, 'file:///x/photos/other/ph_1.jpg', `file:///x/photos/${ws}/${LONG}.jpg`, `file:///x/photos/${ws}/a%2Fb.jpg`]) {
      expect(stagedFileNameOf(uri)).toBeNull();
    }
  });
});

describe('restore re-validates every stored row (hostile rows)', () => {
  test('a good draft restores', () => {
    expect(restoreDraft(good(), uriFor).ok).toBe(true);
  });

  test.each(HOSTILE_NAMES)('a row whose file name has %s: the draft is damaged (kept, reported); no uri is ever built from it', (_why, name) => {
    const uriSpy = jest.fn(uriFor);
    expect(restoreDraft(withRow({ fileName: name }), uriSpy)).toEqual({ ok: false, reason: 'DAMAGED' });
    expect(uriSpy).not.toHaveBeenCalledWith(name);
  });

  test.each([NaN, Infinity, -5, 0, 1.5, 8.64e15 + 1, 4e30])('a row whose capture time is %p: damaged, and the restore does not throw', time => {
    expect(restoreDraft(withRow({ capturedAt: time }), uriFor)).toEqual({ ok: false, reason: 'DAMAGED' });
  });

  test.each([['id with a path', { id: '../x' }], ['empty id', { id: '' }], ['negative size', { sizeBytes: -1 }], ['fractional width', { width: 1.5 }], ['NaN height', { height: NaN }]] as const)('a row with %s: damaged', (_why, change) => {
    expect(restoreDraft(withRow(change as never), uriFor)).toEqual({ ok: false, reason: 'DAMAGED' });
  });

  test('a uriFor that throws never crashes the restore', () => {
    expect(restoreDraft(good(), () => {
      throw new Error('boom');
    })).toEqual({ ok: false, reason: 'DAMAGED' });
  });
});

describe('end to end: a hostile row on disk', () => {
  async function world() {
    fakeKeychain.reset();
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    const files = new FakeCameraFs();
    const uri = jest.spyOn(files, 'exists');
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    return { db, stores, files, exists: uri };
  }
  afterEach(() => {
    setDraftStores(null);
    resetCaptureSession();
  });

  const saveGood = async (stores: SqlDraftStores) => {
    expect((await stores.draftStore.save(good())).status).toBe('saved');
  };

  test('the store reports the draft as unreadable (kept) when a row has a path in its name', async () => {
    const w = await world();
    await saveGood(w.stores);
    await w.db.execute("UPDATE observation_photo SET file_name = '../evil.jpg' WHERE position = 1");
    expect(await w.stores.draftStore.load(SESSION_ID)).toEqual({ status: 'unreadable', reason: 'DAMAGED' });
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(1); // kept
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM observation_photo')).rows[0].n)).toBe(2);
  });

  test('a bad stored time is reported the same way', async () => {
    const w = await world();
    await saveGood(w.stores);
    await w.db.execute('UPDATE observation_photo SET captured_at = -7 WHERE position = 2');
    expect(await w.stores.draftStore.load(SESSION_ID)).toEqual({ status: 'unreadable', reason: 'DAMAGED' });
  });

  test('Resume answers unreadable, never looks for the file, changes nothing and does not throw', async () => {
    const w = await world();
    await saveGood(w.stores);
    await w.db.execute("UPDATE observation_photo SET file_name = '/etc/passwd.jpg' WHERE position = 1");
    const result = await resumeDraft(SESSION_ID, { loadFs: () => ({ ok: true, value: w.files }) });
    expect(result).toEqual({ status: 'unreadable' });
    expect(w.exists).not.toHaveBeenCalled();
    expect(getCaptureState().kind).toBe('idle');
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(1);
  });

  test('the draft with a hostile row can still be discarded by the worker (explicit action): the row goes, and no file outside the photo folder is touched', async () => {
    const w = await world();
    await saveGood(w.stores);
    await w.db.execute("UPDATE observation_photo SET file_name = '../evil.jpg' WHERE position = 1");
    w.files.stage(photoFileOf(2));
    expect(await discardSavedDraft(SESSION_ID, { loadFs: () => ({ ok: true, value: w.files }) })).toBe('discarded');
    expect(w.files.unlinked.every(path => path === w.files.pathOf(photoFileOf(2)))).toBe(true); // the hostile name is never unlinked
  });
});

describe('Resume and Discard check the database at the tap', () => {
  test('no database: Resume says unavailable and touches nothing', async () => {
    setDraftStores(null);
    expect(await resumeDraft(SESSION_ID)).toEqual({ status: 'unavailable' });
  });

  test('no database: Discard says unavailable and the observation in progress is NOT discarded', async () => {
    setDraftStores(null);
    startCaptureSession();
    dispatchCapture({ type: 'detailsChanged', patch: { notes: 'synthetic' }, now: 1 });
    const id = (getCaptureState() as { session: { id: string } }).session.id;
    expect(await discardSavedDraft(id)).toBe('unavailable');
    expect(getCaptureState().kind).toBe('active');
    resetCaptureSession();
  });

  test.each(['storageFull', 'failed'] as const)('a refused discard (%s) is reported as such: the draft and the session stay, nothing looks like success', async status => {
    startCaptureSession();
    const id = (getCaptureState() as { session: { id: string } }).session.id;
    const discardSession = jest.fn();
    const answer = await discardSavedDraft(id, {
      draftStore: () => ({ save: async () => ({ status: 'saved', removedFiles: [] }), load: async () => ({ status: 'notFound' }), list: async () => ({ status: 'failed' }), discard: async () => ({ status }) }),
      discardSession,
    });
    expect(answer).toBe(status);
    expect(discardSession).not.toHaveBeenCalled();
    expect(getCaptureState().kind).toBe('active');
    resetCaptureSession();
  });
});
