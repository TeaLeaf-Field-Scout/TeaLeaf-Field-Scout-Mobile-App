// Native Keychain replaced by a recording fake (same as workspace.test.ts).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { createDraftRepository } from '../src/services/drafts/draftRepository';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { asNew, draftId, makeDraft, makePhoto, photoFile, photoId, runDraftStoreContract } from '../test-utils/draftStoreContract';
import type { ContractHarness } from '../test-utils/draftStoreContract';
import { realDatabase } from '../test-utils/draftDbKit';
import { createKit, REFS_A } from '../test-utils/workspaceTestKit';

beforeEach(() => {
  fakeKeychain.reset();
});

async function harness(): Promise<ContractHarness> {
  const { db } = await realDatabase();
  const stores = new SqlDraftStores(() => db, () => 1_800_000_000_999);
  return {
    drafts: stores.draftStore,
    photos: stores.photoStore,
    seedRaw: async row => {
      await db.execute(
        "INSERT INTO capture_draft(id, step, capture_mode, assignment_id, session_json, session_version, created_at, updated_at) VALUES (?, 'photos', 'specialized', NULL, ?, ?, 1, 1)",
        [row.id, row.sessionJson, row.sessionVersion],
      );
    },
    failNextWrite: kind => {
      db.failNext = kind;
    },
  };
}

// The SAME contract the in-memory fake passes.
runDraftStoreContract('SQL on the real adapter (sql.js engine)', harness);

describe('SQL stores: what only a database can show', () => {
  test('photo removal renumbers 1..n inside the unique (draft, position) rule, repeatedly, and across drafts', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    await stores.draftStore.save(makeDraft(1, 8));
    await stores.draftStore.save(makeDraft(2, 3));
    for (const n of [4, 1, 7, 5]) {
      expect((await stores.photoStore.remove(photoId(1, n))).status).toBe('saved');
      const rows = (await db.execute('SELECT position FROM observation_photo WHERE draft_id = ? ORDER BY position', [draftId(1)])).rows.map(r => Number(r.position));
      expect(rows).toEqual(Array.from({ length: rows.length }, (_, i) => i + 1));
    }
    // The other draft was never touched, and no parked (negative) position is left anywhere.
    expect((await db.execute('SELECT position FROM observation_photo WHERE draft_id = ? ORDER BY position', [draftId(2)])).rows.map(r => Number(r.position))).toEqual([1, 2, 3]);
    expect((await db.execute('SELECT count(*) AS n FROM observation_photo WHERE position < 1')).rows).toEqual([{ n: 0 }]);
    // Remaining photos keep their order (2, 3, 6, 8).
    const out = await stores.photoStore.listForDraft(draftId(1));
    expect(out.status === 'ok' && out.value.map(p => p.id)).toEqual([2, 3, 6, 8].map(n => photoId(1, n)));
  });

  test('a save that reorders photos never leaves a parked position behind', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    await stores.draftStore.save(makeDraft(1, 4));
    const [a, b, c, d] = makeDraft(1, 4).photos;
    await stores.draftStore.save({ ...makeDraft(1, 0), updatedAt: 1_800_000_000_500, photos: [d, c, b, a].map((p, i) => ({ ...p, position: i + 1 })) });
    expect((await db.execute('SELECT count(*) AS n FROM observation_photo WHERE position < 1')).rows).toEqual([{ n: 0 }]);
    const out = await stores.photoStore.listForDraft(draftId(1));
    expect(out.status === 'ok' && out.value.map(p => p.id)).toEqual([d.id, c.id, b.id, a.id]);
  });

  test('a failed save rolls back completely: draft row, photo rows and numbering are as before', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    const original = makeDraft(1, 3);
    await stores.draftStore.save(original);
    // The second photo clashes with another draft's file mid-transaction (after the draft row was already updated).
    await stores.draftStore.save(makeDraft(2, 1));
    const clash = makeDraft(1, 3, { step: 'details', updatedAt: original.updatedAt + 9, photos: [makePhoto(1, 1), makePhoto(1, 2, { fileName: photoFile(2, 1) }), makePhoto(1, 3)] });
    expect(await stores.draftStore.save(clash)).toEqual({ status: 'failed' });
    expect(await stores.draftStore.load(draftId(1))).toEqual({ status: 'found', draft: original });
  });

  test('a SQLite "disk full" (code 13) is storageFull, any other code is failed', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    await stores.draftStore.save(makeDraft(1, 1));
    db.failNext = 'storageFull';
    expect(await stores.draftStore.save(makeDraft(1, 2, { updatedAt: 1_800_000_000_900 }))).toEqual({ status: 'storageFull' });
    db.failNext = 'failed';
    expect(await stores.draftStore.save(makeDraft(1, 2, { updatedAt: 1_800_000_000_900 }))).toEqual({ status: 'failed' });
    const loaded = await stores.draftStore.load(draftId(1));
    expect(loaded.status === 'found' && loaded.draft.photos).toHaveLength(1);
  });

  test('with no database every call answers unavailable and nothing is deleted (rule R2)', async () => {
    const stores = new SqlDraftStores(() => null);
    const deleteFile = jest.fn(async () => true);
    expect(await stores.draftStore.save(makeDraft(1, 1))).toEqual({ status: 'unavailable' });
    expect(await stores.draftStore.list()).toEqual({ status: 'unavailable' });
    expect(await stores.photoStore.deleteIfUnreferenced('ph_x.jpg', deleteFile)).toEqual({ status: 'unavailable' });
    expect(deleteFile).not.toHaveBeenCalled();
  });

  test('a locked workspace answers unavailable, deletes nothing, and the draft is intact after unlock', async () => {
    const kit = await createKit();
    await kit.manager.createWorkspace(REFS_A);
    const first = await kit.manager.unlock(REFS_A);
    if (!first.ok) throw new Error('unlock failed');
    const stores = new SqlDraftStores(() => first.database);
    await stores.draftStore.save(makeDraft(1, 2));
    await kit.manager.lock();
    const deleteFile = jest.fn(async () => true);
    expect(await stores.draftStore.load(draftId(1))).toEqual({ status: 'unavailable' });
    expect(await stores.photoStore.deleteIfUnreferenced(photoFile(1, 1), deleteFile)).toEqual({ status: 'unavailable' });
    expect(await stores.photoStore.referencedFiles()).toEqual({ status: 'unavailable' });
    expect(deleteFile).not.toHaveBeenCalled();
    await kit.manager.unlock(REFS_A);
    expect((await stores.draftStore.load(draftId(1))).status).toBe('found');
  });

  test('R1 holds in the queue: a file referenced by a save that was queued first is kept', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    const deleteFile = jest.fn(async () => true);
    const [saved, deleted] = await Promise.all([
      stores.draftStore.save(makeDraft(1, 1)),
      stores.photoStore.deleteIfUnreferenced(photoFile(1, 1), deleteFile),
    ]);
    expect(saved.status).toBe('saved');
    expect(deleted).toEqual({ status: 'kept' });
    expect(deleteFile).not.toHaveBeenCalled();
  });

  test('a delete that throws inside the check is notDeleted and leaves the database usable', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    expect(
      await stores.photoStore.deleteIfUnreferenced('ph_orphan.jpg', async () => {
        throw new Error('disk');
      }),
    ).toEqual({ status: 'notDeleted' });
    expect((await stores.draftStore.list()).status).toBe('loaded');
  });

  test('add keeps the draft time current; the stored rows hold names and numbers only (no bytes, no path)', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db, () => 1_800_000_007_000);
    await stores.draftStore.save(makeDraft(1, 1));
    await stores.photoStore.add(draftId(1), asNew(makePhoto(1, 2)));
    expect((await db.execute('SELECT updated_at FROM capture_draft WHERE id = ?', [draftId(1)])).rows).toEqual([{ updated_at: 1_800_000_007_000 }]);
    const rows = (await db.execute('SELECT file_name, typeof(size_bytes) AS t FROM observation_photo ORDER BY position')).rows;
    expect(rows.every(r => !/[\\/]/.test(String(r.file_name)) && r.t === 'integer')).toBe(true);
  });
});

