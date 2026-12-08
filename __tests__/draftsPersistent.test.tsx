/**
 * @format
 *
 * DB-2 step 9: the Drafts screens with REAL saved drafts (the persistent read model), Resume and Discard with a confirmation,
 * the save-status notice ("saved" only after a commit) and the status hook that follows a late autosave.
 */
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn(), isSQLCipher: () => true }));
const mockFs: { current: unknown } = { current: null };
jest.mock('../src/services/camera/loadCameraFs', () => ({
  loadCameraFs: () => (mockFs.current ? { ok: true, value: mockFs.current } : { ok: false, error: 'unavailable' }),
}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), popTo: jest.fn(), addListener: () => () => {} }),
  useRoute: () => ({ params: { draftId: 'draft-0001-aaaa' } }),
}));
const mockResume = jest.fn();
jest.mock('../src/features/observations/capture/resumeDraft', () => ({
  ...jest.requireActual('../src/features/observations/capture/resumeDraft'),
  resumeDraft: (...args: unknown[]) => mockResume(...args),
}));

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { buildPersistedDraft } from '../src/features/observations/capture/draftSessionCodec';
import { emptyDetails } from '../src/features/observations/capture/stepDetails';
import type { CaptureSession } from '../src/features/observations/capture/session';
import { metaFor, photoFileOf, photoIdOf, SEA_EVIDENCE } from '../test-utils/sessionFixtures';
import { DraftDetailsScreen } from '../src/features/drafts/screens/DraftDetailsScreen';
import { DraftsScreen } from '../src/features/drafts/screens/DraftsScreen';
import { createPersistentDraftRepository } from '../src/features/drafts/persistentDraftRepository';
import { startDraftAutosave, stopDraftAutosaveForTests, useDraftSaveStatus } from '../src/features/observations/capture/draftPersistence';
import { discardSavedDraft } from '../src/features/observations/capture/discardSavedDraft';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { setObservationRepositories } from '../src/features/observations/repositories';
import { NotSavedNotice, openResumedObservation } from '../src/features/observations/screens/captureWizard';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { setDraftStores, unavailableDraftStore } from '../src/services/drafts/draftStoreHolder';
import type { DraftStore } from '../src/services/drafts/draftTypes';
import { setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { realDatabase } from '../test-utils/draftDbKit';
import { draftId, makeDraft, photoFile } from '../test-utils/draftStoreContract';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const t = createDisclosedRenderer('draft-technical');
type Renderer = ReactTestRenderer.ReactTestRenderer;
const flush = async () => {
  for (let i = 0; i < 8; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};

const format = () => '2026-12-03 09:15';
const tr = (key: string, options?: Record<string, unknown>) => (options ? i18n.t(key, options) : i18n.t(key)) as string;

async function world() {
  fakeKeychain.reset();
  const { db } = await realDatabase();
  const stores = new SqlDraftStores(() => db);
  const fs = new FakeCameraFs();
  mockFs.current = fs;
  setPersistenceEnabled(true);
  setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
  setObservationRepositories({ drafts: createPersistentDraftRepository({ t: tr, format }) });
  return { db, stores, fs };
}

beforeEach(async () => {
  mockNavigate.mockClear();
  mockResume.mockReset();
  resetCaptureSession();
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setObservationRepositories(null);
  setDraftStores(null);
  setPersistenceEnabled(false);
  stopDraftAutosaveForTests();
  resetCaptureSession();
  mockFs.current = null;
});

describe('the persistent read model', () => {
  test('lists the saved drafts newest first, with the step, the saved time and the photo count; an unreadable one is listed and kept', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 2, { step: 'photos', updatedAt: 1_900_000_100_000, createdAt: 1_900_000_000_000 }));
    await w.stores.draftStore.save(makeDraft(2, 0, { step: 'details', updatedAt: 1_900_000_900_000, createdAt: 1_900_000_000_000 }));
    await w.db.execute("UPDATE capture_draft SET session_version = 99 WHERE id = ?", [draftId(1)]);
    const list = await createPersistentDraftRepository({ t: tr, format }).listDrafts();
    expect(list.kind).toBe('loaded');
    if (list.kind !== 'loaded') return;
    expect(list.items).toHaveLength(2);
    expect(list.items[0].id).toBe(draftId(2)); // readable first (newest first), the unreadable one after
    expect(list.items[0]).toMatchObject({ title: en.drafts.rowTitle, meta: en.capture.steps.details, photoCount: 0, saved: { readable: true } });
    expect(list.items[0].updatedLabel).toBe('Saved 2026-12-03 09:15');
    const unreadable = list.items.find(item => item.saved && !item.saved.readable);
    expect(unreadable).toMatchObject({ id: draftId(1), title: en.drafts.unreadableTitle });
    // it is KEPT: the row is still there
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(2);
  });

  test('no database: unavailable (never "no drafts"); a failing store: error; nothing saved: a real empty list', async () => {
    await world();
    setDraftStores(null);
    expect(await createPersistentDraftRepository({ t: tr }).listDrafts()).toEqual({ kind: 'unavailable' });
    expect(await createPersistentDraftRepository({ t: tr }).getDraft('x')).toEqual({ kind: 'unavailable' });
    const failing: DraftStore = { ...unavailableDraftStore, list: async () => ({ status: 'failed' }), load: async () => ({ status: 'failed' }) };
    expect(await createPersistentDraftRepository({ t: tr, drafts: () => failing }).listDrafts()).toEqual({ kind: 'error' });
    expect(await createPersistentDraftRepository({ t: tr, drafts: () => failing }).getDraft('x')).toEqual({ kind: 'error' });
    await world();
    expect(await createPersistentDraftRepository({ t: tr }).listDrafts()).toEqual({ kind: 'loaded', items: [] });
  });

  test('details: found with the missing photo count; unreadable and notFound are told apart', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 3, { photos: [0, 1, 2].map(i => ({ ...makeDraft(1, 3).photos[i], fileState: i === 1 ? ('missing' as const) : ('present' as const) })) }));
    const repo = createPersistentDraftRepository({ t: tr, format });
    const found = await repo.getDraft(draftId(1));
    expect(found.kind === 'found' && found.item.saved).toEqual({ readable: true, missingPhotos: 1, step: 'photos' });
    expect(await repo.getDraft(draftId(9))).toEqual({ kind: 'notFound' });
    await w.db.execute('UPDATE capture_draft SET session_version = 99 WHERE id = ?', [draftId(1)]);
    const unreadable = await repo.getDraft(draftId(1));
    expect(unreadable.kind === 'found' && unreadable.item.saved).toEqual({ readable: false, missingPhotos: 0 });
  });

  test('the words follow the language on the next load (si and ta have real strings)', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 1));
    for (const [lang, words] of [['si', si], ['ta', ta]] as const) {
      await i18n.changeLanguage(lang);
      const list = await createPersistentDraftRepository({ t: tr, format }).listDrafts();
      expect(list.kind === 'loaded' && list.items[0].title).toBe(words.drafts.rowTitle);
      expect(words.drafts.rowTitle).not.toBe(en.drafts.rowTitle);
    }
  });
});

