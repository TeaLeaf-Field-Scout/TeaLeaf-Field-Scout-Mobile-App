/**
 * @format
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import en from '../../../i18n/locales/en.json';
import { createMemorySubmissionStore, setSubmissionStore } from '../../../services/sync/submissionStore';
import { createTestRenderer } from '../../../../test-utils/render';
import { flush, has, press, setLanguage, textOf, wrap } from '../../../../test-utils/correctionsKit';
import { setCorrectionsPort, unavailableCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';
import type { FakeCorrections } from '../mock/fakeCorrections';
import { getReviseDraft } from '../reviseDraft';
import { discardRevision } from '../revisionSession';
import { CorrectionDetailsScreen } from '../screens/CorrectionDetailsScreen';

const mockNavigate = jest.fn();
let mockParams: { correctionId: string } = { correctionId: 'COR-SYN-1' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));

const t = createTestRenderer();
let fake: FakeCorrections;

const show = async (id: string) => {
  mockParams = { correctionId: id };
  const r = await t.render(wrap(<CorrectionDetailsScreen />));
  await flush();
  return r;
};

beforeEach(async () => {
  mockNavigate.mockClear();
  fake = createFakeCorrections();
  setCorrectionsPort(fake.port);
  setSubmissionStore(createMemorySubmissionStore());
  discardRevision();
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  discardRevision();
  setCorrectionsPort(null);
  setSubmissionStore(null);
});

describe('what the screen shows (contract 8.29)', () => {
  test('observation id, request id, revision, version, every selected item and the full message', async () => {
    const r = await show('COR-SYN-1');
    const [named] = SEED_CORRECTIONS;
    expect(textOf(r, 'correction-card')).toContain(named.observationId);
    expect(textOf(r, 'correction-id')).toContain(named.id);
    expect(textOf(r, 'correction-revision')).toContain('1');
    expect(textOf(r, 'correction-version')).toContain('1');
    expect(textOf(r, 'correction-item-0')).toBe('• Retake a clearer image');
    expect(textOf(r, 'correction-item-1')).toBe('• Confirm symptom details');
    expect(textOf(r, 'correction-message')).toBe(named.message);
    expect(textOf(r, 'correction-status')).toBe('Correction Requested');
    expect(textOf(r, 'correction-helper')).toBe('Correction needed. Open the request.');
  });

  test('an item the app does not know is shown exactly as it was written, and the message stays', async () => {
    setCorrectionsPort(createFakeCorrections([{ ...SEED_CORRECTIONS[0], items: ['Check the sky', 'Other'], message: 'Follow the message about the sky.' }]).port);
    const r = await show('COR-SYN-1');
    expect(textOf(r, 'correction-item-0')).toBe('• Check the sky');
    expect(textOf(r, 'correction-item-1')).toBe('• Other');
    expect(textOf(r, 'correction-message')).toBe('Follow the message about the sky.');
  });

  test('a request with no item says so and keeps the message', async () => {
    setCorrectionsPort(createFakeCorrections([{ ...SEED_CORRECTIONS[0], items: [] }]).port);
    const r = await show('COR-SYN-1');
    expect(has(r, 'correction-no-items')).toBe(true);
    expect(has(r, 'correction-message')).toBe(true);
  });

  test('a division request shows the read-only explanation and no way to change the division', async () => {
    const r = await show('COR-SYN-2');
    expect(textOf(r, 'correction-division-note')).toContain('The Division is set by a Supervisor or Administrator.');
    expect(has(r, 'correction-division-select')).toBe(false);
  });

  test('a request without a division item has no division note', async () => {
    const r = await show('COR-SYN-1');
    expect(has(r, 'correction-division-note')).toBe(false);
  });
});

describe('opening the revision', () => {
  test('Revise observation starts the revision copy and opens the revise screen', async () => {
    const r = await show('COR-SYN-1');
    expect(textOf(r, 'correction-revise')).toBe('Revise observation');
    await press(r, 'correction-revise');
    expect(getReviseDraft()?.correctionId).toBe('COR-SYN-1');
    expect(mockNavigate).toHaveBeenCalledWith('ReviseObservation', { correctionId: 'COR-SYN-1' });
  });

  test('with a draft already running the button says Continue and keeps the draft', async () => {
    let r = await show('COR-SYN-1');
    await press(r, 'correction-revise');
    await t.unmountAll();
    r = await show('COR-SYN-1');
    expect(textOf(r, 'correction-revise')).toBe('Continue revision');
  });

  test('a withdrawn request offers no way to revise', async () => {
    fake.withdraw('COR-SYN-1');
    const r = await show('COR-SYN-1');
    expect(textOf(r, 'correction-status')).toBe('Request withdrawn');
    expect(has(r, 'correction-revise')).toBe(false);
  });
});

describe('other states', () => {
  test('an unknown id is "not found"', async () => {
    const r = await show('COR-NOPE');
    expect(has(r, 'correction-not-found')).toBe(true);
  });

  test('unavailable (release default)', async () => {
    setCorrectionsPort(unavailableCorrectionsPort);
    const r = await show('COR-SYN-1');
    expect(has(r, 'correction-unavailable')).toBe(true);
  });

  test('an error offers a retry', async () => {
    const get = jest.fn().mockResolvedValueOnce({ kind: 'error' }).mockResolvedValue({ kind: 'found', correction: SEED_CORRECTIONS[0] });
    setCorrectionsPort({ ...unavailableCorrectionsPort, get });
    const r = await show('COR-SYN-1');
    expect(has(r, 'correction-error')).toBe(true);
    await press(r, 'correction-retry');
    expect(has(r, 'correction-card')).toBe(true);
  });

  test('a change the service reports updates the shown request', async () => {
    const r = await show('COR-SYN-1');
    await ReactTestRenderer.act(async () => {
      fake.supersede('COR-SYN-1', 'Changed instruction.');
    });
    await flush();
    expect(textOf(r, 'correction-message')).toBe('Changed instruction.');
    expect(textOf(r, 'correction-version')).toContain('2');
  });

  test('the wording never says Verified', async () => {
    expect(JSON.stringify(en.corrections)).not.toMatch(/Verified/i);
  });
});
