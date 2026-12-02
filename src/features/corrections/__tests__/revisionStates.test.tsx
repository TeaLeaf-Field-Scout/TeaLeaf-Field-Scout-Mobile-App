/**
 * @format
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import en from '../../../i18n/locales/en.json';
import { createMemorySubmissionStore, getSubmissionStore, setSubmissionStore } from '../../../services/sync/submissionStore';
import { resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import { FakeCameraFs } from '../../../../test-utils/fakeCameraFs';
import { metaFor } from '../../../../test-utils/sessionFixtures';
import { createTestRenderer } from '../../../../test-utils/render';
import { flush, has, press, setLanguage, textOf, texts, wrap } from '../../../../test-utils/correctionsKit';
import { revisionPhotoItems, revisionPhotoTarget } from '../../observations/camera/revisionPhotos';
import { SyncCenterScreen } from '../../sync/screens/SyncCenterScreen';
import { setCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';
import type { FakeCorrections } from '../mock/fakeCorrections';
import { changeDetails, getReviseDraft } from '../reviseDraft';
import { beginRevision, discardRevision } from '../revisionSession';
import { CorrectionDetailsScreen } from '../screens/CorrectionDetailsScreen';
import { ReviewRequestsScreen } from '../screens/ReviewRequestsScreen';
import { ReviseObservationScreen } from '../screens/ReviseObservationScreen';
import { setPendingReplace } from '../reviseDraft';

const mockGoBack = jest.fn();
let mockParams: { correctionId: string } = { correctionId: 'COR-SYN-1' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack, canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));

const t = createTestRenderer();
const [NAMED] = SEED_CORRECTIONS;
let fake: FakeCorrections;
let fs: FakeCameraFs;
let n = 400;

const take = async () => {
  n += 1;
  fs.stage(`ph_s_${n}.jpg`);
  await ReactTestRenderer.act(async () => {
    revisionPhotoTarget.deliver(metaFor(fs, n), revisionPhotoTarget.activeSessionId());
  });
  await flush();
  return `ph_s_${n}`;
};
const show = async (element: React.ReactElement, id = NAMED.id) => {
  mockParams = { correctionId: id };
  const r = await t.render(wrap(element));
  await flush();
  return r;
};
/** A revision with a typed note and a replaced photo, as a worker would have mid-edit. */
const midEdit = async () => {
  beginRevision(NAMED);
  changeDetails({ notes: 'typed before the change' });
  setPendingReplace('IMG-SYN-2');
  return take();
};
const change = async (action: () => void) => {
  await ReactTestRenderer.act(async () => {
    action();
  });
  await flush();
};