describe('the Drafts screens with saved drafts', () => {
  test('the list shows the real drafts; Resume and Discard are on the details of a saved draft only', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 2));
    const list = await render(<DraftsScreen />);
    expect(has(list, `draft-row-${draftId(1)}`)).toBe(true);
    expect(texts(list)).toContain(en.drafts.rowTitle);
    const details = await render(<DraftDetailsScreen />);
    expect(has(details, 'draft-resume')).toBe(true);
    expect(has(details, 'draft-discard')).toBe(true);
    expect(texts(details)).toContain(en.drafts.resume);
  });

  test('a sample draft (no `saved` marker) gets neither button', async () => {
    setObservationRepositories({
      drafts: { listDrafts: async () => ({ kind: 'loaded', items: [] }), getDraft: async () => ({ kind: 'found', item: { id: draftId(1), title: 'Sample draft' } }) },
    });
    const details = await render(<DraftDetailsScreen />);
    expect(has(details, 'draft-resume')).toBe(false);
    expect(has(details, 'draft-discard')).toBe(false);
  });

  test('an unreadable draft has no Resume, only Discard', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 1));
    await w.db.execute('UPDATE capture_draft SET session_version = 99 WHERE id = ?', [draftId(1)]);
    const details = await render(<DraftDetailsScreen />);
    expect(has(details, 'draft-resume')).toBe(false);
    expect(has(details, 'draft-discard')).toBe(true);
  });

  test('Resume brings the draft back and opens the Capture tab; every refusal says why and changes nothing', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 1));
    const details = await render(<DraftDetailsScreen />);
    startCaptureSession();
    dispatchCapture({ type: 'goToStep', step: 'location', now: 1 }); // what a resumed session looks like
    mockResume.mockResolvedValue({ status: 'resumed', sessionId: 's', missingPhotoIds: [] });
    await press(details, 'draft-resume');
    expect(mockResume).toHaveBeenCalledWith(draftId(1));
    expect(mockNavigate).toHaveBeenCalledWith('CaptureLocation'); // the wizard at the saved step (D2-F1), not the Capture start screen
    resetCaptureSession();

    for (const [status, key] of [
      ['sessionActive', 'resumeSessionActive'],
      ['unreadable', 'resumeUnreadable'],
      ['unavailable', 'resumeUnavailable'],
      ['failed', 'resumeFailed'],
      ['noFileSystem', 'resumeFailed'],
      ['notFound', 'resumeFailed'],
    ] as const) {
      mockNavigate.mockClear();
      mockResume.mockResolvedValue({ status });
      await press(details, 'draft-resume');
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(has(details, 'draft-action-problem')).toBe(true);
      expect(texts(details)).toContain(en.drafts[key]);
    }
  });

  test('Discard asks first: Keep changes nothing; Confirm removes the row and then the files, and returns to the list', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 2));
    w.fs.stage(photoFile(1, 1));
    w.fs.stage(photoFile(1, 2));
    const details = await render(<DraftDetailsScreen />);
    await press(details, 'draft-discard');
    expect(texts(details)).toContain(en.drafts.discardTitle);
    await press(details, 'draft-discard-dialog-cancel');
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(1);
    expect(w.fs.unlinked).toEqual([]);

    await press(details, 'draft-discard');
    await press(details, 'draft-discard-dialog-confirm');
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(0);
    expect(w.fs.unlinked.sort()).toEqual([w.fs.pathOf(photoFile(1, 1)), w.fs.pathOf(photoFile(1, 2))].sort());
    expect(mockNavigate).toHaveBeenCalledWith('Drafts');
  });

  test('a discard the database refuses keeps the draft and its files, and says so', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 1));
    w.fs.stage(photoFile(1, 1));
    const refusing: DraftStore = { ...w.stores.draftStore, discard: async () => ({ status: 'storageFull' }) };
    setDraftStores({ drafts: refusing, photos: w.stores.photoStore });
    setObservationRepositories({ drafts: createPersistentDraftRepository({ t: tr, format, drafts: () => w.stores.draftStore }) });
    const details = await render(<DraftDetailsScreen />);
    await press(details, 'draft-discard');
    await press(details, 'draft-discard-dialog-confirm');
    expect(w.fs.unlinked).toEqual([]);
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(1);
    expect(texts(details)).toContain(en.drafts.discardStorageFull);
    expect(mockNavigate).not.toHaveBeenCalledWith('Drafts');
  });
});

