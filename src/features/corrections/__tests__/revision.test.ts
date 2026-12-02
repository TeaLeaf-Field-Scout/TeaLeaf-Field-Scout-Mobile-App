import { OBSERVATION_MAX_PHOTOS } from '../../../app/config/photoPolicy';
import { createMemorySubmissionStore, getSubmissionStore, setSubmissionStore, unavailableSubmissionStore } from '../../../services/sync/submissionStore';
import { resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import { FakeCameraFs } from '../../../../test-utils/fakeCameraFs';
import { metaFor } from '../../../../test-utils/sessionFixtures';
import { getRevisionPhotoState, removeRevisionPhoto, revisionPhotoItems, revisionPhotoTarget } from '../../observations/camera/revisionPhotos';
import { setCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';
import type { FakeCorrections } from '../mock/fakeCorrections';
import { changeDetails, getReviseDraft, keptOriginals, newPhotoRoom, refreshHeld, removeOriginal, setPendingReplace } from '../reviseDraft';
import { beginRevision, discardRevision } from '../revisionSession';
import { revisionStateFor } from '../revisionState';
import { submitCorrection } from '../submitCorrection';
import type { RevisionPayload } from '../submitCorrection';
import type { CorrectionRequest } from '../types';

const [NAMED, DIVISION, OTHER] = SEED_CORRECTIONS;
let fake: FakeCorrections;
let fs: FakeCameraFs;
let nextPhoto = 100;

/** Takes a photo with the camera's delivery path, as the camera route does. */
const takePhoto = () => {
  const n = (nextPhoto += 1);
  const meta = metaFor(fs, n);
  fs.stage(`ph_s_${n}.jpg`);
  revisionPhotoTarget.deliver(meta, revisionPhotoTarget.activeSessionId());
  return meta.id;
};

beforeEach(() => {
  fake = createFakeCorrections();
  setCorrectionsPort(fake.port);
  setSubmissionStore(createMemorySubmissionStore());
  resetPhotoMetadataStoreForTests();
  fs = new FakeCameraFs();
  discardRevision();
});
afterEach(() => {
  discardRevision();
  setCorrectionsPort(null);
  setSubmissionStore(null);
});

describe('starting and keeping a revision', () => {
  test('it starts as a copy of the submitted values; the original is untouched by edits', () => {
    beginRevision(NAMED);
    const draft = getReviseDraft()!;
    expect(draft.details).toEqual(NAMED.submitted.details);
    expect(changeDetails({ notes: 'new note' })).toBe(true);
    expect(getReviseDraft()!.details.notes).toBe('new note');
    expect(getReviseDraft()!.original.details.notes).toBe(NAMED.submitted.details.notes);
  });

  test('opening the same request again keeps the draft and its photos; a different request starts clean', () => {
    beginRevision(NAMED);
    changeDetails({ notes: 'kept' });
    setPendingReplace('IMG-SYN-2');
    const id = takePhoto();
    beginRevision(NAMED);
    expect(getReviseDraft()!.details.notes).toBe('kept');
    expect(revisionPhotoItems().map(photo => photo.id)).toEqual([id]);
    beginRevision(OTHER);
    expect(getReviseDraft()!.correctionId).toBe(OTHER.id);
    expect(getReviseDraft()!.details.notes).toBe(OTHER.submitted.details.notes);
    expect(revisionPhotoItems()).toEqual([]);
  });

  test('only the fields the request opens can change; the rest is refused whole', () => {
    beginRevision(NAMED); // photos and symptoms: notes + symptoms
    expect(changeDetails({ severity: 'HIGH' })).toBe(false);
    expect(changeDetails({ notes: 'ok', severity: 'HIGH' })).toBe(false);
    expect(getReviseDraft()!.details.severity).toBe(NAMED.submitted.details.severity);
    expect(changeDetails({ symptoms: ['SYM_SYN'] })).toBe(true);
    expect(changeDetails({ notes: 'x'.repeat(501) })).toBe(false); // the details model still validates
  });

  test('division cannot be changed by any path: it is not part of the editable details', () => {
    beginRevision(NAMED);
    expect(changeDetails({ division: 'Division SYN-Z' } as never)).toBe(false);
    expect(getReviseDraft()!.original.division).toBe(NAMED.submitted.division);
  });
});

describe('photos: named images and the whole set', () => {
  test('a delivered photo replaces the pending original, which is then no longer kept', () => {
    beginRevision(NAMED);
    expect(keptOriginals(getReviseDraft()!)).toHaveLength(5);
    setPendingReplace('IMG-SYN-2');
    const id = takePhoto();
    expect(getReviseDraft()!.replacedBy).toEqual({ 'IMG-SYN-2': id });
    expect(keptOriginals(getReviseDraft()!)).not.toContain('IMG-SYN-2');
    expect(getReviseDraft()!.pendingReplace).toBeNull();
  });

  test('removing a replacement keeps the original again', async () => {
    beginRevision(NAMED);
    setPendingReplace('IMG-SYN-2');
    const id = takePhoto();
    await removeRevisionPhoto(id);
    expect(getReviseDraft()!.replacedBy).toEqual({});
    expect(keptOriginals(getReviseDraft()!)).toContain('IMG-SYN-2');
  });

  test('named mode never removes an original; whole mode can, but not one already replaced', () => {
    beginRevision(NAMED);
    expect(removeOriginal('IMG-SYN-1')).toBe(false);
    discardRevision();
    beginRevision(OTHER);
    expect(removeOriginal('IMG-SYN-1')).toBe(true);
    expect(removeOriginal('IMG-SYN-1')).toBe(false); // already removed
    expect(removeOriginal('IMG-NOPE')).toBe(false);
    setPendingReplace('IMG-SYN-2');
    takePhoto();
    expect(removeOriginal('IMG-SYN-2')).toBe(false); // replaced
  });

  test('new photos fill the room the originals leave, and delivery past the maximum is refused', () => {
    beginRevision(OTHER); // 6 originals
    expect(newPhotoRoom(getReviseDraft()!)).toBe(OBSERVATION_MAX_PHOTOS - 6);
    for (let i = 0; i < OBSERVATION_MAX_PHOTOS - 6; i++) takePhoto();
    expect(() => takePhoto()).toThrow(/limitReached/);
    expect(revisionPhotoItems()).toHaveLength(OBSERVATION_MAX_PHOTOS - 6);
  });

  test('a refused delivery associates nothing', () => {
    beginRevision(NAMED);
    setPendingReplace('IMG-SYN-2');
    discardRevision(); // no session now
    expect(() => takePhoto()).toThrow();
    expect(getReviseDraft()).toBeNull();
  });
});

describe('Submit Corrected Observation', () => {
  const payloadOf = (): RevisionPayload => {
    const store = getSubmissionStore();
    const submission = store.list()[0];
    return submission.revisions[submission.revisions.length - 1].payload as RevisionPayload;
  };

  test('it queues revision n+1 of the same observation, linked to the correction, with the earlier revision kept', async () => {
    beginRevision(NAMED);
    setPendingReplace('IMG-SYN-2');
    const id = takePhoto();
    const result = await submitCorrection();
    expect(result).toEqual({ kind: 'queued', version: 2 });
    const store = getSubmissionStore();
    const [submission] = store.list();
    expect(submission).toMatchObject({ kind: 'observation', subjectId: NAMED.observationId });
    expect(submission.revisions.map(revision => [revision.version, revision.status])).toEqual([[1, 'uploaded'], [2, 'queued']]);
    expect(payloadOf()).toMatchObject({
      correctionId: NAMED.id,
      correctionVersion: 1,
      basedOnRevision: 1,
      division: NAMED.submitted.division,
      keptPhotoIds: ['IMG-SYN-1', 'IMG-SYN-3', 'IMG-SYN-4', 'IMG-SYN-5'],
      removedPhotoIds: [],
      photos: [{ id, replaces: 'IMG-SYN-2' }],
    });
    // The draft is gone, and the photo files stay for the queued revision.
    expect(getReviseDraft()).toBeNull();
    expect(getRevisionPhotoState().kind).toBe('idle');
  });

  test('the queued revision is linked: state is "submitted" until the fake RevisionApplied, then "applied"', async () => {
    beginRevision(NAMED);
    setPendingReplace('IMG-SYN-2');
    takePhoto();
    await submitCorrection();
    const store = getSubmissionStore();
    expect(revisionStateFor(NAMED, store.list())).toEqual({ kind: 'submitted', version: 2, upload: 'queued' });
    const applied = ((await fake.port.get(NAMED.id)) as { correction: CorrectionRequest }).correction;
    expect(revisionStateFor({ ...applied, status: 'Applied' }, store.list())).toEqual({ kind: 'applied', version: 2 });
    expect(revisionStateFor(DIVISION, store.list())).toEqual({ kind: 'none' });
  });

  test('the photo count is checked on the whole resulting set: too few blocks, nothing is queued, the draft stays', async () => {
    beginRevision(OTHER);
    expect(removeOriginal('IMG-SYN-1')).toBe(true);
    expect(removeOriginal('IMG-SYN-2')).toBe(true); // 6 -> 4 kept
    expect(await submitCorrection()).toEqual({ kind: 'invalid', reason: 'photoCount' });
    expect(getReviseDraft()).not.toBeNull();
    takePhoto(); // 5: allowed
    expect(await submitCorrection()).toEqual({ kind: 'queued', version: 3 });
  });

  test('a division-only request cannot be submitted', async () => {
    beginRevision(DIVISION);
    expect(getReviseDraft()!.editable.divisionOnly).toBe(true);
    expect(await submitCorrection()).toEqual({ kind: 'invalid', reason: 'divisionOnly' });
    const store = getSubmissionStore();
    expect(store.list()).toEqual([]);
  });

  test('a withdrawn request blocks the submission and keeps the draft and the photos', async () => {
    beginRevision(NAMED);
    changeDetails({ notes: 'work in progress' });
    setPendingReplace('IMG-SYN-2');
    const id = takePhoto();
    fake.withdraw(NAMED.id);
    const result = await submitCorrection();
    expect(result).toMatchObject({ kind: 'stale', currency: 'withdrawn' });
    expect(getReviseDraft()!.details.notes).toBe('work in progress');
    expect(revisionPhotoItems().map(photo => photo.id)).toEqual([id]);
    const store = getSubmissionStore();
    expect(store.list()).toEqual([]);
  });

  test('a superseded request blocks; after the refresh the SAME draft can be submitted against the new version', async () => {
    beginRevision(NAMED);
    changeDetails({ notes: 'kept through the change' });
    setPendingReplace('IMG-SYN-2');
    takePhoto();
    fake.supersede(NAMED.id, 'Please also check the severity.');
    const blocked = await submitCorrection();
    expect(blocked).toMatchObject({ kind: 'stale', currency: 'superseded' });
    if (blocked.kind !== 'stale' || !blocked.latest) throw new Error('expected the latest request');
    expect(blocked.latest.message).toBe('Please also check the severity.');
    refreshHeld(blocked.latest);
    expect(getReviseDraft()!.heldVersion).toBe(2);
    expect(getReviseDraft()!.details.notes).toBe('kept through the change');
    expect(await submitCorrection()).toEqual({ kind: 'queued', version: 2 });
    expect(payloadOf().correctionVersion).toBe(2);
  });

  test('an applied or vanished request is closed: nothing is queued', async () => {
    beginRevision(NAMED);
    fake.applyRevision(NAMED.id);
    expect(await submitCorrection()).toMatchObject({ kind: 'stale', currency: 'closed' });
    setCorrectionsPort(createFakeCorrections([]).port);
    expect(await submitCorrection()).toEqual({ kind: 'stale', currency: 'closed', latest: null });
  });

  test('the port being unavailable or failing queues nothing and keeps the draft', async () => {
    beginRevision(NAMED);
    setCorrectionsPort({ list: async () => ({ kind: 'unavailable' }), get: async () => ({ kind: 'unavailable' }), subscribe: () => () => undefined });
    expect(await submitCorrection()).toEqual({ kind: 'unavailable' });
    setCorrectionsPort({ list: async () => ({ kind: 'error' }), get: async () => ({ kind: 'error' }), subscribe: () => () => undefined });
    expect(await submitCorrection()).toEqual({ kind: 'error' });
    expect(getReviseDraft()).not.toBeNull();
  });

  test('a release build (unavailable store) queues nothing and keeps the draft', async () => {
        setSubmissionStore(unavailableSubmissionStore);
    beginRevision(NAMED);
    expect(await submitCorrection()).toEqual({ kind: 'unavailable' });
    expect(getReviseDraft()).not.toBeNull();
  });

  test('a double tap queues one revision', async () => {
    beginRevision(NAMED);
    setPendingReplace('IMG-SYN-2');
    takePhoto();
    const [first, second] = await Promise.all([submitCorrection(), submitCorrection()]);
    expect([first.kind, second.kind].sort()).toEqual(['invalid', 'queued']);
    const store = getSubmissionStore();
    expect(store.list()[0].revisions).toHaveLength(2);
  });

  test('nothing to submit without a draft', async () => {
    expect(await submitCorrection()).toEqual({ kind: 'invalid', reason: 'noDraft' });
  });
});

describe('retaking a new photo', () => {
  test('the retake takes the place of the replaced photo and the original stays replaced', async () => {
    beginRevision(NAMED);
    setPendingReplace('IMG-SYN-2');
    const first = takePhoto();
    const n = (nextPhoto += 1);
    fs.stage(`ph_s_${n}.jpg`);
    await revisionPhotoTarget.replace(metaFor(fs, n), revisionPhotoTarget.activeSessionId(), first);
    expect(getReviseDraft()!.replacedBy).toEqual({ 'IMG-SYN-2': `ph_s_${n}` });
    expect(revisionPhotoItems().map(photo => photo.id)).toEqual([`ph_s_${n}`]);
  });

  test('a refused retake re-points nothing', async () => {
    beginRevision(NAMED);
    setPendingReplace('IMG-SYN-2');
    const first = takePhoto();
    await expect(revisionPhotoTarget.replace(metaFor(fs, 900), revisionPhotoTarget.activeSessionId(), 'ph_unknown')).rejects.toThrow();
    expect(getReviseDraft()!.replacedBy).toEqual({ 'IMG-SYN-2': first });
  });
});
