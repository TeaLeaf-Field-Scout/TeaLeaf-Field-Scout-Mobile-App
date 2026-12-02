/**
 * @format
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { createMemorySubmissionStore, getSubmissionStore, setSubmissionStore } from '../../../services/sync/submissionStore';
import { resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import { FakeCameraFs } from '../../../../test-utils/fakeCameraFs';
import { metaFor } from '../../../../test-utils/sessionFixtures';
import { createTestRenderer } from '../../../../test-utils/render';
import { flush, has, press, setLanguage, textOf, wrap } from '../../../../test-utils/correctionsKit';
import { revisionPhotoItems, revisionPhotoTarget } from '../../observations/camera/revisionPhotos';
import { setCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';
import { getReviseDraft, keptOriginals } from '../reviseDraft';
import { beginRevision, discardRevision } from '../revisionSession';
import { ReviseObservationScreen } from '../screens/ReviseObservationScreen';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
const nodeFs = require('fs');
const nodePath = require('path');

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
let mockParams: { correctionId: string } = { correctionId: 'COR-SYN-1' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));

const t = createTestRenderer();
const [NAMED, , OTHER] = SEED_CORRECTIONS;
let fs: FakeCameraFs;
let n = 200;

const open = async (correction = NAMED) => {
  mockParams = { correctionId: correction.id };
  beginRevision(correction);
  const r = await t.render(wrap(<ReviseObservationScreen />));
  await flush();
  return r;
};
/** Takes a photo through the camera delivery path, as the camera route does. */
const take = async () => {
  n += 1;
  fs.stage(`ph_s_${n}.jpg`);
  await ReactTestRenderer.act(async () => {
    revisionPhotoTarget.deliver(metaFor(fs, n), revisionPhotoTarget.activeSessionId());
  });
  await flush();
  return `ph_s_${n}`;
};

beforeEach(async () => {
  mockGoBack.mockClear();
  mockNavigate.mockClear();
  fs = new FakeCameraFs();
  setCorrectionsPort(createFakeCorrections().port);
  setSubmissionStore(createMemorySubmissionStore());
  resetPhotoMetadataStoreForTests();
  discardRevision();
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  discardRevision();
  setCorrectionsPort(null);
  setSubmissionStore(null);
});

describe('a request that names its images (contract 8.16, 8.17)', () => {
  test('Replace is offered on the named image only; no Remove, no Add', async () => {
    const r = await open(NAMED);
    expect(has(r, 'revise-photo-IMG-SYN-2-replace')).toBe(true);
    expect(has(r, 'revise-photo-IMG-SYN-2-flagged')).toBe(true);
    for (const id of ['IMG-SYN-1', 'IMG-SYN-3', 'IMG-SYN-4', 'IMG-SYN-5']) {
      expect(has(r, `revise-photo-${id}-replace`)).toBe(false);
      expect(has(r, `revise-photo-${id}-remove`)).toBe(false);
    }
    expect(has(r, 'revise-photo-IMG-SYN-2-remove')).toBe(false);
    expect(has(r, 'revise-add-photo')).toBe(false);
    expect(has(r, 'revise-photos-named')).toBe(true);
  });

  test('Replace marks the original pending and opens the revision camera', async () => {
    const r = await open(NAMED);
    await press(r, 'revise-photo-IMG-SYN-2-replace');
    expect(getReviseDraft()!.pendingReplace).toBe('IMG-SYN-2');
    expect(mockNavigate).toHaveBeenCalledWith('Camera', { mode: 'normal', forRevision: true });
  });

  test('after a photo is delivered the original shows as replaced; Retake opens the camera for that new photo', async () => {
    const r = await open(NAMED);
    await press(r, 'revise-photo-IMG-SYN-2-replace');
    const id = await take();
    expect(textOf(r, 'revise-photo-IMG-SYN-2-state')).toBe('Replaced by a new photo');
    expect(has(r, 'revise-photo-IMG-SYN-2-replace')).toBe(false);
    expect(keptOriginals(getReviseDraft()!)).toHaveLength(4);
    expect(textOf(r, 'revise-photo-counter')).toMatch(/5/); // 4 originals + 1 new
    await press(r, 'revise-photo-IMG-SYN-2-retake');
    expect(mockNavigate).toHaveBeenLastCalledWith('Camera', { mode: 'normal', forRevision: true, retakePhotoId: id });
  });

  test('"Keep the original instead" asks first, then removes the new photo and keeps the original', async () => {
    const r = await open(NAMED);
    await press(r, 'revise-photo-IMG-SYN-2-replace');
    await take();
    await press(r, 'revise-photo-IMG-SYN-2-undo');
    expect(revisionPhotoItems()).toHaveLength(1); // the dialog asks first
    await press(r, 'remove-photo-dialog-confirm');
    expect(getReviseDraft()!.replacedBy).toEqual({});
    expect(has(r, 'revise-photo-IMG-SYN-2-replace')).toBe(true);
  });

  test('submitting queues the new photo file with the original it replaces, and not the replaced original', async () => {
    const r = await open(NAMED);
    await press(r, 'revise-photo-IMG-SYN-2-replace');
    const id = await take();
    await press(r, 'revise-submit');
    const payload = getSubmissionStore().list()[0].revisions[1].payload as { photos: { id: string; replaces: string | null }[]; keptPhotoIds: string[] };
    expect(payload.photos).toMatchObject([{ id, replaces: 'IMG-SYN-2' }]);
    expect(payload.keptPhotoIds).not.toContain('IMG-SYN-2');
    expect(mockGoBack).toHaveBeenCalled();
  });
});