describe('discardSavedDraft', () => {
  test('row first, then files through the draft-aware check: a file another draft still references is kept', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 1));
    w.fs.stage(photoFile(1, 1));
    expect(await discardSavedDraft(draftId(1))).toBe('discarded');
    expect(w.fs.unlinked).toEqual([w.fs.pathOf(photoFile(1, 1))]);
    expect(await discardSavedDraft(draftId(1))).toBe('discarded'); // idempotent
  });

  test('unavailable (locked): nothing is deleted and the answer says so', async () => {
    const w = await world();
    await w.stores.draftStore.save(makeDraft(1, 1));
    w.fs.stage(photoFile(1, 1));
    setDraftStores(null);
    expect(await discardSavedDraft(draftId(1))).toBe('unavailable');
    expect(w.fs.unlinked).toEqual([]);
  });

  test('the draft that is the observation in progress: the session is discarded too, so it cannot be saved again', async () => {
    await world();
    startCaptureSession();
    const id = (getCaptureState() as { session: { id: string } }).session.id;
    dispatchCapture({ type: 'detailsChanged', patch: { notes: 'synthetic' }, now: 1 });
    const answer = await discardSavedDraft(id, { discardSession: jest.fn(() => dispatchCapture({ type: 'discard', now: 2 })) });
    expect(answer).toBe('discarded');
    expect(getCaptureState().kind).not.toBe('active');
  });
});

