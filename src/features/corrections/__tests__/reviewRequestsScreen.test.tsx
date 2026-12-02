/**
 * @format
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import { createMemorySubmissionStore, setSubmissionStore } from '../../../services/sync/submissionStore';
import { createTestRenderer } from '../../../../test-utils/render';
import { flush, has, press, setLanguage, textOf, texts, wrap } from '../../../../test-utils/correctionsKit';
import { MoreScreen } from '../../more/screens/MoreScreen';
import { setCorrectionsPort, unavailableCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';
import type { FakeCorrections } from '../mock/fakeCorrections';
import { ReviewRequestsScreen } from '../screens/ReviewRequestsScreen';
import { discardRevision } from '../revisionSession';
import { FLOW_ROUTES } from '../../../navigation/routes';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true }),
}));

const t = createTestRenderer();
let fake: FakeCorrections;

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

describe('the list', () => {
  test('it shows every request with its observation, the items asked for, the status chip and the helper sentence', async () => {
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    for (const item of SEED_CORRECTIONS) {
      expect(has(r, `review-row-${item.id}`)).toBe(true);
      expect(texts(r)).toContain(item.observationId);
      expect(textOf(r, `review-row-${item.id}-status`)).toBe('Correction Requested');
      expect(textOf(r, `review-row-${item.id}-helper`)).toBe('Correction needed. Open the request.');
    }
    expect(textOf(r, 'review-row-COR-SYN-1-items')).toBe('Asked for: Retake a clearer image, Confirm symptom details');
    expect(has(r, 'review-sample-banner')).toBe(false); // a port set by a test is not the labelled sample
  });

  test('the labelled sample banner shows while the debug fake is the active port', async () => {
    setCorrectionsPort(null);
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    expect(textOf(r, 'review-sample-banner')).toBe(en.corrections.sampleData);
  });

  test('opening a row navigates to the request details with the id only', async () => {
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    await press(r, 'review-row-COR-SYN-2');
    expect(mockNavigate).toHaveBeenCalledWith('CorrectionDetails', { correctionId: 'COR-SYN-2' });
  });

  test('a withdrawn request is said plainly and offers no helper', async () => {
    fake.withdraw('COR-SYN-1');
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    expect(textOf(r, 'review-row-COR-SYN-1-status')).toBe('Request withdrawn');
    expect(has(r, 'review-row-COR-SYN-1-helper')).toBe(false);
  });

  test('an unknown status is shown as the raw text', async () => {
    setCorrectionsPort(createFakeCorrections([{ ...SEED_CORRECTIONS[0], status: 'Escalated' }]).port);
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    expect(textOf(r, 'review-row-COR-SYN-1-status')).toBe('Escalated');
  });

  test('the list follows a change the service reports', async () => {
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    await ReactTestRenderer.act(async () => {
      fake.withdraw('COR-SYN-3');
    });
    await flush();
    expect(textOf(r, 'review-row-COR-SYN-3-status')).toBe('Request withdrawn');
  });
});

describe('the other states', () => {
  test('unavailable (the release default) says so; it is not an empty list', async () => {
    setCorrectionsPort(unavailableCorrectionsPort);
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    expect(has(r, 'review-unavailable')).toBe(true);
    expect(has(r, 'review-empty')).toBe(false);
    expect(texts(r)).toContain(en.corrections.unavailableTitle);
  });

  test('empty', async () => {
    setCorrectionsPort(createFakeCorrections([]).port);
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    expect(has(r, 'review-empty')).toBe(true);
  });

  test('an error offers a retry that asks again', async () => {
    const list = jest.fn().mockResolvedValueOnce({ kind: 'error' }).mockResolvedValue({ kind: 'empty' });
    setCorrectionsPort({ ...unavailableCorrectionsPort, list });
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    expect(has(r, 'review-error')).toBe(true);
    await press(r, 'review-retry');
    expect(has(r, 'review-empty')).toBe(true);
    expect(list).toHaveBeenCalledTimes(2);
  });

  test('a port that throws is an error, not a crash', async () => {
    setCorrectionsPort({ ...unavailableCorrectionsPort, list: () => Promise.reject(new Error('boom')) });
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    expect(has(r, 'review-error')).toBe(true);
  });
});

describe('the entry and the wording', () => {
  test('More has a Review Requests row that opens the list; the route is registered with a title', async () => {
    const r = await t.render(wrap(<MoreScreen />));
    await press(r, 'more-review-requests');
    expect(mockNavigate).toHaveBeenCalledWith('ReviewRequests');
    expect(FLOW_ROUTES.ReviewRequests).toBe('routes.reviewRequests');
    expect(texts(r)).toContain('Review Requests');
  });

  test('Sinhala shows the Sinhala words; the status never reads Verified in any language', async () => {
    await setLanguage('si');
    const r = await t.render(wrap(<ReviewRequestsScreen />));
    await flush();
    expect(textOf(r, 'review-row-COR-SYN-1-status')).toBe(si.corrections.status.requested);
    for (const language of [en, si]) expect(JSON.stringify(language.corrections)).not.toMatch(/Verified/i);
  });
});