describe('a request with only the options: the whole set (contract 8.11)', () => {
  test('leave an original out (after asking), take it back, add and remove a new photo', async () => {
    const r = await open(OTHER); // 6 originals
    await press(r, 'revise-photo-IMG-SYN-1-remove');
    expect(getReviseDraft()!.removed).toEqual([]); // the dialog asks first
    await press(r, 'remove-photo-dialog-confirm');
    expect(getReviseDraft()!.removed).toEqual(['IMG-SYN-1']);
    expect(textOf(r, 'revise-photo-IMG-SYN-1-state')).toBe('Left out of this revision');
    await press(r, 'revise-photo-IMG-SYN-1-keep');
    expect(getReviseDraft()!.removed).toEqual([]);
    await press(r, 'revise-add-photo');
    expect(mockNavigate).toHaveBeenLastCalledWith('Camera', { mode: 'normal', forRevision: true });
    expect(getReviseDraft()!.pendingReplace).toBeNull();
    await take();
    expect(has(r, 'revise-new-photo-0')).toBe(true);
    await press(r, 'revise-new-photo-0-remove');
    await press(r, 'remove-photo-dialog-confirm');
    expect(revisionPhotoItems()).toHaveLength(0);
  });

  test('leaving too many out blocks the submission with the photo count; one new photo makes it valid', async () => {
    const r = await open(OTHER);
    for (const id of ['IMG-SYN-1', 'IMG-SYN-2']) {
      await press(r, `revise-photo-${id}-remove`);
      await press(r, 'remove-photo-dialog-confirm');
    }
    expect(has(r, 'revise-fix')).toBe(true);
    expect(r.root.findByProps({ testID: 'revise-submit' }).props.disabled).toBe(true);
    await press(r, 'revise-submit');
    expect(getSubmissionStore().list()).toEqual([]);
    await take();
    expect(has(r, 'revise-fix')).toBe(false); // 4 kept + 1 new = 5
    await press(r, 'revise-submit');
    expect(getSubmissionStore().list()).toHaveLength(1);
  });

  test('the maximum stops Add and says why', async () => {
    const r = await open(OTHER); // 6 originals, room for 4
    for (let i = 0; i < 4; i++) await take();
    expect(r.root.findByProps({ testID: 'revise-add-photo' }).props.disabled).toBe(true);
    expect(has(r, 'revise-photos-max')).toBe(true);
    expect(() => revisionPhotoTarget.deliver(metaFor(fs, 999), revisionPhotoTarget.activeSessionId())).toThrow(/limitReached/);
  });

  test('a full set can still swap an original for a new photo (the replaced original frees its place)', async () => {
    const r = await open(OTHER);
    for (let i = 0; i < 4; i++) await take();
    await press(r, 'revise-photo-IMG-SYN-1-replace');
    expect(getReviseDraft()!.pendingReplace).toBe('IMG-SYN-1');
    await take(); // the 5th new photo is allowed: IMG-SYN-1 is being replaced
    expect(getReviseDraft()!.replacedBy['IMG-SYN-1']).toBeDefined();
    expect(textOf(r, 'revise-photo-counter')).toMatch(/10/);
  });
});

describe('the camera route', () => {
  test('the section opens the camera with forRevision, and the route hands the revision target to the camera (source check)', () => {
    const root = nodePath.join(__dirname, '..', '..', '..');
    const section = nodeFs.readFileSync(nodePath.join(root, 'features', 'corrections', 'components', 'RevisionPhotosSection.tsx'), 'utf8');
    expect(section).toMatch(/navigation\.navigate\('Camera', \{ mode: 'normal', forRevision: true,/);
    const route = nodeFs.readFileSync(nodePath.join(root, 'features', 'observations', 'camera', 'CameraRoute.tsx'), 'utf8');
    expect(route).toMatch(/target: forRevision \? revisionPhotoTarget/);
    expect(route).toMatch(/onDelivered: retaking \|\| forRevision \? goBack : undefined/);
  });
});
