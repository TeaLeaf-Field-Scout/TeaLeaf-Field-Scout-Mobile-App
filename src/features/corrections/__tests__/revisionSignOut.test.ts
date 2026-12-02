import { createMemorySubmissionStore, getSubmissionStore, setSubmissionStore } from '../../../services/sync/submissionStore';
import { resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import { FakeCameraFs } from '../../../../test-utils/fakeCameraFs';
import { metaFor } from '../../../../test-utils/sessionFixtures';
import { revisionPhotoItems, revisionPhotoTarget } from '../../observations/camera/revisionPhotos';
import { discardLocalWork } from '../../sync/localWork';
import { setCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';
import { getReviseDraft, hasReviseDraft, setPendingReplace } from '../reviseDraft';
import { beginRevision, discardRevision } from '../revisionSession';
import { submitCorrection } from '../submitCorrection';

beforeEach(() => {
  setCorrectionsPort(createFakeCorrections().port);
  setSubmissionStore(createMemorySubmissionStore());
  resetPhotoMetadataStoreForTests();
  discardRevision();
});
afterEach(() => {
  discardRevision();
  setCorrectionsPort(null);
  setSubmissionStore(null);
});

describe('sign-out throws the revision away with the rest of the local work', () => {
  test('a revision in progress (draft and new photos) is discarded', () => {
    const fs = new FakeCameraFs();
    beginRevision(SEED_CORRECTIONS[0]);
    setPendingReplace('IMG-SYN-2');
    fs.stage('ph_s_31.jpg');
    revisionPhotoTarget.deliver(metaFor(fs, 31), revisionPhotoTarget.activeSessionId());
    expect(hasReviseDraft()).toBe(true);
    expect(revisionPhotoItems()).toHaveLength(1);
    discardLocalWork();
    expect(hasReviseDraft()).toBe(false);
    expect(revisionPhotoItems()).toEqual([]);
  });

  test('a queued revision is forgotten with the queue', async () => {
    const fs = new FakeCameraFs();
    beginRevision(SEED_CORRECTIONS[0]);
    setPendingReplace('IMG-SYN-2');
    fs.stage('ph_s_32.jpg');
    revisionPhotoTarget.deliver(metaFor(fs, 32), revisionPhotoTarget.activeSessionId());
    expect((await submitCorrection()).kind).toBe('queued');
    expect(getSubmissionStore().list()).toHaveLength(1);
    discardLocalWork();
    expect(getSubmissionStore().list()).toEqual([]);
    expect(getReviseDraft()).toBeNull();
  });
});
