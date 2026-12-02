import type { DraftStore, NewPhoto, PersistedDraft, PersistedPhoto, PhotoStore } from '../src/services/drafts/draftTypes';

/**
 * ONE contract for every DraftStore and PhotoStore implementation (the in-memory fake and the SQL one). Synthetic ids and
 * file names only.
 */
export interface ContractHarness {
  drafts: DraftStore;
  photos: PhotoStore;
  /** A row written directly, as another app version would have (for the unreadable cases). */
  seedRaw(row: { id: string; sessionJson: string; sessionVersion: number }): Promise<void>;
  /** The next write fails as the given outcome and must change nothing. */
  failNextWrite(kind: 'storageFull' | 'failed'): void;
}

export const draftId = (n: number) => `draft-${String(n).padStart(4, '0')}-aaaa`;
export const photoId = (draft: number, n: number) => `photo-${draft}-${String(n).padStart(3, '0')}`;
export const photoFile = (draft: number, n: number) => `ph_${draft}_${n}.jpg`;

export function makePhoto(draft: number, n: number, over: Partial<PersistedPhoto> = {}): PersistedPhoto {
  return {
    id: photoId(draft, n),
    position: n,
    fileName: photoFile(draft, n),
    sizeBytes: 100_000 + n,
    width: 1600,
    height: 1200,
    mime: 'image/jpeg',
    capturedAt: 1_800_000_000_000 + n,
    orientation: 1,
    qualityJson: null,
    manualCheckJson: null,
    fileState: 'present',
    sha256: null,
    thumbName: null,
    ...over,
  };
}

export function makeDraft(draft: number, photoCount: number, over: Partial<PersistedDraft> = {}): PersistedDraft {
  return {
    id: draftId(draft),
    step: 'photos',
    captureMode: 'specialized',
    assignmentId: null,
    sessionJson: JSON.stringify({ v: 1, note: `synthetic draft ${draft}` }),
    sessionVersion: 1,
    createdAt: 1_800_000_000_000,
    updatedAt: 1_800_000_000_000 + draft,
    photos: Array.from({ length: photoCount }, (_, i) => makePhoto(draft, i + 1)),
    ...over,
  };
}

export const asNew = (photo: PersistedPhoto): NewPhoto => ({ ...photo, position: undefined }) as unknown as NewPhoto;

