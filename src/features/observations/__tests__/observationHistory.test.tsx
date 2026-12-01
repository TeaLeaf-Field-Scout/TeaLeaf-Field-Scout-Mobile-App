/**
 * @format
 *
 * F2.3: the Observation History screen. It is rendered with repositories the test
 * controls (never the real sources) and with navigation mocked, so the tests also
 * prove that nothing here navigates anywhere.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { useAppStore } from '../../../store';
import { ObservationHistoryScreen } from '../screens/ObservationHistoryScreen';
import { setObservationRepositories } from '../repositories';
import type { ObservationHistoryRepository } from '../repositories';
import { createSampleObservationRepositories } from '../mock/sampleObservations';
import type { ObservationListResult, ObservationSummary } from '../types';
import { createTestRenderer, hostElements } from '../../../../test-utils/render';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const REC_A: ObservationSummary = {
  id: 'rec-a',
  title: 'Record A',
  meta: 'Meta A',
  statusLabel: 'Upload text A',
  reviewLabel: 'Review text A',
  photoCount: 3,
};
const REC_B: ObservationSummary = { id: 'rec-b', title: 'Record B' };

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const history = (list: () => Promise<ObservationListResult<ObservationSummary>>): ObservationHistoryRepository => ({
  listObservations: list,
  getObservation: async () => ({ kind: 'unavailable' }),
});
const answering = (result: ObservationListResult<ObservationSummary>) => history(async () => result);

async function renderScreen(repo?: ObservationHistoryRepository): Promise<Renderer> {
  if (repo) setObservationRepositories({ history: repo });
  const r = await t.render(
    <SafeAreaProvider>
      <ObservationHistoryScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
}

const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const pressable = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  return found[found.length - 1];
};
const labelOf = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && n.props.accessibilityLabel !== undefined)[0]?.props.accessibilityLabel;
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  setObservationRepositories(null);
  await setLanguage('en');
});

describe('Loading', () => {
  test('shows the caption and three skeleton cards, and no data, error or empty state', async () => {
    const r = await renderScreen(history(() => new Promise(() => {})));
    expect(has(r, 'observation-history-loading')).toBe(true);
    expect(texts(r)).toContain(en.observationHistory.loading);
    for (let i = 0; i < 3; i += 1) expect(has(r, `observation-history-skeleton-${i}`)).toBe(true);
    expect(has(r, 'observation-history-skeleton-3')).toBe(false);
    for (const id of ['observation-history-empty', 'observation-history-unavailable', 'observation-history-error', 'observation-history-count']) {
      expect(has(r, id)).toBe(false);
    }
  });

  test('keeps the App Bar with its title and Back', async () => {
    const r = await renderScreen(history(() => new Promise(() => {})));
    expect(texts(r)).toContain('Observation History');
    expect(has(r, 'app-bar-back')).toBe(true);
  });
});

describe('Loaded with records', () => {
  test('lists every record with its own available fields, in order', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [REC_A, REC_B] }));
    expect(texts(r)).toEqual(expect.arrayContaining(['Record A', 'Meta A', 'Upload text A', 'Review text A', 'Record B']));
    const all = r.root.findAll(() => true);
    const at = (id: string) => all.indexOf(r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0]);
    expect(at('observation-history-row-rec-a')).toBeLessThan(at('observation-history-row-rec-b'));
    expect(has(r, 'observation-history-cached-banner')).toBe(false);
    expect(has(r, 'observation-history-empty')).toBe(false);
    expect(has(r, 'observation-history-unavailable')).toBe(false);
  });

  test('there is no count header: the rows are the list', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [REC_A, REC_B] }));
    expect(has(r, 'observation-history-count')).toBe(false);
    expect(texts(r).join('|')).not.toMatch(/Observations:/);
  });

  test('upload and review are two separate chips with separate spoken labels, and no meaning is inferred', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [REC_A] }));
    expect(labelOf(r, 'observation-history-row-rec-a-upload')).toBe('Upload: Upload text A');
    expect(labelOf(r, 'observation-history-row-rec-a-review')).toBe('Review: Review text A');
    const chips = r.root.findAll(n => typeof n.props.testID === 'string' && /-(upload|review)$/.test(n.props.testID) && n.props.tone !== undefined);
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) expect(chip.props.tone).toBe('neutral');
  });

  test('a record with only a title shows no chips, no subtitle and no invented fields', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [REC_B] }));
    expect(texts(r)).toContain('Record B');
    expect(has(r, 'observation-history-row-rec-b-upload')).toBe(false);
    expect(has(r, 'observation-history-row-rec-b-review')).toBe(false);
    expect(texts(r).join('|')).not.toMatch(/Photos:/);
  });

  test('the short row draws no photo count and no thumbnail', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [{ id: 'z', title: 'Z', photoCount: 0 }] }));
    expect(texts(r).join('|')).not.toMatch(/Photos/);
    expect(has(r, 'observation-history-row-z-thumbnail')).toBe(false);
  });

  test('records are plain content: not buttons, and nothing navigates (no Observation Details route)', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [REC_A, REC_B] }));
    expect(r.root.findAll(n => typeof n.props.testID === 'string' && n.props.testID.startsWith('observation-history-row-') && typeof n.props.onPress === 'function')).toHaveLength(0);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('Loaded and empty', () => {
  test('shows the empty-history message, and is not the unavailable state', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [] }));
    expect(has(r, 'observation-history-empty')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.observationHistory.emptyTitle, en.observationHistory.emptyBody]));
    expect(has(r, 'observation-history-unavailable')).toBe(false);
    expect(has(r, 'observation-history-count')).toBe(false);
  });
});

describe('Cached', () => {
  test('shows the records under a saved-data banner with the supplied refresh time', async () => {
    const r = await renderScreen(answering({ kind: 'cached', items: [REC_A], lastRefreshed: 'Refreshed-1' }));
    expect(has(r, 'observation-history-cached-banner')).toBe(true);
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        en.observationHistory.cachedTitle,
        'History was last refreshed Refreshed-1. New observations may not appear until you’re online.',
        'Record A',
      ]),
    );
  });

  test('fresh data never carries the saved-data banner, and no refresh time is invented', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [REC_A] }));
    expect(has(r, 'observation-history-cached-banner')).toBe(false);
    expect(texts(r).join('|')).not.toMatch(/last refreshed/i);
  });

  test('cached and empty shows the banner and the empty message', async () => {
    const r = await renderScreen(answering({ kind: 'cached', items: [], lastRefreshed: 'R' }));
    expect(has(r, 'observation-history-cached-banner')).toBe(true);
    expect(has(r, 'observation-history-empty')).toBe(true);
  });
});

describe('Unavailable', () => {
  test('with nothing registered (the production default) it explains history is unavailable and shows no list or empty state', async () => {
    const r = await renderScreen();
    expect(has(r, 'observation-history-unavailable')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.observationHistory.unavailableTitle, en.observationHistory.unavailableBody]));
    for (const id of ['observation-history-empty', 'observation-history-count', 'observation-history-cached-banner', 'observation-history-error']) {
      expect(has(r, id)).toBe(false);
    }
    expect(texts(r).join('|')).not.toContain(en.observationHistory.emptyTitle);
  });

  test('an explicit "unavailable" answer is shown the same way, and offers no retry', async () => {
    const r = await renderScreen(answering({ kind: 'unavailable' }));
    expect(has(r, 'observation-history-unavailable')).toBe(true);
    expect(has(r, 'observation-history-try-again')).toBe(false);
  });
});

describe('Error and retry', () => {
  test('shows the error message and Try again, and no records', async () => {
    const r = await renderScreen(answering({ kind: 'error' }));
    expect(has(r, 'observation-history-error')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.observationHistory.errorTitle, en.observationHistory.errorBody, en.observationHistory.retry]));
    expect(has(r, 'observation-history-count')).toBe(false);
    expect(has(r, 'observation-history-empty')).toBe(false);
  });

  test('Try again calls the hook\'s reload: the repository is asked once more, and the new answer is shown', async () => {
    const list = jest
      .fn<Promise<ObservationListResult<ObservationSummary>>, []>()
      .mockResolvedValueOnce({ kind: 'error' })
      .mockResolvedValue({ kind: 'loaded', items: [REC_A] });
    const r = await renderScreen(history(list));
    expect(list).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => {
      pressable(r, 'observation-history-try-again').props.onPress({});
    });
    await flush();
    expect(list).toHaveBeenCalledTimes(2);
    expect(has(r, 'observation-history-error')).toBe(false);
    expect(texts(r)).toContain('Record A');
  });

  test('there is no automatic retry', async () => {
    jest.useFakeTimers();
    try {
      const list = jest.fn<Promise<ObservationListResult<ObservationSummary>>, []>().mockResolvedValue({ kind: 'error' });
      await renderScreen(history(list));
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(120000);
      });
      expect(list).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('a repository that throws is shown as the error state', async () => {
    const r = await renderScreen(
      history(() => {
        throw new Error('boom');
      }),
    );
    expect(has(r, 'observation-history-error')).toBe(true);
  });
});

describe('Back and navigation', () => {
  test('Back goes back, and nothing else is navigated to', async () => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [REC_A] }));
    ReactTestRenderer.act(() => {
      pressable(r, 'app-bar-back').props.onPress({});
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('the screen source has no navigate call, sample import, installer, checklist or storage', () => {
    const screen = code(fs.readFileSync(path.join(__dirname, '..', 'screens', 'ObservationHistoryScreen.tsx'), 'utf8'));
    expect(screen).not.toMatch(/navigate\(|ObservationDetails|sampleObservations|installSample|createSample|mock\//);
    expect(screen).not.toMatch(/checklist/i);
    expect(screen).not.toMatch(/AsyncStorage|sqlite|SqlCipher|fetch\(|@react-navigation|services\//i);
    expect(screen).toMatch(/useObservationHistory/);
    expect(screen).not.toMatch(/getObservationRepositories/);
  });

  test('it does not import the sample, and does not branch on status words', () => {
    const screen = code(fs.readFileSync(path.join(__dirname, '..', 'screens', 'ObservationHistoryScreen.tsx'), 'utf8'));
    expect(screen).not.toMatch(/statusLabel\s*===|reviewLabel\s*===|'(pending|failed|synced|draft|submitted)'/i);
    expect(screen).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });
});

describe('Sample data stays development-only', () => {
  test('the sample, when a test registers it explicitly, is shown through the same screen (and is labelled "sample")', async () => {
    setObservationRepositories(createSampleObservationRepositories());
    const r = await t.render(
      <SafeAreaProvider>
        <ObservationHistoryScreen />
      </SafeAreaProvider>,
    );
    await flush();
    expect(texts(r).some(text => /Sample observation 1/.test(text))).toBe(true);
  });

  test('without registration nothing selects the sample: the screen is unavailable', async () => {
    const r = await renderScreen();
    // No sample RECORD is shown (the development preview panel's own label says "sample", so look for records).
    expect(texts(r).join('|')).not.toMatch(/Sample observation|Sample status|Sample time/);
    expect(has(r, 'observation-history-unavailable')).toBe(true);
  });
});

describe('Localization: English, Sinhala and Tamil', () => {
  const KEYS = Object.keys(en.observationHistory);

  test('every string exists in all three languages with matching placeholders; new Sinhala and Tamil text is translated', () => {
    const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');
    expect(KEYS).toHaveLength(13);
    for (const locale of [si, ta]) {
      expect(Object.keys(locale.observationHistory).sort()).toEqual([...KEYS].sort());
      for (const key of KEYS) {
        const v = (locale.observationHistory as Record<string, string>)[key];
        const e = (en.observationHistory as Record<string, string>)[key];
        expect(v.trim().length).toBeGreaterThan(0);
        expect(v).not.toBe(e);
        expect(holes(v)).toBe(holes(e));
      }
    }
    expect(si.meta.reviewStatus).toMatch(/PROVISIONAL/);
    expect(ta.meta.reviewStatus).toMatch(/PROVISIONAL/);
  });

  test('existing translations are reused for the shared words, and existing route titles are unchanged', () => {
    for (const locale of [en, si, ta]) {
      expect(locale.observationHistory.emptyTitle).toBe(locale.home.emptyTitle);
      expect(locale.observationHistory.retry).toBe(locale.home.retry);
      expect(locale.observationHistory.cachedTitle).toBe(locale.home.cachedTitle);
    }
    expect(en.routes.history).toBe('History');
    expect(si.routes.history).toBe('ඉතිහාසය');
    expect(ta.routes.history).toBe('வரலாறு');
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the screen switches language in place, in every state', async (language, locale) => {
    const r = await renderScreen(answering({ kind: 'loaded', items: [REC_A] }));
    expect(texts(r)).toContain(en.observationHistory.title);
    await setLanguage(language);
    expect(texts(r)).toContain(locale.observationHistory.title);
    expect(labelOf(r, 'observation-history-row-rec-a-upload')).toBe(`${locale.observationHistory.uploadLabel}: Upload text A`);

    setObservationRepositories({ history: answering({ kind: 'unavailable' }) });
    await t.unmountAll();
    const unavailable = await renderScreen();
    expect(texts(unavailable)).toEqual(expect.arrayContaining([locale.observationHistory.unavailableTitle, locale.observationHistory.unavailableBody]));
    await t.unmountAll();
    const error = await renderScreen(answering({ kind: 'error' }));
    expect(texts(error)).toEqual(expect.arrayContaining([locale.observationHistory.errorTitle, locale.observationHistory.retry]));
    await t.unmountAll();
    const cached = await renderScreen(answering({ kind: 'cached', items: [REC_B], lastRefreshed: 'R-9' }));
    expect(texts(cached)).toContain(i18n.getFixedT(language)('observationHistory.cachedBody', { when: 'R-9' }));
  });
});