describe('the save-status notice: "saved" only after a commit', () => {
  const sessionWithNotes = () => {
    startCaptureSession();
    dispatchCapture({ type: 'detailsChanged', patch: { notes: 'synthetic' }, now: Date.now() });
  };

  test('persistence off: the old words, exactly', async () => {
    const r = await render(<NotSavedNotice />);
    expect(texts(r)).toContain(en.capture.notSavedShort);
    expect(texts(r)).not.toContain(en.drafts.savedShort);
  });

  test('a committed save says "Saved on this phone"; a refused one never does', async () => {
    const w = await world();
    const autosave = startDraftAutosave();
    const r = await render(<NotSavedNotice />);
    expect(texts(r)).toContain(en.capture.notSavedShort); // nothing saved yet
    sessionWithNotes();
    await ReactTestRenderer.act(async () => {
      await autosave.flush();
    });
    await flush();
    expect(has(r, 'capture-not-saved-status-saved')).toBe(true);
    expect(texts(r)).toContain(en.drafts.savedShort);
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(1); // it really is saved
  });

  test.each([['storageFull', 'storageFullShort'], ['failed', 'failedShort']] as const)('a store that answers %s shows "not saved" and never "saved"', async (status, key) => {
    const w = await world();
    setDraftStores({ drafts: { ...w.stores.draftStore, save: async () => ({ status }) }, photos: w.stores.photoStore });
    const autosave = startDraftAutosave();
    const r = await render(<NotSavedNotice />);
    sessionWithNotes();
    await ReactTestRenderer.act(async () => {
      await autosave.flush();
    });
    await flush();
    expect(texts(r)).toContain(en.drafts[key]);
    expect(texts(r)).not.toContain(en.drafts.savedShort);
  });
});