export function runDraftStoreContract(label: string, make: () => Promise<ContractHarness>): void {
  describe(`DraftStore and PhotoStore contract: ${label}`, () => {
    let h: ContractHarness;
    beforeEach(async () => {
      h = await make();
    });
    const positions = async (draft: number) => {
      const out = await h.photos.listForDraft(draftId(draft));
      return out.status === 'ok' ? out.value.map(p => p.position) : null;
    };

    test('an empty store lists nothing', async () => {
      expect(await h.drafts.list()).toEqual({ status: 'loaded', drafts: [], unreadable: [] });
      expect(await h.drafts.load(draftId(1))).toEqual({ status: 'notFound' });
      expect(await h.photos.referencedFiles()).toEqual({ status: 'ok', value: [] });
    });

    test('a saved draft loads back exactly, photos in order', async () => {
      const draft = makeDraft(1, 3, { assignmentId: 'ASG-SYN-1', captureMode: 'specialized' });
      expect(await h.drafts.save(draft)).toEqual({ status: 'saved', removedFiles: [] });
      expect(await h.drafts.load(draft.id)).toEqual({ status: 'found', draft });
    });

    test('saving again replaces the photo set and names the files no longer referenced', async () => {
      await h.drafts.save(makeDraft(1, 4));
      const smaller = makeDraft(1, 4, { photos: [makePhoto(1, 1), makePhoto(1, 2, { position: 2 }), makePhoto(1, 4, { position: 3 })] });
      expect(await h.drafts.save({ ...smaller, updatedAt: smaller.updatedAt + 5 })).toEqual({ status: 'saved', removedFiles: [photoFile(1, 3)] });
      const loaded = await h.drafts.load(draftId(1));
      expect(loaded.status === 'found' && loaded.draft.photos.map(p => p.fileName)).toEqual([photoFile(1, 1), photoFile(1, 2), photoFile(1, 4)]);
      expect(await positions(1)).toEqual([1, 2, 3]);
    });

    test('photos can be reordered in one save without breaking the position rule', async () => {
      await h.drafts.save(makeDraft(1, 3));
      const [a, b, c] = makeDraft(1, 3).photos;
      const reordered = makeDraft(1, 0, { photos: [{ ...c, position: 1 }, { ...a, position: 2 }, { ...b, position: 3 }], updatedAt: 1_800_000_000_100 });
      expect(await h.drafts.save(reordered)).toMatchObject({ status: 'saved', removedFiles: [] });
      const loaded = await h.drafts.load(draftId(1));
      expect(loaded.status === 'found' && loaded.draft.photos.map(p => p.id)).toEqual([c.id, a.id, b.id]);
    });

    test('an invalid draft is refused as failed and nothing is written', async () => {
      const good = makeDraft(1, 2);
      const bad: PersistedDraft[] = [
        { ...good, id: 'x' },
        { ...good, step: '' },
        { ...good, captureMode: 'other' as never },
        { ...good, updatedAt: good.createdAt - 1 },
        { ...good, photos: [makePhoto(1, 1), makePhoto(1, 2, { position: 3 })] },
        { ...good, photos: [makePhoto(1, 1), makePhoto(1, 2, { fileName: photoFile(1, 1) })] },
        { ...good, photos: [makePhoto(1, 1, { fileName: '../x.jpg' })] },
        { ...good, sessionVersion: 0 },
      ];
      for (const draft of bad) {
        expect(await h.drafts.save(draft)).toEqual({ status: 'failed' });
      }
      expect(await h.drafts.list()).toEqual({ status: 'loaded', drafts: [], unreadable: [] });
    });

    test('a file name belongs to one draft only', async () => {
      await h.drafts.save(makeDraft(1, 2));
      const clash = makeDraft(2, 1, { photos: [makePhoto(2, 1, { fileName: photoFile(1, 1) })] });
      expect(await h.drafts.save(clash)).toEqual({ status: 'failed' });
      expect(await h.drafts.load(draftId(2))).toEqual({ status: 'notFound' });
      expect((await h.drafts.load(draftId(1))).status).toBe('found');
    });

    test('list is newest first with photo counts', async () => {
      await h.drafts.save(makeDraft(1, 1));
      await h.drafts.save(makeDraft(3, 3));
      await h.drafts.save(makeDraft(2, 2));
      const out = await h.drafts.list();
      expect(out.status === 'loaded' && out.drafts.map(d => [d.id, d.photoCount])).toEqual([
        [draftId(3), 3],
        [draftId(2), 2],
        [draftId(1), 1],
      ]);
    });

    test('a newer or damaged draft is listed as unreadable, its load says so, and it is kept', async () => {
      await h.drafts.save(makeDraft(1, 1));
      await h.seedRaw({ id: draftId(8), sessionJson: '{"v":99}', sessionVersion: 99 });
      await h.seedRaw({ id: draftId(9), sessionJson: '{not json', sessionVersion: 1 });
      const out = await h.drafts.list();
      expect(out.status === 'loaded' && out.drafts.map(d => d.id)).toEqual([draftId(1)]);
      expect(out.status === 'loaded' && [...out.unreadable].sort()).toEqual([draftId(8), draftId(9)]);
      expect(await h.drafts.load(draftId(8))).toEqual({ status: 'unreadable', reason: 'NEWER_VERSION' });
      expect(await h.drafts.load(draftId(9))).toEqual({ status: 'unreadable', reason: 'DAMAGED' });
      // still there afterwards
      const again = await h.drafts.list();
      expect(again.status === 'loaded' && again.unreadable).toHaveLength(2);
    });

    test('discard removes the draft and its photo rows, names the files, and is idempotent', async () => {
      await h.drafts.save(makeDraft(1, 2));
      await h.drafts.save(makeDraft(2, 1));
      expect(await h.drafts.discard(draftId(1))).toEqual({ status: 'saved', removedFiles: [photoFile(1, 1), photoFile(1, 2)] });
      expect(await h.drafts.load(draftId(1))).toEqual({ status: 'notFound' });
      expect(await h.photos.referencedFiles()).toEqual({ status: 'ok', value: [photoFile(2, 1)] });
      expect(await h.drafts.discard(draftId(1))).toEqual({ status: 'saved', removedFiles: [] });
    });

    test('a full disk or a failure leaves the old state intact and is reported, never silent', async () => {
      const original = makeDraft(1, 2);
      await h.drafts.save(original);
      for (const kind of ['storageFull', 'failed'] as const) {
        h.failNextWrite(kind);
        expect(await h.drafts.save(makeDraft(1, 3, { updatedAt: original.updatedAt + 50 }))).toEqual({ status: kind });
        expect(await h.drafts.load(original.id)).toEqual({ status: 'found', draft: original });
        h.failNextWrite(kind);
        expect(await h.drafts.discard(original.id)).toEqual({ status: kind });
        expect(await h.drafts.load(original.id)).toEqual({ status: 'found', draft: original });
      }
    });

    describe('PhotoStore', () => {
      test('add appends at the next position; an unknown draft, a clash or a bad photo fails', async () => {
        await h.drafts.save(makeDraft(1, 2));
        expect(await h.photos.add(draftId(1), asNew(makePhoto(1, 3)))).toEqual({ status: 'saved', removedFiles: [] });
        expect(await positions(1)).toEqual([1, 2, 3]);
        expect(await h.photos.add(draftId(404), asNew(makePhoto(404, 1)))).toEqual({ status: 'failed' });
        expect(await h.photos.add(draftId(1), asNew(makePhoto(1, 4, { fileName: photoFile(1, 1) })))).toEqual({ status: 'failed' });
        expect(await h.photos.add(draftId(1), asNew(makePhoto(1, 3, { id: photoId(1, 9) })))).toEqual({ status: 'failed' }); // same file again
        expect(await h.photos.add(draftId(1), asNew(makePhoto(1, 5, { mime: '' })))).toEqual({ status: 'failed' });
        expect(await positions(1)).toEqual([1, 2, 3]);
      });

      test.each([
        ['the first', 1],
        ['a middle one', 3],
        ['the last', 5],
      ])('removing %s renumbers the rest 1..n and a later add continues from there', async (_label, removeN) => {
        await h.drafts.save(makeDraft(1, 5));
        expect(await h.photos.remove(photoId(1, removeN))).toEqual({ status: 'saved', fileName: photoFile(1, removeN) });
        expect(await positions(1)).toEqual([1, 2, 3, 4]);
        const out = await h.photos.listForDraft(draftId(1));
        const expectedOrder = [1, 2, 3, 4, 5].filter(n => n !== removeN).map(n => photoId(1, n));
        expect(out.status === 'ok' && out.value.map(p => p.id)).toEqual(expectedOrder);
        expect(await h.photos.add(draftId(1), asNew(makePhoto(1, 6)))).toEqual({ status: 'saved', removedFiles: [] });
        expect(await positions(1)).toEqual([1, 2, 3, 4, 5]);
      });

      test('removing every photo one by one, and a photo that does not exist', async () => {
        await h.drafts.save(makeDraft(1, 3));
        for (const n of [2, 1, 3]) {
          expect((await h.photos.remove(photoId(1, n))).status).toBe('saved');
        }
        expect(await positions(1)).toEqual([]);
        expect(await h.photos.remove(photoId(1, 2))).toEqual({ status: 'notFound' });
      });

      test('a removal that fails leaves the numbering untouched', async () => {
        await h.drafts.save(makeDraft(1, 3));
        h.failNextWrite('storageFull');
        expect(await h.photos.remove(photoId(1, 2))).toEqual({ status: 'storageFull' });
        expect(await positions(1)).toEqual([1, 2, 3]);
      });

      test('markMissing flips the state of one photo only', async () => {
        await h.drafts.save(makeDraft(1, 2));
        expect(await h.photos.markMissing(photoId(1, 2))).toEqual({ status: 'saved', removedFiles: [] });
        const out = await h.photos.listForDraft(draftId(1));
        expect(out.status === 'ok' && out.value.map(p => p.fileState)).toEqual(['present', 'missing']);
        expect(await h.photos.markMissing('photo-unknown-000')).toEqual({ status: 'failed' });
      });

      test('referencedFiles lists every file of every draft', async () => {
        await h.drafts.save(makeDraft(1, 2));
        await h.drafts.save(makeDraft(2, 1));
        expect(await h.photos.referencedFiles()).toEqual({ status: 'ok', value: [photoFile(1, 1), photoFile(1, 2), photoFile(2, 1)] });
      });

      test('deleteIfUnreferenced never runs the delete for a referenced file (rule R1)', async () => {
        await h.drafts.save(makeDraft(1, 1));
        const deleteFile = jest.fn(async () => true);
        expect(await h.photos.deleteIfUnreferenced(photoFile(1, 1), deleteFile)).toEqual({ status: 'kept' });
        expect(deleteFile).not.toHaveBeenCalled();
      });

      test('an unreferenced file is deleted, and the answer follows the delete result', async () => {
        expect(await h.photos.deleteIfUnreferenced('ph_orphan_1.jpg', async () => true)).toEqual({ status: 'deleted' });
        expect(await h.photos.deleteIfUnreferenced('ph_orphan_2.jpg', async () => false)).toEqual({ status: 'notDeleted' });
        expect(
          await h.photos.deleteIfUnreferenced('ph_orphan_3.jpg', async () => {
            throw new Error('disk');
          }),
        ).toEqual({ status: 'notDeleted' });
      });

      test('a file becomes deletable only after the draft that referenced it is gone', async () => {
        await h.drafts.save(makeDraft(1, 1));
        const deleteFile = jest.fn(async () => true);
        expect((await h.photos.deleteIfUnreferenced(photoFile(1, 1), deleteFile)).status).toBe('kept');
        await h.drafts.discard(draftId(1));
        expect((await h.photos.deleteIfUnreferenced(photoFile(1, 1), deleteFile)).status).toBe('deleted');
        expect(deleteFile).toHaveBeenCalledTimes(1);
      });
    });
  });
}
