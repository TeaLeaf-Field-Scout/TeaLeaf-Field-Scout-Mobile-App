// Native Keychain replaced by a recording fake (the workspace needs it).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { deleteStagedPhotoFile, releaseRemovedFiles } from '../src/services/camera/photoFiles';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { setDraftStores } from '../src/services/drafts/draftStoreHolder';
import { setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { realDatabase } from '../test-utils/draftDbKit';
import { asNew, draftId, makeDraft, makePhoto, photoFile, photoId } from '../test-utils/draftStoreContract';

/**
 * CRASH between the two writes of every flow (rules R3 and the file-first rule for new photos).
 *
 * A flow is a list of steps. A crash after step k leaves exactly the first k steps done. After EVERY prefix of EVERY flow:
 *   (1) no photo row points at a file that is missing ("dangling"), and
 *   (2) a file a row references still exists.
 * A leftover file with no row (an orphan) is allowed: it is harmless and the dry run reports it.
 */
let fs: FakeCameraFs;
let stores: SqlDraftStores;
let db: Awaited<ReturnType<typeof realDatabase>>['db'];

beforeEach(async () => {
  fakeKeychain.reset();
  const real = await realDatabase();
  db = real.db;
  stores = new SqlDraftStores(() => db);
  setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
  setPersistenceEnabled(true);
  fs = new FakeCameraFs();
});

afterEach(() => {
  setPersistenceEnabled(false);
  setDraftStores(null);
});

const rowFiles = async () => (await db.execute('SELECT file_name FROM observation_photo ORDER BY file_name')).rows.map(r => String(r.file_name));
const dangling = async () => (await rowFiles()).filter(name => !fs.has(name));
const orphans = async () => {
  const referenced = new Set(await rowFiles());
  return fs.names().filter(name => !referenced.has(name));
};

type Step = () => Promise<unknown>;

/** Runs the first `k` steps only (the crash), then reports the state. */
async function crashAfter(steps: Step[], k: number): Promise<{ dangling: string[]; orphans: string[] }> {
  for (let i = 0; i < k; i++) {
    await steps[i]();
  }
  return { dangling: await dangling(), orphans: await orphans() };
}

async function seedDraftWithFiles(draft: number, count: number) {
  await stores.draftStore.save(makeDraft(draft, count));
  for (let n = 1; n <= count; n++) fs.stage(photoFile(draft, n));
}

describe('every prefix of every flow keeps the invariant: no row points at a missing file', () => {
  type Flow = { name: string; prepare: () => Promise<void>; steps: () => Step[]; final: () => Promise<void> };
  const flows: Flow[] = [
    {
      name: 'ADD a photo: file first (the pipeline staged it), row second',
      prepare: async () => {
        await seedDraftWithFiles(1, 2);
      },
      steps: () => [
        async () => fs.stage(photoFile(1, 3)),
        async () => stores.photoStore.add(draftId(1), asNew(makePhoto(1, 3))),
      ],
      final: async () => {
        expect(await rowFiles()).toEqual([photoFile(1, 1), photoFile(1, 2), photoFile(1, 3)]);
      },
    },
    {
      name: 'REMOVE a photo: row first (PhotoStore.remove), file second',
      prepare: async () => {
        await seedDraftWithFiles(1, 3);
      },
      steps: () => [
        async () => stores.photoStore.remove(photoId(1, 2)),
        async () => deleteStagedPhotoFile(fs, fs.uriOf(photoFile(1, 2))),
      ],
      final: async () => {
        expect(fs.names()).toEqual([photoFile(1, 1), photoFile(1, 3)]);
        expect(await rowFiles()).toEqual([photoFile(1, 1), photoFile(1, 3)]);
      },
    },
    {
      name: 'DISCARD a draft: rows first (DraftStore.discard), files second (releaseRemovedFiles)',
      prepare: async () => {
        await seedDraftWithFiles(1, 3);
        await seedDraftWithFiles(2, 1);
      },
      steps: () => {
        let outcome: Awaited<ReturnType<typeof stores.draftStore.discard>> = { status: 'failed' };
        return [
          async () => {
            outcome = await stores.draftStore.discard(draftId(1));
          },
          async () => releaseRemovedFiles(fs, outcome),
        ];
      },
      final: async () => {
        expect(fs.names()).toEqual([photoFile(2, 1)]);
        expect(await rowFiles()).toEqual([photoFile(2, 1)]);
      },
    },
    {
      name: 'SAVE a smaller photo set: rows first (save), the dropped files second',
      prepare: async () => {
        await seedDraftWithFiles(1, 4);
      },
      steps: () => {
        let outcome: Awaited<ReturnType<typeof stores.draftStore.save>> = { status: 'failed' };
        return [
          async () => {
            outcome = await stores.draftStore.save(makeDraft(1, 0, { updatedAt: 1_800_000_000_100, photos: [makePhoto(1, 1), { ...makePhoto(1, 4), position: 2 }] }));
          },
          async () => releaseRemovedFiles(fs, outcome),
        ];
      },
      final: async () => {
        expect(fs.names()).toEqual([photoFile(1, 1), photoFile(1, 4)]);
      },
    },
    {
      name: 'RETAKE a photo: new file first, the swap in one save, the old file last',
      prepare: async () => {
        await seedDraftWithFiles(1, 2);
      },
      steps: () => {
        let outcome: Awaited<ReturnType<typeof stores.draftStore.save>> = { status: 'failed' };
        const replacement = makePhoto(1, 7, { fileName: 'ph_1_7.jpg', id: 'photo-1-007', position: 1 });
        return [
          async () => fs.stage('ph_1_7.jpg'),
          async () => {
            outcome = await stores.draftStore.save(makeDraft(1, 0, { updatedAt: 1_800_000_000_100, photos: [replacement, { ...makePhoto(1, 2), position: 2 }] }));
          },
          async () => releaseRemovedFiles(fs, outcome),
        ];
      },
      final: async () => {
        expect(fs.names()).toEqual(['ph_1_2.jpg', 'ph_1_7.jpg']);
        expect(await rowFiles()).toEqual(['ph_1_2.jpg', 'ph_1_7.jpg']);
      },
    },
  ];

  for (const flow of flows) {
    test(flow.name, async () => {
      const length = flow.steps().length;
      for (let k = 0; k <= length; k++) {
        // A fresh world for every crash point.
        fakeKeychain.reset();
        const real = await realDatabase();
        db = real.db;
        stores = new SqlDraftStores(() => db);
        setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
        fs = new FakeCameraFs();
        await flow.prepare();
        const state = await crashAfter(flow.steps(), k);
        expect({ crashAfterStep: k, dangling: state.dangling }).toEqual({ crashAfterStep: k, dangling: [] });
      }
      // The full flow, uninterrupted, ends in the expected final state.
      fakeKeychain.reset();
      const real = await realDatabase();
      db = real.db;
      stores = new SqlDraftStores(() => db);
      setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
      fs = new FakeCameraFs();
      await flow.prepare();
      await crashAfter(flow.steps(), length);
      await flow.final();
    });
  }

  test('a crash between the two writes of a removal or discard leaves an orphan FILE, never a dangling row', async () => {
    await seedDraftWithFiles(1, 2);
    await stores.photoStore.remove(photoId(1, 1)); // crash here: the file deletion never ran
    expect(await dangling()).toEqual([]);
    expect(await orphans()).toEqual([photoFile(1, 1)]);
    await stores.draftStore.discard(draftId(1)); // crash here too
    expect(await dangling()).toEqual([]);
    expect((await orphans()).sort()).toEqual([photoFile(1, 1), photoFile(1, 2)]);
  });

  test('a crash between the two writes of a new photo leaves an orphan file, never a dangling row', async () => {
    await seedDraftWithFiles(1, 1);
    fs.stage(photoFile(1, 2)); // the file was moved in; the row insert never ran
    expect(await dangling()).toEqual([]);
    expect(await orphans()).toEqual([photoFile(1, 2)]);
  });
});

describe('why the order matters: the wrong order is caught by the same check', () => {
  test('file first, row second DOES leave a dangling row (so the invariant check is not vacuous)', async () => {
    await seedDraftWithFiles(1, 2);
    fs.files.delete(fs.pathOf(photoFile(1, 1))); // a delete that ignores the rows
    expect(await dangling()).toEqual([photoFile(1, 1)]);
  });

  test('the choke point makes the wrong order harmless: a delete attempted BEFORE the row is gone is refused', async () => {
    await seedDraftWithFiles(1, 2);
    const refused = await deleteStagedPhotoFile(fs, fs.uriOf(photoFile(1, 1))); // row still exists
    expect(refused).toBe(false);
    expect(fs.has(photoFile(1, 1))).toBe(true);
    expect(await dangling()).toEqual([]);
    await stores.photoStore.remove(photoId(1, 1)); // the row goes; now the same call may delete
    expect(await deleteStagedPhotoFile(fs, fs.uriOf(photoFile(1, 1)))).toBe(true);
    expect(await dangling()).toEqual([]);
  });

  test('a failed row write deletes nothing: releaseRemovedFiles only acts on a committed save', async () => {
    await seedDraftWithFiles(1, 2);
    for (const kind of ['storageFull', 'failed'] as const) {
      db.failNext = kind;
      const outcome = await stores.draftStore.discard(draftId(1));
      expect(outcome.status).toBe(kind);
      expect(await releaseRemovedFiles(fs, outcome)).toEqual({ deleted: 0, kept: 0, notDeleted: 0, unavailable: 0 });
    }
    expect(fs.names()).toEqual([photoFile(1, 1), photoFile(1, 2)]);
    expect(await rowFiles()).toEqual([photoFile(1, 1), photoFile(1, 2)]);
  });

  test('releaseRemovedFiles keeps a file that another row still references', async () => {
    await seedDraftWithFiles(1, 2);
    const result = await releaseRemovedFiles(fs, { status: 'saved', removedFiles: [photoFile(1, 1), 'ph_8_8.jpg'] });
    expect(result).toEqual({ deleted: 1, kept: 1, notDeleted: 0, unavailable: 0 }); // ph_8_8 has no row and no file: already gone counts as deleted
    expect(fs.has(photoFile(1, 1))).toBe(true);
  });
});
