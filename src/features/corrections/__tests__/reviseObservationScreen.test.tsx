/**
 * @format
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { createMemorySubmissionStore, getSubmissionStore, setSubmissionStore } from '../../../services/sync/submissionStore';
import { resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import { createTestRenderer } from '../../../../test-utils/render';
import { flush, has, press, setLanguage, textOf, texts, wrap } from '../../../../test-utils/correctionsKit';
import { setCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';
import type { FakeCorrections } from '../mock/fakeCorrections';
import { changeDetails, getReviseDraft } from '../reviseDraft';
import { beginRevision, discardRevision } from '../revisionSession';
import { ReviseObservationScreen } from '../screens/ReviseObservationScreen';

const mockGoBack = jest.fn();
let mockParams: { correctionId: string } = { correctionId: 'COR-SYN-1' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack, canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));

const t = createTestRenderer();
let fake: FakeCorrections;
const [NAMED, DIVISION, OTHER] = SEED_CORRECTIONS;

const open = async (correction = NAMED) => {
  mockParams = { correctionId: correction.id };
  beginRevision(correction);
  const r = await t.render(wrap(<ReviseObservationScreen />));
  await flush();
  return r;
};
const type = async (r: ReactTestRenderer.ReactTestRenderer, id: string, value: string) => {
  const field = r.root.findAll(node => node.props.testID === id && typeof node.props.onChangeText === 'function')[0];
  await ReactTestRenderer.act(async () => {
    field.props.onChangeText(value);
  });
  await flush();
};

beforeEach(async () => {
  mockGoBack.mockClear();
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

describe('what is shown and what can be edited', () => {
  test('the memory-only warning, the request recap, the division (read only) and the form are shown', async () => {
    const r = await open();
    expect(textOf(r, 'revise-memory-only')).toContain('Not saved if the app closes');
    expect(textOf(r, 'revise-item-0')).toBe('• Retake a clearer image');
    expect(textOf(r, 'revise-message')).toBe(NAMED.message);
    expect(textOf(r, 'revise-division')).toContain(NAMED.submitted.division);
    expect(has(r, 'revise-form')).toBe(true);
  });

  test('a photos-and-symptoms request edits symptoms and notes only; the issue and severity are read-only text', async () => {
    const r = await open();
    expect(has(r, 'revise-form-notes')).toBe(true);
    expect(has(r, 'revise-form-symptoms')).toBe(true);
    expect(has(r, 'revise-form-suspectedIssue')).toBe(false);
    expect(has(r, 'revise-form-severity')).toBe(false);
    expect(has(r, 'revise-form-more')).toBe(false); // the subset is inline: no fold hides the notes
    expect(has(r, 'revise-form-provisional')).toBe(false);
    expect(has(r, 'revise-readonly')).toBe(true);
    expect(has(r, 'revise-readonly-row-suspectedIssue')).toBe(true);
    expect(has(r, 'revise-readonly-row-notes')).toBe(false); // notes are editable, so not in the read-only list
  });

  test('"Other" opens the issue and severity', async () => {
    const r = await open(OTHER);
    expect(has(r, 'revise-form-suspectedIssue')).toBe(true);
    expect(has(r, 'revise-form-severity')).toBe(true);
    expect(has(r, 'revise-form-affectedArea')).toBe(false);
  });

  test('typing in the notes changes the draft copy only; the submitted values stay', async () => {
    const r = await open();
    await type(r, 'revise-form-notes', 'a new note');
    expect(getReviseDraft()!.details.notes).toBe('a new note');
    expect(getReviseDraft()!.original.details.notes).toBe(NAMED.submitted.details.notes);
    expect(textOf(r, 'revise-changes-text')).toBe('Changed: Additional Notes') // the label stays "Additional Notes" (ruling 7);
  });

  test('nothing changed is said, and submitting unchanged is allowed (symptoms may be confirmed as they are)', async () => {
    const r = await open();
    expect(textOf(r, 'revise-changes-text')).toContain('No values changed');
    expect(r.root.findByProps({ testID: 'revise-submit' }).props.disabled).toBeFalsy();
  });

  test('there is no way to select or change the division on this screen', async () => {
    const r = await open();
    expect(r.root.findAll(node => typeof node.props.testID === 'string' && /division/i.test(node.props.testID) && typeof node.props.onPress === 'function')).toHaveLength(0);
    expect(r.root.findAll(node => typeof node.props.testID === 'string' && /division/i.test(node.props.testID) && typeof node.props.onChangeText === 'function')).toHaveLength(0);
  });
});

describe('Submit Corrected Observation', () => {
  test('it queues the revision, links it to the request and goes back to the request', async () => {
    const r = await open();
    await type(r, 'revise-form-notes', 'ready');
    await press(r, 'revise-submit');
    expect(mockGoBack).toHaveBeenCalled();
    const [submission] = getSubmissionStore().list();
    expect(submission.revisions.map(revision => revision.version)).toEqual([1, 2]);
    expect((submission.revisions[1].payload as { correctionId: string }).correctionId).toBe(NAMED.id);
    expect(getReviseDraft()).toBeNull();
  });

  test('a division-only request: the explanation shows and the button is off; nothing is queued', async () => {
    const r = await open(DIVISION);
    expect(textOf(r, 'revise-division-only')).toContain('The Division is set by a Supervisor or Administrator');
    expect(r.root.findByProps({ testID: 'revise-submit' }).props.disabled).toBe(true);
    await press(r, 'revise-submit');
    expect(getSubmissionStore().list()).toEqual([]);
  });

  test('a division request with another item allows submission with the division unchanged', async () => {
    const mixed = { ...DIVISION, id: 'COR-SYN-4', observationId: 'OBS-SYN-4', items: ['Correct division', 'Confirm symptom details'] };
    setCorrectionsPort(createFakeCorrections([mixed]).port);
    const r = await open(mixed);
    expect(has(r, 'revise-division-note')).toBe(true);
    expect(has(r, 'revise-division-only')).toBe(false);
    await press(r, 'revise-submit');
    expect(mockGoBack).toHaveBeenCalled();
    expect((getSubmissionStore().list()[0].revisions[1].payload as { division: string }).division).toBe(mixed.submitted.division);
  });

  test('a problem in a field the worker can edit blocks the button and says what to fix', async () => {
    const r = await open(OTHER);
    await ReactTestRenderer.act(async () => {
      changeDetails({ suspectedIssue: 'OTHER', suspectedIssueOther: '' });
    });
    await flush();
    expect(r.root.findByProps({ testID: 'revise-submit' }).props.disabled).toBe(true);
    expect(has(r, 'revise-fix')).toBe(true);
  });

  test('a problem in a value this request does not open does not block the worker', async () => {
    const odd = { ...NAMED, submitted: { ...NAMED.submitted, details: { ...NAMED.submitted.details, suspectedIssue: null } } };
    setCorrectionsPort(createFakeCorrections([odd]).port);
    const r = await open(odd);
    expect(has(r, 'revise-fix')).toBe(false);
    expect(r.root.findByProps({ testID: 'revise-submit' }).props.disabled).toBeFalsy();
  });

  test('the photo counter reads the whole resulting set', async () => {
    const r = await open();
    expect(textOf(r, 'revise-photo-counter')).toMatch(/5/);
  });

  test('a request opened with no draft says so and goes back', async () => {
    mockParams = { correctionId: 'COR-SYN-1' };
    const r = await t.render(wrap(<ReviseObservationScreen />));
    await flush();
    expect(has(r, 'revise-no-draft')).toBe(true);
    await press(r, 'revise-to-request');
    expect(mockGoBack).toHaveBeenCalled();
  });
});

describe('the wording', () => {
  test('the screen never says Verified, in any language', async () => {
    for (const language of ['en', 'si', 'ta'] as const) {
      await setLanguage(language);
      const r = await open();
      expect(texts(r).join(' ')).not.toMatch(/verified/i);
      await t.unmountAll();
      discardRevision();
    }
  });
});
