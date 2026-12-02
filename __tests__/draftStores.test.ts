import { getDraftStore, getPhotoStore, setDraftStores, unavailableDraftStore, unavailablePhotoStore } from '../src/services/drafts/draftStoreHolder';
import { draftProblem, photoProblem } from '../src/services/drafts/draftTypes';
import { InMemoryDraftStores } from '../test-utils/InMemoryDraftStores';
import { asNew, draftId, makeDraft, makePhoto, runDraftStoreContract } from '../test-utils/draftStoreContract';

runDraftStoreContract('in-memory fake', async () => {
  const fake = new InMemoryDraftStores();
  return {
    drafts: fake.draftStore,
    photos: fake.photoStore,
    seedRaw: row => fake.seedRaw(row),
    failNextWrite: kind => fake.failNextWrite(kind),
  };
});

describe('the default stores are unavailable and never throw', () => {
  test('every method answers unavailable', async () => {
    const un = { status: 'unavailable' };
    expect(await unavailableDraftStore.save(makeDraft(1, 1))).toEqual(un);
    expect(await unavailableDraftStore.load(draftId(1))).toEqual(un);
    expect(await unavailableDraftStore.list()).toEqual(un);
    expect(await unavailableDraftStore.discard(draftId(1))).toEqual(un);
    expect(await unavailablePhotoStore.add(draftId(1), asNew(makePhoto(1, 1)))).toEqual(un);
    expect(await unavailablePhotoStore.remove('p')).toEqual(un);
    expect(await unavailablePhotoStore.markMissing('p')).toEqual(un);
    expect(await unavailablePhotoStore.listForDraft(draftId(1))).toEqual(un);
    expect(await unavailablePhotoStore.referencedFiles()).toEqual(un);
  });

  test('the unavailable store never runs a delete (rule R2)', async () => {
    const deleteFile = jest.fn(async () => true);
    expect(await unavailablePhotoStore.deleteIfUnreferenced('ph_x.jpg', deleteFile)).toEqual({ status: 'unavailable' });
    expect(deleteFile).not.toHaveBeenCalled();
  });

  test('the holder starts unavailable, registers stores, and restores the default with null', () => {
    expect(getDraftStore()).toBe(unavailableDraftStore);
    expect(getPhotoStore()).toBe(unavailablePhotoStore);
    const fake = new InMemoryDraftStores();
    setDraftStores({ drafts: fake.draftStore, photos: fake.photoStore });
    expect(getDraftStore()).toBe(fake.draftStore);
    setDraftStores(null);
    expect(getDraftStore()).toBe(unavailableDraftStore);
  });
});

describe('draft and photo validation', () => {
  test('a good draft passes', () => {
    expect(draftProblem(makeDraft(1, 5))).toBeNull();
    expect(photoProblem(makePhoto(1, 1))).toBeNull();
  });

  test('bad values are named without echoing them', () => {
    expect(draftProblem({ ...makeDraft(1, 1), id: '../etc' })).toBe('id');
    expect(draftProblem({ ...makeDraft(1, 1), sessionJson: 'x'.repeat(1_000_001) })).toBe('session json');
    expect(draftProblem({ ...makeDraft(1, 1), assignmentId: '' })).toBe('assignment id');
    expect(photoProblem({ ...makePhoto(1, 1), sizeBytes: -1 })).toBe('size');
    expect(photoProblem({ ...makePhoto(1, 1), fileName: 'a/b.jpg' })).toBe('file name');
    expect(photoProblem({ ...makePhoto(1, 1), fileState: 'gone' as never })).toBe('file state');
  });
});
