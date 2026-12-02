// Native Keychain replaced by a recording fake (the workspace needs it).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { deleteStagedPhotoFile } from '../src/services/camera/photoFiles';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { setDraftStores } from '../src/services/drafts/draftStoreHolder';
import { setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { realDatabase } from '../test-utils/draftDbKit';
import { draftId, makeDraft, photoFile } from '../test-utils/draftStoreContract';

/**
 * A file delete that fails INSIDE `deleteIfUnreferenced` must not leave the database transaction or the queue hanging, and
 * must not roll back work that was queued before it. The delete runs inside one transaction of the adapter's serial queue.
 */
beforeEach(() => {
  fakeKeychain.reset();
});
afterEach(() => {
  setPersistenceEnabled(false);
  setDraftStores(null);
});

describe('a failing delete inside deleteIfUnreferenced', () => {
  test('a callback that THROWS: notDeleted, the neighbours in the queue all complete in order, nothing earlier is rolled back', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    const order: string[] = [];
    const mark = <T,>(label: string) => (result: T): T => {
      order.push(label);
      return result;
    };
    const results = await Promise.all([
      stores.draftStore.save(makeDraft(1, 2)).then(mark('save-1')),
      stores.photoStore
        .deleteIfUnreferenced('ph_orphan.jpg', async () => {
          throw new Error('disk error');
        })
        .then(mark('delete')),
      stores.draftStore.save(makeDraft(2, 1)).then(mark('save-2')),
      stores.draftStore.list().then(mark('list')),
    ]);
    expect(order).toEqual(['save-1', 'delete', 'save-2', 'list']); // queue order, nothing stuck
    expect(results[0]).toMatchObject({ status: 'saved' });
    expect(results[1]).toEqual({ status: 'notDeleted' });
    expect(results[2]).toMatchObject({ status: 'saved' });
    expect(results[3]).toMatchObject({ status: 'loaded' });
    // The writes queued BEFORE and AFTER the failed delete are committed.
    expect((await stores.draftStore.load(draftId(1))).status).toBe('found');
    expect((await stores.draftStore.load(draftId(2))).status).toBe('found');
  });

  test('the transaction was committed, not left open: a new transaction starts cleanly and the connection is usable', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    for (let i = 0; i < 3; i++) {
      await stores.photoStore.deleteIfUnreferenced(`ph_orphan_${i}.jpg`, async () => {
        throw new Error('disk error');
      });
    }
    // BEGIN IMMEDIATE fails with "cannot start a transaction within a transaction" if one were left open.
    expect(await db.transaction(async tx => (await tx.execute('SELECT 1 AS one')).rows[0].one)).toBe(1);
    expect((await stores.draftStore.save(makeDraft(1, 1))).status).toBe('saved');
  });

  test('a callback that rejects after a delay still releases the queue', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    const slow = stores.photoStore.deleteIfUnreferenced('ph_orphan.jpg', () => new Promise<boolean>((_, reject) => setTimeout(() => reject(new Error('late')), 30)));
    const after = stores.draftStore.save(makeDraft(1, 1));
    expect(await slow).toEqual({ status: 'notDeleted' });
    expect((await after).status).toBe('saved');
  });

  test('through the real path: an unlink that throws, or lies, is "not deleted"; the file stays and the database is fine', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    setPersistenceEnabled(true);
    const fs = new FakeCameraFs();
    fs.stage('ph_5_5.jpg');
    for (const mode of ['throw', 'ignore'] as const) {
      fs.failUnlink = mode;
      expect(await deleteStagedPhotoFile(fs, fs.uriOf('ph_5_5.jpg'))).toBe(false);
      expect(fs.has('ph_5_5.jpg')).toBe(true);
    }
    expect(fs.unlinked).toHaveLength(2); // both were really attempted
    fs.failUnlink = null;
    expect(await deleteStagedPhotoFile(fs, fs.uriOf('ph_5_5.jpg'))).toBe(true); // and a later attempt works
    expect((await stores.draftStore.save(makeDraft(1, 1))).status).toBe('saved');
    expect((await stores.photoStore.referencedFiles()).status).toBe('ok');
    expect(photoFile(1, 1)).toBe('ph_1_1.jpg');
  });

  test('the throw does not leave a file deleted while a row references it', async () => {
    const { db } = await realDatabase();
    const stores = new SqlDraftStores(() => db);
    await stores.draftStore.save(makeDraft(1, 1));
    const deleteFile = jest.fn(async () => {
      throw new Error('should never run: the file is referenced');
    });
    expect(await stores.photoStore.deleteIfUnreferenced(photoFile(1, 1), deleteFile)).toEqual({ status: 'kept' });
    expect(deleteFile).not.toHaveBeenCalled();
  });
});
