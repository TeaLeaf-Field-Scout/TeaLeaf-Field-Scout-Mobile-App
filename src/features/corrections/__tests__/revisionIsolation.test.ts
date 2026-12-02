// The device files are replaced by the in-memory fake: the autosave needs them to save at all.
const mockFs: { current: unknown } = { current: null };
jest.mock('../../../services/camera/loadCameraFs', () => ({ loadCameraFs: () => ({ ok: true, value: mockFs.current }) }));
jest.mock('react-native-keychain', () => jest.requireActual('../../../../test-utils/fakeKeychain').keychainModule);

import { resetPhotoMetadataStoreForTests, setPhotoMetadata } from '../../../services/camera/photoMetadataStore';
import { setDraftStores } from '../../../services/drafts/draftStoreHolder';
import { unavailableDraftStore, unavailablePhotoStore } from '../../../services/drafts/draftStoreHolder';
import { setPersistenceEnabled } from '../../../services/drafts/persistenceFlag';
import { createMemorySubmissionStore, getSubmissionStore, setSubmissionStore } from '../../../services/sync/submissionStore';
import { FakeCameraFs } from '../../../../test-utils/fakeCameraFs';
import { metaFor } from '../../../../test-utils/sessionFixtures';
import { getDraftAutosave, startDraftAutosave, stopDraftAutosaveForTests } from '../../observations/capture/draftPersistence';
import { discardCaptureSession, dispatchCapture, startCaptureSession } from '../../observations/capture/useCaptureSession';
import { revisionPhotoTarget } from '../../observations/camera/revisionPhotos';
import { startTaskPhotos, taskPhotoTarget } from '../../observations/camera/taskPhotos';
import { setCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';
import { changeDetails, setPendingReplace } from '../reviseDraft';
import { beginRevision, discardRevision } from '../revisionSession';
import { submitCorrection } from '../submitCorrection';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
const nodeFs = require('fs');
const nodePath = require('path');

/**
 * Batch 8: the draft autosave listens to the OBSERVATION capture session ONLY. The Task photos and the revision (its draft, its
 * photos, its queued submission) are other instances and must never produce a saved draft or a status change.
 */
const save = jest.fn(async () => ({ kind: 'saved' as const }));
let fs: FakeCameraFs;

beforeEach(() => {
  fs = new FakeCameraFs();
  mockFs.current = fs;
  resetPhotoMetadataStoreForTests();
  save.mockClear();
  setPersistenceEnabled(true);
  setDraftStores({ drafts: { ...unavailableDraftStore, save } as never, photos: unavailablePhotoStore });
  setSubmissionStore(createMemorySubmissionStore());
  setCorrectionsPort(createFakeCorrections().port);
  stopDraftAutosaveForTests();
  discardCaptureSession();
  discardRevision();
});
afterEach(() => {
  stopDraftAutosaveForTests();
  discardCaptureSession();
  discardRevision();
  setPersistenceEnabled(false);
  setDraftStores(null);
  setSubmissionStore(null);
  setCorrectionsPort(null);
});

const settle = async () => {
  await getDraftAutosave()?.flush();
  for (let i = 0; i < 10; i++) await new Promise<void>(resolve => setTimeout(resolve, 0));
};

describe('the autosave and the revision are separate', () => {
  test('positive control: a photo in the observation session IS saved by the same autosave', async () => {
    startDraftAutosave();
    startCaptureSession('ASG-SYN-1');
    const meta = metaFor(fs, 1);
    fs.stage('ph_s_1.jpg');
    setPhotoMetadata(meta);
    dispatchCapture({ type: 'photoAdded', photo: { id: meta.id, uri: meta.uri }, now: Date.now() });
    await settle();
    expect(save).toHaveBeenCalled();
  });

  test('nothing the revision or the Task photos do reaches the draft store or the save status', async () => {
    const autosave = startDraftAutosave();
    const statusBefore = JSON.stringify(autosave.status());
    // Task photos
    startTaskPhotos(10);
    fs.stage('ph_s_20.jpg');
    taskPhotoTarget.deliver(metaFor(fs, 20), taskPhotoTarget.activeSessionId());
    // The revision: draft, edits, new photo, submit
    const [named] = SEED_CORRECTIONS;
    beginRevision(named);
    changeDetails({ notes: 'revision note' });
    setPendingReplace('IMG-SYN-2');
    fs.stage('ph_s_21.jpg');
    revisionPhotoTarget.deliver(metaFor(fs, 21), revisionPhotoTarget.activeSessionId());
    expect(await submitCorrection()).toMatchObject({ kind: 'queued' });
    expect(getSubmissionStore().list()).toHaveLength(1);
    discardRevision();
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(JSON.stringify(autosave.status())).toBe(statusBefore);
  });

  test('source: the autosave modules never import the Task, revision or corrections code', () => {
    const base = nodePath.join(__dirname, '..', '..', 'observations', 'capture');
    for (const file of ['draftAutosave.ts', 'draftPersistence.ts', 'draftSessionCodec.ts', 'resumeDraft.ts']) {
      const code = nodeFs.readFileSync(nodePath.join(base, file), 'utf8');
      expect({ file, hit: /taskPhotos|revisionPhotos|reviseDraft|features\/corrections|taskDraft/.test(code) }).toEqual({ file, hit: false });
    }
    const persistence = nodeFs.readFileSync(nodePath.join(base, 'draftPersistence.ts'), 'utf8');
    expect(persistence).toMatch(/subscribe: subscribeCaptureState/);
    expect(persistence).toMatch(/getState: getCaptureState/);
  });
});
