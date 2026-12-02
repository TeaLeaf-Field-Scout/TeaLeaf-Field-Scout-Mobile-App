// Native Keychain replaced by a recording fake (the workspace needs it).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { createDraftAutosave } from '../src/features/observations/capture/draftAutosave';
import { resumeDraft } from '../src/features/observations/capture/resumeDraft';
import { resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { setDraftStores } from '../src/services/drafts/draftStoreHolder';
import type { LocalDatabase, DatabaseTransaction } from '../src/services/storage/LocalDatabase';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { realDatabase } from '../test-utils/draftDbKit';
import { addPhoto, createCaptureStore, metaFor, photoFileOf, photoIdOf, SESSION_ID, startSession, tick } from '../test-utils/sessionFixtures';

/**
 * DB-2 step 6: crash at EVERY statement and EVERY file step.
 *
 * A crash inside a database transaction means the process died before COMMIT: SQLite rolls the whole transaction back. The
 * wrapper below throws at statement k of the k-th statement run inside any transaction, the adapter rolls back, and the test
 * then looks at what a restarted app would find. After each crash point the result must be
 *   - exactly the OLD saved state (the crash was inside the write), or exactly the NEW one (it was after the commit), never partial;
 *   - no photo row pointing at a missing file;
 *   - the photo numbering still 1..n, with nothing parked;
 * and a restarted app must be able to resume the draft and finish the operation.
 */
class CrashingDb implements LocalDatabase {
  readonly isConfigured = true;
  crashAt: number | null = null;
  statements = 0;
  perTransaction: number[] = [];
  constructor(readonly inner: LocalDatabase) {}
  open = () => this.inner.open();
  close = () => this.inner.close();
  execute: LocalDatabase['execute'] = (statement, params) => this.inner.execute(statement, params);
  transaction<T>(work: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    const index = this.perTransaction.push(0) - 1;
    return this.inner.transaction(work ? async tx => work({
      execute: async (statement, params) => {
        this.statements += 1;
        this.perTransaction[index] += 1;
        if (this.crashAt !== null && this.statements === this.crashAt) {
          throw new Error('SIMULATED CRASH');
        }
        return tx.execute(statement, params);
      },
    }) : work);
  }
  resetCounters() {
    this.statements = 0;
    this.perTransaction = [];
  }
}

async function makeWorld(options: { release?: boolean } = {}) {
  fakeKeychain.reset();
  resetPhotoMetadataStoreForTests();
  const real = await realDatabase();
  const db = new CrashingDb(real.db);
  const stores = new SqlDraftStores(() => db);
  setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
  const fs = new FakeCameraFs();
  const metadata = new Map<string, ReturnType<typeof metaFor>>();
  const attach = () => {
    const capture = createCaptureStore();
    const autosave = createDraftAutosave({
      getState: capture.getState,
      subscribe: capture.subscribe,
      getDraftStore: () => stores.draftStore,
      loadFs: () => (options.release === false ? { ok: false, error: 'files not reachable' } : { ok: true, value: fs }),
      persistenceEnabled: () => true,
      metadataOf: id => metadata.get(id),
      now: () => 1_900_000_000_000,
      setTimer: () => 0,
      clearTimer: () => undefined,
      subscribeBackground: () => () => undefined,
    });
    autosave.start();
    return { capture, autosave };
  };
  return { db, stores, fs, metadata, attach, ...attach() };
}
type World = Awaited<ReturnType<typeof makeWorld>>;

const stagePhoto = (w: World, n: number) => {
  w.metadata.set(photoIdOf(n), metaFor(w.fs, n));
  if (!w.fs.has(photoFileOf(n))) w.fs.stage(photoFileOf(n));
};

async function prepare(w: World): Promise<void> {
  startSession(w.capture, 'ASG-SYN-1');
  for (const n of [1, 2, 3]) {
    stagePhoto(w, n);
    addPhoto(w.capture, w.fs, n);
  }
  w.capture.dispatch({ type: 'goToStep', step: 'location', now: tick() });
  await w.autosave.flush();
}

const settle = async () => {
  for (let i = 0; i < 25; i++) await new Promise<void>(resolve => setTimeout(resolve, 0));
};

const loadDraft = async (w: World) => JSON.parse(JSON.stringify(await w.stores.draftStore.load(SESSION_ID)));
/** The same draft with its clock values blanked: worlds run at different times, the SAVED CONTENT must still be identical. */
const content = (value: unknown) => JSON.stringify(value).replace(/(created|updated)At(\\*)":\d+/g, '$1At$2":0');
const rowFiles = async (w: World) => (await w.db.execute('SELECT file_name FROM observation_photo ORDER BY file_name')).rows.map(r => String(r.file_name));

/** The invariants that hold at EVERY crash point. */
async function checkInvariants(w: World) {
  const files = new Set(w.fs.names());
  const dangling = (await rowFiles(w)).filter(name => !files.has(name));
  expect(dangling).toEqual([]);
  const positions = (await w.db.execute('SELECT draft_id, position FROM observation_photo ORDER BY draft_id, position')).rows;
  const byDraft = new Map<string, number[]>();
  for (const row of positions) byDraft.set(String(row.draft_id), [...(byDraft.get(String(row.draft_id)) ?? []), Number(row.position)]);
  for (const list of byDraft.values()) expect(list).toEqual(list.map((_, i) => i + 1));
  expect((await w.db.execute('SELECT count(*) AS n FROM observation_photo WHERE draft_id IS NOT NULL AND draft_id NOT IN (SELECT id FROM capture_draft)')).rows).toEqual([{ n: 0 }]);
}

type Operation = { name: string; run: (w: World) => Promise<void> };
const operations: Operation[] = [
  {
    name: 'remove a photo (row first, file second)',
    run: async w => {
      w.capture.dispatch({ type: 'photoRemoved', photoId: photoIdOf(2), now: tick() });
    },
  },
  {
    name: 'add a photo (file first, row second)',
    run: async w => {
      stagePhoto(w, 4);
      addPhoto(w.capture, w.fs, 4);
    },
  },
  {
    name: 'retake a photo (new file, one save swaps the rows, old file last)',
    run: async w => {
      stagePhoto(w, 5);
      w.capture.dispatch({ type: 'photoReplaced', photoId: photoIdOf(2), photo: { id: photoIdOf(5), uri: w.fs.uriOf(photoFileOf(5)) }, now: tick() });
    },
  },
  {
    name: 'change the step',
    run: async w => {
      w.capture.dispatch({ type: 'goToStep', step: 'photos', now: tick() });
    },
  },
  {
    name: 'end the session with a pending change (reset saves and keeps)',
    run: async w => {
      w.capture.dispatch({ type: 'detailsChanged', patch: { notes: 'typed before the reset' }, now: tick() });
      w.capture.dispatch({ type: 'reset' });
    },
  },
  {
    name: 'discard the draft (rows first, files second)',
    run: async w => {
      w.capture.dispatch({ type: 'discard', now: tick() });
    },
  },
];

describe.each(operations.map(op => [op.name, op] as const))('crash at every statement: %s', (_name, op) => {
  test('the result is the old or the new state, never partial; nothing dangles; a restart can finish the operation', async () => {
    // Dry run: how many statements the operation runs, which transaction each belongs to, and what the NEW state is.
    const dry = await makeWorld();
    await prepare(dry);
    const before = await loadDraft(dry);
    dry.db.resetCounters();
    await op.run(dry);
    await dry.autosave.flush();
    await settle();
    const after = await loadDraft(dry);
    const total = dry.db.statements;
    const firstTransaction = dry.db.perTransaction[0];
    expect(total).toBeGreaterThanOrEqual(firstTransaction);
    expect(content(after)).not.toBe(content(before)); // the operation really changes something

    for (let k = 1; k <= total; k++) {
      const w = await makeWorld();
      await prepare(w);
      const old = await loadDraft(w);
      const oldFiles = w.fs.names();
      w.db.resetCounters();
      w.db.crashAt = k;
      await op.run(w);
      await w.autosave.flush().catch(() => undefined);
      await settle();
      w.db.crashAt = null;

      const found = await loadDraft(w);
      const state = JSON.stringify(found);
      if (k <= firstTransaction) {
        expect({ crashAt: k, state }).toEqual({ crashAt: k, state: JSON.stringify(old) }); // crashed inside the write: exactly the old state
        // ...and nothing was deleted before the commit that never happened.
        expect(oldFiles.every(name => w.fs.has(name))).toBe(true);
      } else {
        expect({ crashAt: k, state: content(found) }).toEqual({ crashAt: k, state: content(after) }); // after the commit: exactly the new state
      }
      await checkInvariants(w);

      // RESTART: a fresh capture store and autosave over the same database and files. Resume what is saved...
      const restarted = w.attach();
      if (found.status === 'found') {
        const resumed = await resumeDraft(SESSION_ID, { draftStore: () => w.stores.draftStore, photoStore: () => w.stores.photoStore, loadFs: () => ({ ok: true, value: w.fs }), getState: restarted.capture.getState, dispatch: restarted.capture.dispatch, autosave: () => restarted.autosave });
        expect(resumed.status).toBe('resumed');
        // ...and finish the same operation on it.
        const replay = { ...w, capture: restarted.capture, autosave: restarted.autosave } as World;
        await op.run(replay);
        await replay.autosave.flush();
        await settle();
        expect(content(await loadDraft(w))).toBe(content(after));
        await checkInvariants(w);
      }
    }
  });
});

describe('a crash between the two writes of a flow leaves an orphan FILE, never a dangling row', () => {
  test('the row change committed but the file was never released (the app died): the old file is an unreferenced orphan, nothing dangles', async () => {
    const w = await makeWorld({ release: false }); // files are never reached: stands for "crash right after the commit"
    await prepare(w);
    w.capture.dispatch({ type: 'photoRemoved', photoId: photoIdOf(2), now: tick() });
    await w.autosave.flush();
    await settle();
    expect(await rowFiles(w)).toEqual([photoFileOf(1), photoFileOf(3)]);
    expect(w.fs.names()).toEqual([photoFileOf(1), photoFileOf(2), photoFileOf(3)]);
    const referenced = new Set(await rowFiles(w));
    expect(w.fs.names().filter(name => !referenced.has(name))).toEqual([photoFileOf(2)]); // the orphan the dry run will report
    await checkInvariants(w);
  });

  test('the new file arrived but the row insert never ran (the app died): the new file is an orphan, the draft is unchanged', async () => {
    const w = await makeWorld();
    await prepare(w);
    const old = await loadDraft(w);
    stagePhoto(w, 4); // the pipeline moved the file in; the app died before the session or the row knew
    expect(await loadDraft(w)).toEqual(old);
    const referenced = new Set(await rowFiles(w));
    expect(w.fs.names().filter(name => !referenced.has(name))).toEqual([photoFileOf(4)]);
    await checkInvariants(w);
  });

  test('a file that cannot be deleted after the commit stays as an orphan and nothing is lost or dangling', async () => {
    const w = await makeWorld();
    await prepare(w);
    w.fs.failUnlink = 'throw';
    w.capture.dispatch({ type: 'photoRemoved', photoId: photoIdOf(1), now: tick() });
    await w.autosave.flush();
    await settle();
    expect(await rowFiles(w)).toEqual([photoFileOf(2), photoFileOf(3)]);
    expect(w.fs.has(photoFileOf(1))).toBe(true);
    await checkInvariants(w);
  });
});