describe('the Drafts read model over the stores', () => {
  const labels = {
    titleFor: (s: { id: string }) => `Synthetic draft ${s.id.slice(6, 10)}`,
    updatedLabelFor: (ms: number) => `at ${ms}`,
    unreadableTitle: 'Unreadable draft',
  };

  test('lists readable drafts, lists unreadable ones too (kept), and gets one', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    const repo = createDraftRepository(stores.draftStore, labels);
    await stores.draftStore.save(makeDraft(1, 2));
    await db.execute("INSERT INTO capture_draft(id, step, capture_mode, assignment_id, session_json, session_version, created_at, updated_at) VALUES ('draft-0099-zzzz', 'photos', 'specialized', NULL, '{}', 99, 1, 1)");
    const list = await repo.listDrafts();
    expect(list).toMatchObject({ kind: 'loaded' });
    expect(list.kind === 'loaded' && list.items.map(i => [i.id, i.title, i.photoCount])).toEqual([
      [draftId(1), 'Synthetic draft 0001', 2],
      ['draft-0099-zzzz', 'Unreadable draft', undefined],
    ]);
    expect(await repo.getDraft(draftId(1))).toMatchObject({ kind: 'found', item: { id: draftId(1), photoCount: 2 } });
    expect(await repo.getDraft('draft-0099-zzzz')).toMatchObject({ kind: 'found', item: { title: 'Unreadable draft' } });
    expect(await repo.getDraft(draftId(404))).toEqual({ kind: 'notFound' });
  });

  test('unavailable and error stay different answers', async () => {
    expect(await createDraftRepository(new SqlDraftStores(() => null).draftStore, labels).listDrafts()).toEqual({ kind: 'unavailable' });
    const failing = createDraftRepository({ save: jest.fn(), load: async () => ({ status: 'failed' }), list: async () => ({ status: 'failed' }), discard: jest.fn() }, labels);
    expect(await failing.listDrafts()).toEqual({ kind: 'error' });
    expect(await failing.getDraft('x')).toEqual({ kind: 'error' });
  });
});