beforeEach(async () => {
  mockGoBack.mockClear();
  fs = new FakeCameraFs();
  fake = createFakeCorrections();
  setCorrectionsPort(fake.port);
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

describe('the request is withdrawn while the worker edits (contract 8.23)', () => {
  test('the revise screen says so at once, blocks the button, and KEEPS the draft and the photo', async () => {
    const id = await midEdit();
    const r = await show(<ReviseObservationScreen />);
    expect(has(r, 'revise-stale')).toBe(false);
    await change(() => fake.withdraw(NAMED.id));
    expect(textOf(r, 'revise-stale')).toContain('This request was withdrawn');
    expect(r.root.findByProps({ testID: 'revise-submit' }).props.disabled).toBe(true);
    expect(has(r, 'revise-use-updated')).toBe(false); // a withdrawn request has no updated version
    await press(r, 'revise-submit');
    expect(getSubmissionStore().list()).toEqual([]);
    expect(getReviseDraft()!.details.notes).toBe('typed before the change');
    expect(revisionPhotoItems().map(photo => photo.id)).toEqual([id]);
  });

  test('the request details say the same and offer no revision button; the draft is still there', async () => {
    await midEdit();
    const r = await show(<CorrectionDetailsScreen />);
    await change(() => fake.withdraw(NAMED.id));
    expect(textOf(r, 'correction-stale')).toContain('This request was withdrawn');
    expect(has(r, 'correction-revise')).toBe(false);
    expect(getReviseDraft()).not.toBeNull();
  });
});

describe('the request is replaced by a new one (version up)', () => {
  test('the revise screen shows the new message, blocks, and after "Use the updated request" the SAME draft is submitted against the new version', async () => {
    const id = await midEdit();
    const r = await show(<ReviseObservationScreen />);
    await change(() => fake.supersede(NAMED.id, 'Please also confirm the severity.'));
    expect(textOf(r, 'revise-stale')).toContain('This request changed');
    expect(textOf(r, 'revise-message')).toBe('Please also confirm the severity.'); // the details are refreshed
    expect(r.root.findByProps({ testID: 'revise-submit' }).props.disabled).toBe(true);
    await press(r, 'revise-use-updated');
    expect(has(r, 'revise-stale')).toBe(false);
    expect(getReviseDraft()!.heldVersion).toBe(2);
    expect(getReviseDraft()!.details.notes).toBe('typed before the change');
    expect(revisionPhotoItems().map(photo => photo.id)).toEqual([id]);
    await press(r, 'revise-submit');
    expect(mockGoBack).toHaveBeenCalled();
    const payload = getSubmissionStore().list()[0].revisions[1].payload as { correctionVersion: number };
    expect(payload.correctionVersion).toBe(2);
  });

  test('the request details show the change and the same "Use the updated request" action', async () => {
    await midEdit();
    const r = await show(<CorrectionDetailsScreen />);
    await change(() => fake.supersede(NAMED.id));
    expect(textOf(r, 'correction-stale')).toContain('This request changed');
    expect(textOf(r, 'correction-revise')).toBe('Continue revision');
    await press(r, 'correction-use-updated');
    expect(has(r, 'correction-stale')).toBe(false);
    expect(getReviseDraft()!.heldVersion).toBe(2);
  });

  test('a superseded request refuses a stale submit made before the screen noticed (the re-fetch at the tap)', async () => {
    await midEdit();
    const r = await show(<ReviseObservationScreen />);
    // The service changes the request but the screen is not told: only the tap-time re-fetch can see it.
    const real = fake.port.get;
    fake.port.get = async id => {
      const found = await real(id);
      return found.kind === 'found' ? { kind: 'found', correction: { ...found.correction, correctionVersion: 9 } } : found;
    };
    setCorrectionsPort(fake.port);
    await press(r, 'revise-submit');
    expect(getSubmissionStore().list()).toEqual([]);
    expect(getReviseDraft()).not.toBeNull();
  });
});

describe('"Revision Submitted" and the applied state (contract 8.20)', () => {
  const submitOne = async () => {
    await midEdit();
    const r = await show(<ReviseObservationScreen />);
    await press(r, 'revise-submit');
    await t.unmountAll();
  };

  test('after submitting, the request reads "Revision Submitted", is not effective, and offers no second revision', async () => {
    await submitOne();
    const r = await show(<CorrectionDetailsScreen />);
    expect(textOf(r, 'correction-status')).toBe('Revision Submitted');
    expect(textOf(r, 'correction-answered')).toContain('has not been approved');
    expect(has(r, 'correction-revise')).toBe(false);
    expect(has(r, 'correction-helper')).toBe(false);
  });

  test('the fake RevisionApplied changes it to the 9.6 sentence, which differs from the pending wording', async () => {
    await submitOne();
    const r = await show(<CorrectionDetailsScreen />);
    await change(() => fake.applyRevision(NAMED.id));
    expect(textOf(r, 'correction-status')).toBe('A reviewer is checking it.');
    expect(textOf(r, 'correction-status')).not.toBe(en.corrections.status.submitted);
    expect(textOf(r, 'correction-answered')).toContain('was applied');
  });

  test('the list shows both states and never "Verified"', async () => {
    await submitOne();
    const r = await show(<ReviewRequestsScreen />);
    expect(textOf(r, `review-row-${NAMED.id}-status`)).toBe('Revision Submitted');
    await change(() => fake.applyRevision(NAMED.id));
    expect(textOf(r, `review-row-${NAMED.id}-status`)).toBe('A reviewer is checking it.');
    expect(texts(r).join(' ')).not.toMatch(/verified|approved by/i);
  });

  test('Sync Center lists the queued revision as a Revision Submitted, not a verified one', async () => {
    await submitOne();
    const r = await show(<SyncCenterScreen />);
    expect(textOf(r, 'sync-phone-row-0')).toContain('Revision Submitted');
    expect(texts(r).join(' ')).not.toMatch(/verified/i);
  });

  test('the submitted revision keeps the earlier revision untouched in the queue (immutable history)', async () => {
    await submitOne();
    const [submission] = getSubmissionStore().list();
    expect(submission.revisions[0]).toMatchObject({ version: 1, status: 'uploaded' });
    expect(Object.isFrozen(submission.revisions[0])).toBe(true);
    expect(Object.isFrozen(submission.revisions[1])).toBe(true);
  });
});
