/**
 * @format
 *
 * Dashboard D4: the Home Loading, Empty, Error, Offline cached and Offline states
 * (Figma 353:12515, 353:12502, 353:12537, 353:12544, 353:12563). The three signals
 * are kept apart: the source's answer, the connectivity port, and the data's own
 * `lastRefreshed`. `unavailable` is never read as offline.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { setHomeSource } from '../src/features/home/homeSource';
import type { HomeSource } from '../src/features/home/homeSource';
import { HomeScreen } from '../src/features/home/screens/HomeScreen';
import { HomeEmptyState } from '../src/features/home/components/HomeEmptyState';
import type { HomeSourceResult, HomeSummary } from '../src/features/home/types';
import { installHomeSample, isHomeSampleActive } from '../src/dev/home/installHomeSample';
import { resetDemoConnectivity, setDemoConnectivity } from '../src/dev/auth/demoConnectivity';
import { setConnectivitySource } from '../src/services/connectivity';
import { useAppStore } from '../src/store';
import { getCaptureState, resetCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;

const t = createDisclosedRenderer('home-sample-banner-info', 'profile-sample-banner-info', 'home-scope-info', 'home-disclaimer-info', 'profile-device-details');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const SUMMARY: HomeSummary = {
  scope: { estate: 'E-1', division: 'D-1', lastVerified: 'T-1' },
  counters: { drafts: 4, pendingSync: 5, failed: 6 },
  recent: [{ id: 'rec-a', title: 'Rec A', meta: 'Meta A', statusLabel: 'Label A' }],
};
const EMPTY: HomeSummary = {
  scope: { estate: 'E-1', division: 'D-1' },
  counters: { drafts: 0, pendingSync: 0, failed: 0 },
  recent: [],
};
const fixed = (result: HomeSourceResult): HomeSource => ({ getHomeSummary: async () => result });
const pending = (): HomeSource => ({ getHomeSummary: () => new Promise<HomeSourceResult>(() => {}) });

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};
async function renderHome(src: HomeSource): Promise<Renderer> {
  setHomeSource(src);
  const r = await t.render(
    <SafeAreaProvider>
      <HomeScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
}

const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
};
const goOffline = () => {
  setDemoConnectivity('offline');
};

beforeEach(async () => {
  resetCaptureSession();
  mockNavigate.mockClear();
  await setLanguage('en');
});
afterEach(async () => {
  resetCaptureSession();
  await t.unmountAll();
  setHomeSource(null);
  setConnectivitySource(null);
  resetDemoConnectivity();
  await setLanguage('en');
});

const DEFAULT_ONLY = ['home-drafts', 'home-sync', 'home-failed', 'home-scope', 'home-tasks', 'home-new-observation'];

describe('Loading (Figma 353:12515)', () => {
  test('shows the caption and four skeleton cards, keeps the app bar, and no data or counters', async () => {
    const r = await renderHome(pending());
    expect(has(r, 'home-loading')).toBe(true);
    expect(has(r, 'home-app-bar')).toBe(true);
    expect(texts(r)).toContain(en.home.loading);
    for (let i = 0; i < 4; i += 1) {
      expect(has(r, `home-skeleton-${i}`)).toBe(true);
    }
    expect(has(r, 'home-skeleton-4')).toBe(false);
    for (const id of DEFAULT_ONLY) expect(has(r, id)).toBe(false);
    expect(texts(r).join('|')).not.toMatch(/Estate|Rec A|Sample/);
    expect(has(r, 'home-error')).toBe(false);
    expect(has(r, 'home-offline-banner')).toBe(false);
  });

  test('uses no timers of its own and no spinner', () => {
    const src = require('fs').readFileSync(
      require('path').join(__dirname, '..', 'src', 'features', 'home', 'screens', 'HomeScreen.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/setTimeout|setInterval|Animated|Spinner/);
  });
});

describe('Empty (Figma 353:12502)', () => {
  test('shows zero counters, the scope, and the empty state; hides Recent and the disclaimer', async () => {
    const r = await renderHome(fixed({ kind: 'loaded', summary: EMPTY }));
    expect(has(r, 'home-empty')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.home.emptyTitle, en.home.emptyBody, 'Estate E-1 · Division D-1']));
    for (const id of ['home-drafts', 'home-sync', 'home-failed']) {
      expect(hostElements(r, 'Text').find(n => n.props.testID === `${id}-tile-value`)?.children.join('')).toBe('0');
    }
    expect(has(r, 'home-recent-title')).toBe(false);
    expect(has(r, 'home-disclaimer')).toBe(false);
    expect(has(r, 'home-unavailable')).toBe(false);
    expect(has(r, 'home-error')).toBe(false);
  });

  test('is not shown when there are records, or when a counter is non-zero', async () => {
    const withRecords = await renderHome(fixed({ kind: 'loaded', summary: { ...EMPTY, recent: SUMMARY.recent } }));
    expect(has(withRecords, 'home-empty')).toBe(false);
    await t.unmountAll();
    const withCounter = await renderHome(
      fixed({ kind: 'loaded', summary: { ...EMPTY, counters: { drafts: 1, pendingSync: 0, failed: 0 } } }),
    );
    expect(has(withCounter, 'home-empty')).toBe(false);
  });

  test('unavailable is not the empty state', async () => {
    const r = await renderHome(fixed({ kind: 'unavailable' }));
    expect(has(r, 'home-empty')).toBe(false);
    expect(has(r, 'home-unavailable')).toBe(true);
  });

  test('HomeEmptyState draws a 64 dp circle with the title and body', async () => {
    const r = await t.render(<HomeEmptyState title="T" body="B" />);
    expect(texts(r)).toEqual(['T', 'B']);
    const circle = r.root.findAll(n => n.props.testID === 'home-empty-circle' && typeof n.type === 'string')[0];
    expect(circle.props.style).toMatchObject({ width: 64, height: 64 });
  });
});

describe('Error (Figma 353:12537)', () => {
  test('shows the error message and Try again, keeps the app bar, and no data', async () => {
    const r = await renderHome(fixed({ kind: 'error' }));
    expect(has(r, 'home-error')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.home.errorTitle, en.home.errorBody, en.home.retry]));
    expect(has(r, 'home-app-bar')).toBe(true);
    for (const id of DEFAULT_ONLY) expect(has(r, id)).toBe(false);
    expect(has(r, 'home-empty')).toBe(false);
    expect(has(r, 'home-offline-banner')).toBe(false);
  });

  test('Try again asks the source once more through reload, and shows the new answer', async () => {
    const getHomeSummary = jest
      .fn<Promise<HomeSourceResult>, []>()
      .mockResolvedValueOnce({ kind: 'error' })
      .mockResolvedValue({ kind: 'loaded', summary: SUMMARY });
    const r = await renderHome({ getHomeSummary });
    expect(getHomeSummary).toHaveBeenCalledTimes(1);
    await press(r, 'home-try-again');
    await flush();
    expect(getHomeSummary).toHaveBeenCalledTimes(2);
    expect(has(r, 'home-error')).toBe(false);
    expect(has(r, 'home-drafts')).toBe(true);
  });

  test('no automatic retry: the source is asked once and nothing re-asks it on its own', async () => {
    jest.useFakeTimers();
    try {
      const getHomeSummary = jest.fn<Promise<HomeSourceResult>, []>().mockResolvedValue({ kind: 'error' });
      await renderHome({ getHomeSummary });
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(120000);
      });
      expect(getHomeSummary).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('a second press while the first is still loading does not start another request', async () => {
    let calls = 0;
    const src: HomeSource = {
      getHomeSummary: () => {
        calls += 1;
        return calls === 1 ? Promise.resolve({ kind: 'error' } as HomeSourceResult) : new Promise<HomeSourceResult>(() => {});
      },
    };
    const r = await renderHome(src);
    await press(r, 'home-try-again');
    // The screen is now loading, so the button is gone: there is nothing to press twice.
    expect(has(r, 'home-try-again')).toBe(false);
    await flush();
    expect(calls).toBe(2);
  });

  test('the navigation stays usable: nothing is navigated by showing the error', async () => {
    await renderHome(fixed({ kind: 'error' }));
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('Offline (Figma 353:12563) and Offline cached (Figma 353:12544): kept distinct', () => {
  test('offline with loaded data: offline banner, offline scope note, no saved-data labelling', async () => {
    goOffline();
    const r = await renderHome(fixed({ kind: 'loaded', summary: SUMMARY }));
    expect(has(r, 'home-offline-banner')).toBe(true);
    expect(texts(r)).toEqual(
      expect.arrayContaining([en.home.offlineTitle, en.home.offlineBody, 'Scope last verified T-1 (offline — not rechecked)']),
    );
    expect(has(r, 'home-cached-banner')).toBe(false);
    expect(texts(r)).toContain(en.home.myTasksSubtitle);
    expect(has(r, 'home-drafts')).toBe(true);
  });

  test('cached while online: saved-data banner with the supplied time, no offline banner', async () => {
    const r = await renderHome(fixed({ kind: 'cached', summary: SUMMARY, lastRefreshed: 'Sample time A' }));
    expect(has(r, 'home-cached-banner')).toBe(true);
    expect(has(r, 'home-offline-banner')).toBe(false);
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        en.home.cachedTitle,
        'Scope and tasks were last refreshed Sample time A. New assignments may not appear until you’re online.',
        'Saved tasks · last refreshed Sample time A',
      ]),
    );
    expect(texts(r)).not.toContain(en.home.myTasksSubtitle);
    expect(texts(r)).toContain('Scope last verified T-1');
  });

  test('offline AND cached: both banners, in order, with saved-data labelling', async () => {
    goOffline();
    const r = await renderHome(fixed({ kind: 'cached', summary: SUMMARY, lastRefreshed: 'R-1' }));
    expect(has(r, 'home-offline-banner')).toBe(true);
    expect(has(r, 'home-cached-banner')).toBe(true);
    const all = r.root.findAll(() => true);
    const at = (id: string) => all.indexOf(r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0]);
    expect(at('home-offline-banner')).toBeLessThan(at('home-scope'));
    expect(at('home-scope')).toBeLessThan(at('home-cached-banner'));
    expect(at('home-cached-banner')).toBeLessThan(at('home-tasks'));
  });

  test('cached data is never presented as live: no cached banner for loaded data, and no invented timestamp', async () => {
    const r = await renderHome(fixed({ kind: 'loaded', summary: SUMMARY }));
    expect(has(r, 'home-cached-banner')).toBe(false);
    expect(texts(r).join('|')).not.toMatch(/last refreshed/i);
  });

  test('unavailable is not offline, whatever the connectivity says it is not read as proof of offline', async () => {
    const r = await renderHome(fixed({ kind: 'unavailable' }));
    expect(has(r, 'home-unavailable')).toBe(true);
    expect(has(r, 'home-offline-banner')).toBe(false);
    expect(texts(r)).not.toContain(en.home.offlineTitle);
  });

  test('connectivity "unknown" (the release default) and "online" show no offline banner', async () => {
    const unknown = await renderHome(fixed({ kind: 'loaded', summary: SUMMARY }));
    expect(has(unknown, 'home-offline-banner')).toBe(false);
    await t.unmountAll();
    setDemoConnectivity('online');
    const online = await renderHome(fixed({ kind: 'loaded', summary: SUMMARY }));
    expect(has(online, 'home-offline-banner')).toBe(false);
  });

  test('offline does not hide the loading or error states, and changing connectivity updates the screen', async () => {
    goOffline();
    const err = await renderHome(fixed({ kind: 'error' }));
    expect(has(err, 'home-error')).toBe(true);
    expect(has(err, 'home-offline-banner')).toBe(false);
    await t.unmountAll();
    const r = await renderHome(fixed({ kind: 'loaded', summary: SUMMARY }));
    expect(has(r, 'home-offline-banner')).toBe(true);
    await ReactTestRenderer.act(async () => {
      setDemoConnectivity('online');
    });
    expect(has(r, 'home-offline-banner')).toBe(false);
  });

  test('offline with an empty summary: offline banner and the empty state together', async () => {
    goOffline();
    const r = await renderHome(fixed({ kind: 'loaded', summary: EMPTY }));
    expect(has(r, 'home-offline-banner')).toBe(true);
    expect(has(r, 'home-empty')).toBe(true);
  });
});

describe('sample data in the new states', () => {
  test.each([['loaded'], ['empty'], ['cached'], ['error'], ['unavailable']] as const)(
    'the Sample data banner stays visible in the %s scenario',
    async scenario => {
      setHomeSource(null);
      installHomeSample({ scenario });
      expect(isHomeSampleActive()).toBe(true);
      const r = await t.render(
        <SafeAreaProvider>
          <HomeScreen />
        </SafeAreaProvider>,
      );
      await flush();
      expect(has(r, 'home-sample-banner')).toBe(true);
    },
  );

  test('the sample banner is also visible while loading', async () => {
    setHomeSource(null);
    installHomeSample({ scenario: 'loaded', delayMs: 100000 });
    jest.useFakeTimers();
    try {
      const r = await t.render(
        <SafeAreaProvider>
          <HomeScreen />
        </SafeAreaProvider>,
      );
      expect(has(r, 'home-loading')).toBe(true);
      expect(has(r, 'home-sample-banner')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  test('the sample empty scenario shows the empty state with zero counters', async () => {
    setHomeSource(null);
    installHomeSample({ scenario: 'empty' });
    const r = await t.render(
      <SafeAreaProvider>
        <HomeScreen />
      </SafeAreaProvider>,
    );
    await flush();
    expect(has(r, 'home-empty')).toBe(true);
    expect(texts(r).join('|')).not.toMatch(/Sample record/);
  });

  test('installing a scenario never replaces a source that is already registered', () => {
    const own = fixed({ kind: 'error' });
    setHomeSource(own);
    installHomeSample({ scenario: 'empty' });
    expect(isHomeSampleActive()).toBe(false);
  });
});

describe('D3 behaviour is intact in the new layout', () => {
  test('Default navigation still works', async () => {
    const r = await renderHome(fixed({ kind: 'loaded', summary: SUMMARY }));
    await press(r, 'home-new-observation');
    expect(mockNavigate).toHaveBeenLastCalledWith('MainTabs', { screen: 'Capture' });
    await press(r, 'home-drafts');
    expect(mockNavigate).toHaveBeenLastCalledWith('Drafts');
    await press(r, 'home-sync');
    expect(mockNavigate).toHaveBeenLastCalledWith('SyncCenter');
    await press(r, 'home-tasks');
    expect(mockNavigate).toHaveBeenLastCalledWith('MainTabs', { screen: 'Tasks' });
    await press(r, 'home-record-rec-a');
    expect(mockNavigate).toHaveBeenLastCalledWith('ObservationDetails', { observationId: 'rec-a' });
  });

  test('navigation works while offline and while cached', async () => {
    goOffline();
    const r = await renderHome(fixed({ kind: 'cached', summary: SUMMARY, lastRefreshed: 'R' }));
    await press(r, 'home-new-observation');
    expect(mockNavigate).toHaveBeenLastCalledWith('MainTabs', { screen: 'Capture' });
    expect(getCaptureState().kind).toBe('idle');
    await press(r, 'home-tasks');
    expect(mockNavigate).toHaveBeenLastCalledWith('MainTabs', { screen: 'Tasks' });
  });
});

describe('localization of the new states', () => {
  const NEW_KEYS = [
    'emptyTitle', 'emptyBody', 'errorTitle', 'errorBody', 'retry', 'offlineTitle', 'offlineBody', 'cachedTitle',
    'cachedBody', 'myTasksSavedSubtitle', 'scopeLastVerifiedOffline',
  ];

  test('the new keys exist in all three languages with matching placeholders and real translations', () => {
    const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');
    for (const key of NEW_KEYS) {
      const e = (en.home as Record<string, string>)[key];
      for (const locale of [si, ta]) {
        const v = (locale.home as Record<string, string>)[key];
        expect(v.trim().length).toBeGreaterThan(0);
        expect(v).not.toBe(e);
        expect(holes(v)).toBe(holes(e));
      }
    }
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the error and offline cached states show translated strings', async (language, locale) => {
    await setLanguage(language);
    const error = await renderHome(fixed({ kind: 'error' }));
    expect(texts(error)).toEqual(expect.arrayContaining([locale.home.errorTitle, locale.home.errorBody, locale.home.retry]));
    await t.unmountAll();
    goOffline();
    const r = await renderHome(fixed({ kind: 'cached', summary: SUMMARY, lastRefreshed: 'R-1' }));
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        locale.home.offlineTitle,
        locale.home.cachedTitle,
        i18n.getFixedT(language)('home.myTasksSavedSubtitle', { when: 'R-1' }),
        i18n.getFixedT(language)('home.scopeLastVerifiedOffline', { time: 'T-1' }),
      ]),
    );
    await t.unmountAll();
    const empty = await renderHome(fixed({ kind: 'loaded', summary: EMPTY }));
    expect(texts(empty)).toEqual(expect.arrayContaining([locale.home.emptyTitle, locale.home.emptyBody]));
  });
});