describe('useDraftSaveStatus follows an autosave that is created later', () => {
  function Probe({ onStatus }: { onStatus: (kind: string) => void }) {
    onStatus(useDraftSaveStatus().kind);
    return null;
  }

  test('mounted BEFORE the autosave exists, it re-subscribes when the autosave is created and when it changes', async () => {
    const w = await world();
    const seen: string[] = [];
    await render(<Probe onStatus={kind => seen.push(kind)} />);
    expect(seen[seen.length - 1]).toBe('off'); // no autosave yet
    const autosave = startDraftAutosave();
    await flush();
    expect(seen[seen.length - 1]).toBe('none'); // created later: the screen found it
    startCaptureSession();
    dispatchCapture({ type: 'detailsChanged', patch: { notes: 'synthetic' }, now: Date.now() });
    await ReactTestRenderer.act(async () => {
      await autosave.flush();
    });
    await flush();
    expect(seen[seen.length - 1]).toBe('saved');
    expect(Number((await w.db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(1);
  });
});

describe('the strings', () => {
  test('every new drafts string exists in en, si and ta with the same placeholders', () => {
    const keys = Object.keys(en.drafts) as (keyof typeof en.drafts)[];
    for (const lang of [si, ta]) {
      for (const key of keys) {
        const english = en.drafts[key] as string;
        const other = (lang.drafts as Record<string, string>)[key];
        expect(other).toBeTruthy();
        expect((other.match(/{{\w+}}/g) ?? []).sort()).toEqual((english.match(/{{\w+}}/g) ?? []).sort());
      }
    }
  });
});

describe('Resume opens the wizard on the SAVED step (D2-F1)', () => {
  const ROUTE: Record<string, unknown[]> = {
    start: ['MainTabs', { screen: 'Capture' }],
    location: ['CaptureLocation'],
    photos: ['CapturePhotos'],
    details: ['CaptureDetails'],
    validation: ['CaptureReview'],
    review: ['CaptureReview'],
  };
  const STEPS = ['start', 'location', 'photos', 'details', 'validation', 'review'] as const;
  const realResume = (...args: unknown[]) => (jest.requireActual('../src/features/observations/capture/resumeDraft') as { resumeDraft: (...a: unknown[]) => unknown }).resumeDraft(...args);

  async function savedAt(step: (typeof STEPS)[number], withFiles: boolean) {
    const w = await world();
    const metaStore = new Map([1, 2].map(n => [photoIdOf(n), metaFor(w.fs, n)]));
    const session: CaptureSession = {
      id: draftId(1),
      assignmentId: 'ASG-SYN-1',
      step,
      createdAt: 1_800_000_000_000,
      updatedAt: 1_800_000_000_500,
      location: { kind: 'located' },
      locationEvidence: SEA_EVIDENCE,
      photos: { camera: { kind: 'notInitialized' }, items: [1, 2].map(n => ({ id: photoIdOf(n), uri: w.fs.uriOf(photoFileOf(n)) })) },
      checks: { [photoIdOf(1)]: { kind: 'unavailable' }, [photoIdOf(2)]: { kind: 'unavailable' } },
      reviews: {},
      details: { ...emptyDetails(), notes: 'synthetic note' },
    };
    const draft = buildPersistedDraft(session, { metadataOf: id => metaStore.get(id) });
    if (!draft) throw new Error('not built');
    expect((await w.stores.draftStore.save(draft)).status).toBe('saved');
    if (withFiles) [1, 2].forEach(n => w.fs.stage(photoFileOf(n)));
    // Every save from here on is counted: a restore must write nothing.
    let saves = 0;
    setDraftStores({ drafts: { ...w.stores.draftStore, save: draftToSave => { saves += 1; return w.stores.draftStore.save(draftToSave); } }, photos: w.stores.photoStore });
    const autosave = startDraftAutosave();
    mockResume.mockImplementation(realResume);
    return { w, autosave, saves: () => saves };
  }

  test.each(STEPS)('a draft saved at %s: Resume opens that step, with the same id, location and photos, and the autosave writes nothing', async step => {
    const { w, autosave, saves } = await savedAt(step, true);
    const details = await render(<DraftDetailsScreen />);
    await press(details, 'draft-resume');
    await ReactTestRenderer.act(async () => {
      await autosave.flush();
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(...ROUTE[step]);
    const state = getCaptureState();
    expect(state.kind).toBe('active');
    if (state.kind !== 'active') return;
    expect(state.session.step).toBe(step);
    expect(state.session.id).toBe(draftId(1));
    expect(state.session.locationEvidence).not.toBeNull();
    expect(state.session.photos.items).toHaveLength(2);
    expect(saves()).toBe(0); // the restore is not a change: nothing was saved
    expect(Number((await w.db.execute("SELECT count(*) AS n FROM capture_draft WHERE step = ?", [step])).rows[0].n)).toBe(1); // the stored step is still the saved one
  });

  test.each(STEPS)('a draft saved at %s whose photo files are MISSING: Resume still opens that step (the photos are marked missing, kept)', async step => {
    const { w, autosave, saves } = await savedAt(step, false);
    const details = await render(<DraftDetailsScreen />);
    await press(details, 'draft-resume');
    await ReactTestRenderer.act(async () => {
      await autosave.flush();
    });
    expect(mockNavigate).toHaveBeenCalledWith(...ROUTE[step]);
    const state = getCaptureState();
    expect(state.kind === 'active' && state.session.step).toBe(step);
    expect(state.kind === 'active' && state.session.photos.items).toHaveLength(2); // kept, not dropped
    expect(Number((await w.db.execute("SELECT count(*) AS n FROM observation_photo WHERE file_state = 'missing'")).rows[0].n)).toBe(2);
    expect(saves()).toBe(0);
  });

  test('with no session (nothing resumed) the helper opens nothing', () => {
    resetCaptureSession();
    openResumedObservation({ navigate: mockNavigate });
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
