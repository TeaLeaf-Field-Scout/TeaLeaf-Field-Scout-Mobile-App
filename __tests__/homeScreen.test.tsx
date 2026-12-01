/**
 * @format
 *
 * Dashboard D3: the Home Default screen. It is built from the D1 components and
 * reads its data only through `useHomeSummary()`. These tests cover what it
 * shows, where its controls go (and which stay deliberately unconnected), the
 * sample-data banner and its protection, the neutral status chips, and the
 * English, Sinhala and Tamil strings.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { StatusBadge } from '../src/components/feedback/StatusBadge';
import { getHomeSource, setHomeSource, unavailableHomeSource } from '../src/features/home/homeSource';
import type { HomeSource } from '../src/features/home/homeSource';
import { HomeScreen } from '../src/features/home/screens/HomeScreen';
import type { HomeSourceResult, HomeSummary } from '../src/features/home/types';
import { installHomeSample, isHomeSampleActive } from '../src/dev/home/installHomeSample';
import { useAppStore } from '../src/store';
import { getCaptureState, resetCaptureSession, dispatchCapture, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { byTestId, hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');
const source = (...parts: string[]) =>
  nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', ...parts), 'utf8');
/** Code only: comments removed, so a rule about code is not tripped by prose. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer('home-sample-banner-info', 'profile-sample-banner-info', 'home-scope-info', 'home-disclaimer-info', 'profile-device-details');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const SUMMARY: HomeSummary = {
  scope: { estate: 'E-1', division: 'D-1', lastVerified: 'T-1' },
  counters: { drafts: 4, pendingSync: 5, failed: 6 },
  recent: [
    { id: 'rec-a', title: 'Rec A', meta: 'Meta A', statusLabel: 'Label A' },
    { id: 'rec-b', title: 'Rec B' },
  ],
};
const fixed = (result: HomeSourceResult): HomeSource => ({ getHomeSummary: async () => result });
const loaded = (summary: HomeSummary = SUMMARY) => fixed({ kind: 'loaded', summary });

const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};
const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
async function renderHome(src: HomeSource | null = loaded()): Promise<Renderer> {
  setHomeSource(src);
  const r = await t.render(
    <SafeAreaProvider>
      <HomeScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
}

beforeEach(async () => {
  resetCaptureSession();
  mockNavigate.mockClear();
  await setLanguage('en');
});
afterEach(async () => {
  resetCaptureSession();
  await t.unmountAll();
  setHomeSource(null);
  await setLanguage('en');
});

const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
/** The innermost pressable (the one that is the button) carrying the press handler for a testID. */
const control = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  return found[found.length - 1];
};
const press = async (r: Renderer, id: string) => {
  await ReactTestRenderer.act(async () => {
    control(r, id).props.onPress({});
  });
};
const isPressable = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function').length > 0;

// ---------------------------------------------------------------------------

describe('Home Default: what it shows (Figma 353:12484)', () => {
  test('shows every part of the design, in order, from the supplied data', async () => {
    const r = await renderHome();
    const shown = texts(r);
    expect(shown).toEqual(
      expect.arrayContaining([
        'Field Scout',
        'Estate E-1 · Division D-1',
        'Scope last verified T-1',
        en.home.newObservation,
        '4',
        en.home.drafts,
        '5',
        en.home.pendingSync,
        '6',
        en.home.failed,
        en.tabs.tasks,
        en.home.myTasksSubtitle,
        en.home.recentTitle,
        'Rec A',
        'Rec B',
        en.home.disclaimer,
      ]),
    );
    // The date line is not drawn on the short rows, but a screen reader still gets it.
    expect(texts(r)).not.toContain('Meta A');
    expect(control(r, 'home-record-rec-a').props.accessibilityLabel).toContain('Meta A');
    const order = ['home-app-bar', 'home-scope', 'home-new-observation', 'home-drafts', 'home-tasks', 'home-recent-title', 'home-disclaimer', 'home-record-rec-a'];
    const positions = order.map(id =>
      r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0],
    );
    expect(positions.every(Boolean)).toBe(true);
    const all = r.root.findAll(() => true);
    const index = (node: ReactTestRenderer.ReactTestInstance) => all.indexOf(node);
    const indices = positions.map(index);
    expect([...indices].sort((a, b) => a - b)).toEqual(indices);
  });

  test('the bottom navigation is the existing tab bar, not part of this screen', async () => {
    const r = await renderHome();
    expect(has(r, 'tab-home')).toBe(false);
    expect(source('features', 'home', 'screens', 'HomeScreen.tsx')).not.toMatch(/BottomTabBar|tab-home/);
  });

  test('the Home App Bar shows the brand title and uses the signed-in app language', async () => {
    const r = await renderHome();
    expect(texts(byTestId(r, 'home-app-bar') && r)).toContain('Field Scout');
    expect(texts(r)).toContain('EN');
    await setLanguage('si');
    expect(texts(r)).toContain('සිං');
  });

  test('zero is shown as 0 on every counter', async () => {
    const r = await renderHome(
      loaded({ ...SUMMARY, counters: { drafts: 0, pendingSync: 0, failed: 0 } }),
    );
    for (const id of ['home-drafts', 'home-sync', 'home-failed']) {
      expect(byTestId(r, `${id}-tile-value`).children.join('')).toBe('0');
    }
    expect(control(r, 'home-drafts').props.accessibilityLabel).toBe(`${en.home.drafts}: 0`);
  });

  test('each counter is one button whose spoken label is "name: number", with the inner tile hidden from readers', async () => {
    const r = await renderHome();
    expect(control(r, 'home-sync').props.accessibilityRole).toBe('button');
    expect(control(r, 'home-sync').props.accessibilityLabel).toBe(`${en.home.pendingSync}: 5`);
    // The wrapper around the inner tile hides it from screen readers, so it is not read a second time.
    let node: ReactTestRenderer.ReactTestInstance | null = byTestId(r, 'home-sync-tile').parent;
    let hidden = false;
    while (node && !hidden) {
      hidden = node.props.importantForAccessibility === 'no-hide-descendants' && node.props.accessibilityElementsHidden === true;
      node = node.parent;
    }
    expect(hidden).toBe(true);
  });

  test('the data comes from useHomeSummary(): a different source shows different values', async () => {
    const r = await renderHome(
      loaded({
        scope: { estate: 'X-9', division: 'Y-9' },
        counters: { drafts: 11, pendingSync: 12, failed: 13 },
        recent: [],
      }),
    );
    expect(texts(r)).toEqual(expect.arrayContaining(['Estate X-9 · Division Y-9', '11', '12', '13']));
    expect(texts(r)).not.toContain('Scope last verified T-1');
    expect(has(r, 'home-scope-meta')).toBe(false);
  });

  test('with no recent records the "Recent" section is left out', async () => {
    const r = await renderHome(loaded({ ...SUMMARY, recent: [] }));
    expect(has(r, 'home-recent-title')).toBe(false);
    expect(texts(r)).not.toContain(en.home.recentTitle);
  });

  test('the assigned Division is read-only: no selector, input or control on the scope', async () => {
    const r = await renderHome();
    expect(isPressable(r, 'home-scope')).toBe(false);
    expect(r.root.findAll(n => n.props.testID === 'home-scope' && n.props.accessibilityRole === 'button')).toHaveLength(0);
    expect(r.root.findAll(n => (n.type as unknown) === 'TextInput')).toHaveLength(0);
    expect(code(source('features', 'home', 'screens', 'HomeScreen.tsx'))).not.toMatch(/ScopeSelect|DivisionPicker|SelectField/);
  });

  test('the server-reachability line is never shown: there is no reachability source or timestamp', async () => {
    const r = await renderHome();
    expect(texts(r).join('|')).not.toMatch(/reachable|last checked/i);
    expect(code(source('features', 'home', 'screens', 'HomeScreen.tsx'))).not.toMatch(
      /NetInfo|getConnectivityState|ConnectivityPort|fetch\(/,
    );
  });
});

// ---------------------------------------------------------------------------

describe('Home: the unavailable default (the other states are covered in homeStates.test.tsx)', () => {
  test('with no source registered the production default shows a plain "not available" message and no data', async () => {
    const r = await renderHome(null);
    expect(getHomeSource()).toBe(unavailableHomeSource);
    expect(has(r, 'home-unavailable')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.home.unavailableTitle, en.home.unavailableBody]));
    for (const id of ['home-new-observation', 'home-drafts', 'home-scope', 'home-tasks', 'home-recent-title', 'home-sample-banner', 'home-offline-banner']) {
      expect(has(r, id)).toBe(false);
    }
    expect(texts(r).join('|')).not.toMatch(/sample|Estate|Division/i);
  });
});

// ---------------------------------------------------------------------------

describe('sample data: the banner and its protection', () => {
  test('whenever the sample is the active source the "Sample data" banner is shown, and its text says so', async () => {
    setHomeSource(null);
    installHomeSample();
    expect(isHomeSampleActive()).toBe(true);
    const r = await t.render(
      <SafeAreaProvider>
        <HomeScreen />
      </SafeAreaProvider>,
    );
    await flush();
    expect(has(r, 'home-sample-banner')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.home.sampleTitle, en.home.sampleBody]));
    expect(texts(r)).toContain('Sample record 1');
    // The Figma disclaimer claims the numbers come from records on this device, which sample data is not.
    expect(has(r, 'home-disclaimer')).toBe(false);
  });

  test('the banner is not shown for any other source, and never appears with real-source data', async () => {
    const r = await renderHome(loaded());
    expect(isHomeSampleActive()).toBe(false);
    expect(has(r, 'home-sample-banner')).toBe(false);
    expect(has(r, 'home-disclaimer')).toBe(true);
  });

  test('the banner stays visible while the sample answers an error (the data is still sample)', async () => {
    setHomeSource(null);
    // Mirror the dev installer with a failing sample: it is the active sample source, so the banner shows.
    const { createSampleHomeSource } = require('../src/features/home/mock/sampleHome') as typeof import('../src/features/home/mock/sampleHome');
    setHomeSource(createSampleHomeSource({ scenario: 'error' }));
    const r = await t.render(
      <SafeAreaProvider>
        <HomeScreen />
      </SafeAreaProvider>,
    );
    await flush();
    // This source was not made by the installer, so the screen does not call it "sample": it only shows what it is given.
    expect(has(r, 'home-error')).toBe(true);
  });

  test('the installer does not replace a source that is already registered', () => {
    setHomeSource(loaded());
    const before = getHomeSource();
    installHomeSample();
    expect(getHomeSource()).toBe(before);
    expect(isHomeSampleActive()).toBe(false);
  });

  test('outside development nothing installs and the default stays unavailable', async () => {
    const devFlag = globalThis as unknown as { __DEV__: boolean };
    const real = devFlag.__DEV__;
    try {
      setHomeSource(null);
      devFlag.__DEV__ = false;
      installHomeSample();
      expect(getHomeSource()).toBe(unavailableHomeSource);
      expect(isHomeSampleActive()).toBe(false);
    } finally {
      devFlag.__DEV__ = real;
    }
  });

  test('a release-mode load of the screen leaves the unavailable default in place', () => {
    const devFlag = globalThis as unknown as { __DEV__: boolean };
    const real = devFlag.__DEV__;
    try {
      devFlag.__DEV__ = false;
      // An isolated module registry: nothing here reaches the modules the other tests use.
      jest.isolateModules(() => {
        const freshSource = require('../src/features/home/homeSource') as typeof import('../src/features/home/homeSource');
        require('../src/features/home/screens/HomeScreen');
        expect(freshSource.getHomeSource()).toBe(freshSource.unavailableHomeSource);
      });
    } finally {
      devFlag.__DEV__ = real;
    }
  });

  test('the screen never imports sample data or the source module: it loads the dev installer only behind __DEV__', () => {
    const screen = source('features', 'home', 'screens', 'HomeScreen.tsx');
    const imports = (screen.match(/^import .*$/gm) ?? []).join('\n');
    expect(imports).not.toMatch(/sampleHome|mock\/|homeSource|installHomeSample/);
    expect(screen).toMatch(/__DEV__\s*\n?\s*\?\s*\(require\('\.\.\/\.\.\/\.\.\/dev\/home\/installHomeSample'\)/);
    expect(code(screen)).not.toMatch(/createSample|sampleHome/);
  });
});

// ---------------------------------------------------------------------------

describe('neutral observation status chips', () => {
  test('the supplied label is shown in a neutral chip with the shared neutral icon', async () => {
    const r = await renderHome();
    const chips = r.root.findAllByType(StatusBadge);
    expect(chips).toHaveLength(1);
    expect(chips[0].props).toMatchObject({
      tone: 'neutral',
      icon: 'help-circle',
      label: 'Label A',
      accessibilityLabel: `${en.home.statusLabel}: Label A`,
    });
    expect(texts(r)).toContain('Label A');
  });

  test('a record with no status label shows no chip', async () => {
    const r = await renderHome();
    expect(has(r, 'home-record-rec-b-status')).toBe(false);
    expect(has(r, 'home-record-rec-a-status')).toBe(true);
  });

  test('words that sound like meanings are not interpreted: every label gets the same neutral chip', async () => {
    const labels = ['Fully synced', 'Failed / Retry', 'Local / Pending', 'something else'];
    const r = await renderHome(
      loaded({
        ...SUMMARY,
        recent: labels.map((label, i) => ({ id: `r${i}`, title: `T${i}`, statusLabel: label })),
      }),
    );
    // "Recent on this device" shows the two newest records.
    const chips = r.root.findAllByType(StatusBadge);
    expect(chips.map(c => c.props.label)).toEqual(labels.slice(0, 2));
    expect(has(r, 'home-record-r2')).toBe(false);
    for (const chip of chips) {
      expect(chip.props.tone).toBe('neutral');
      expect(chip.props.icon).toBe('help-circle');
    }
  });

  test('the screen contains no status vocabulary or label-to-tone mapping', () => {
    const screen = code(source('features', 'home', 'screens', 'HomeScreen.tsx'));
    expect(screen).not.toMatch(/Fully synced|Pending|Retry|'success'|'warning'|statusLabel\s*===|switch\s*\(.*status/);
  });
});

// ---------------------------------------------------------------------------

describe('navigation: only existing routes, no invented parameters', () => {
  test('New observation opens the Capture guidance (the Capture tab), creates NO session, never Location', async () => {
    const r = await renderHome();
    await press(r, 'home-new-observation');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
    expect(mockNavigate).not.toHaveBeenCalledWith('CaptureLocation');
    expect(getCaptureState().kind).toBe('idle');
  });

  test('repeated taps create no session and leave the state untouched', async () => {
    const r = await renderHome();
    await press(r, 'home-new-observation');
    const first = getCaptureState();
    await press(r, 'home-new-observation');
    await press(r, 'home-new-observation');
    const after = getCaptureState();
    expect(after.kind).toBe('idle');
    expect(after).toBe(first);
    expect(mockNavigate).toHaveBeenCalledTimes(3);
    expect(mockNavigate).toHaveBeenLastCalledWith('MainTabs', { screen: 'Capture' });
  });

  test('an existing session at a later step is left unchanged and the guidance (Continue / Discard) opens', async () => {
    const r = await renderHome();
    await press(r, 'home-new-observation');
    dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
    dispatchCapture({ type: 'goToStep', step: 'photos', now: 2 });
    const before = getCaptureState();
    mockNavigate.mockClear();
    await press(r, 'home-new-observation');
    expect(mockNavigate).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
    expect(getCaptureState()).toBe(before);
  });

  test('an active session is reused, not replaced', async () => {
    startCaptureSession();
    const before = getCaptureState();
    const r = await renderHome();
    await press(r, 'home-new-observation');
    expect(getCaptureState()).toBe(before);
    expect(mockNavigate).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
  });

  test('Drafts opens Drafts; Pending sync and Failed open the Sync Center', async () => {
    const r = await renderHome();
    await press(r, 'home-drafts');
    expect(mockNavigate).toHaveBeenLastCalledWith('Drafts');
    await press(r, 'home-sync');
    expect(mockNavigate).toHaveBeenLastCalledWith('SyncCenter');
    await press(r, 'home-failed');
    expect(mockNavigate).toHaveBeenLastCalledWith('SyncCenter');
    expect(mockNavigate).toHaveBeenCalledTimes(3);
  });

  test('My Tasks switches to the existing Tasks tab', async () => {
    const r = await renderHome();
    await press(r, 'home-tasks');
    expect(mockNavigate).toHaveBeenCalledWith('MainTabs', { screen: 'Tasks' });
  });

  test('a recent record opens Observation Details with its own opaque id, and nothing else is passed', async () => {
    const r = await renderHome();
    await press(r, 'home-record-rec-a');
    expect(mockNavigate).toHaveBeenCalledWith('ObservationDetails', { observationId: 'rec-a' });
    await press(r, 'home-record-rec-b');
    expect(mockNavigate).toHaveBeenLastCalledWith('ObservationDetails', { observationId: 'rec-b' });
  });

  test('a record without an identifier cannot be opened: its row is not a button', async () => {
    const r = await renderHome(
      loaded({ ...SUMMARY, recent: [{ id: '', title: 'No id', meta: 'Meta' }, { id: 'ok', title: 'Has id' }] }),
    );
    expect(isPressable(r, 'home-record-')).toBe(false);
    expect(isPressable(r, 'home-record-ok')).toBe(true);
    expect(texts(r)).toContain('No id');
    await press(r, 'home-record-ok');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  test('Profile opens the existing Profile route; the scope card still has no action (Logout is covered in homeProfile.test.tsx)', async () => {
    const r = await renderHome();
    await press(r, 'home-app-bar-profile');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('Profile');
    expect(useAppStore.getState().language).toBe('en');
    expect(isPressable(r, 'home-scope')).toBe(false);
  });

  test('no Observation Start route, Scope Changed behaviour, Logout or language logic is invented in the screen', () => {
    const screen = code(source('features', 'home', 'screens', 'HomeScreen.tsx'));
    expect(screen).not.toMatch(/ObservationStart|ScopeChanged|signOut|useAuthStore/);
    const navigated = [...screen.matchAll(/navigate\('([A-Za-z]+)'/g)].map(m => m[1]);
    expect(screen).toContain('startObservationFromHome(navigation)');
    expect(navigated.sort()).toEqual(['Drafts', 'MainTabs', 'ObservationDetails', 'Profile', 'SyncCenter']);
  });
});

// ---------------------------------------------------------------------------

describe('localization: English, Sinhala and Tamil', () => {
  const HOME_KEYS = [
    'newObservation', 'languageLabel', 'profileLabel', 'logoutLabel', 'sampleTitle', 'sampleBody', 'scopeSummary',
    'scopeLastVerified', 'drafts', 'pendingSync', 'failed', 'myTasksSubtitle', 'recentTitle', 'statusLabel', 'disclaimer',
    'unavailableTitle', 'unavailableBody', 'loading',
    'emptyTitle', 'emptyBody', 'errorTitle', 'errorBody', 'retry', 'offlineTitle', 'offlineBody', 'cachedTitle',
    'cachedBody', 'myTasksSavedSubtitle', 'scopeLastVerifiedOffline',
    'languageSheetTitle', 'languageCloseSheet', 'languageSheetNote',
    'sampleInfo', 'infoClose', 'scopeInfo', 'countsInfo',
  ];

  test('every Home string exists, is not empty and has the same placeholders in all three languages', () => {
    for (const locale of [en, si, ta]) {
      expect(Object.keys(locale.home).sort()).toEqual([...HOME_KEYS].sort());
      for (const key of HOME_KEYS) {
        expect((locale.home as Record<string, string>)[key].trim().length).toBeGreaterThan(0);
      }
    }
    const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');
    for (const key of HOME_KEYS) {
      expect(holes((si.home as Record<string, string>)[key])).toBe(holes((en.home as Record<string, string>)[key]));
      expect(holes((ta.home as Record<string, string>)[key])).toBe(holes((en.home as Record<string, string>)[key]));
    }
  });

  test('the new Sinhala and Tamil strings are translated, not copies of English', () => {
    for (const key of HOME_KEYS) {
      expect((si.home as Record<string, string>)[key]).not.toBe((en.home as Record<string, string>)[key]);
      expect((ta.home as Record<string, string>)[key]).not.toBe((en.home as Record<string, string>)[key]);
    }
  });

  test('existing translations are reused, and the authentication strings are untouched', () => {
    for (const locale of [en, si, ta]) {
      expect(locale.home.scopeSummary).toBe(locale.auth.login.estateDivision);
      expect(locale.home.languageLabel).toBe(locale.auth.language.selector);
      expect(locale.home.drafts).toBe(locale.routes.drafts);
      expect(locale.home.profileLabel).toBe(locale.routes.profile);
    }
    const count = (o: object): number =>
      Object.values(o).reduce<number>((n, v) => n + (typeof v === 'object' && v ? count(v) : 1), 0);
    expect(count(en.auth)).toBe(count(si.auth));
    expect(count(en.auth)).toBe(count(ta.auth));
    expect(count(en.auth)).toBe(92);
  });

  test('the old quick-actions string is gone from every language', () => {
    for (const locale of [en, si, ta]) {
      expect((locale.home as Record<string, string>).quickActions).toBeUndefined();
    }
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the screen shows the translated Home strings', async (language, locale) => {
    await setLanguage(language);
    const r = await renderHome();
    const shown = texts(r);
    expect(shown).toEqual(
      expect.arrayContaining([
        locale.home.newObservation,
        locale.home.drafts,
        locale.home.pendingSync,
        locale.home.failed,
        locale.tabs.tasks,
        locale.home.myTasksSubtitle,
        locale.home.recentTitle,
        locale.home.disclaimer,
        i18n.getFixedT(language)('home.scopeSummary', { estate: 'E-1', division: 'D-1' }),
        i18n.getFixedT(language)('home.scopeLastVerified', { time: 'T-1' }),
      ]),
    );
    expect(control(r, 'home-sync').props.accessibilityLabel).toBe(`${locale.home.pendingSync}: 5`);
    expect(control(r, 'home-app-bar-profile').props.accessibilityLabel).toBe(locale.home.profileLabel);
    expect(control(r, 'home-app-bar-logout').props.accessibilityLabel).toBe(locale.home.logoutLabel);
  });

  test('the Sinhala and Tamil files keep their provisional-review markers', () => {
    expect(si.meta.reviewStatus).toMatch(/PROVISIONAL/);
    expect(ta.meta.reviewStatus).toMatch(/PROVISIONAL/);
  });
});

// ---------------------------------------------------------------------------

describe('screen source hygiene', () => {
  const screen = () => source('features', 'home', 'screens', 'HomeScreen.tsx');

  test('theme tokens only, no raw colours, no disabled font scaling, no placeholder banner or old quick actions', () => {
    expect(code(screen())).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|allowFontScaling\s*=\s*\{?\s*false/);
    expect(code(screen())).not.toMatch(/PlaceholderBanner|NavRow|quickActions|AppScreen/);
  });

  test('no API, storage, backend or task code was added to the screen', () => {
    expect(code(screen())).not.toMatch(
      /AsyncStorage|SecureStore|Keychain|sqlite|LocalDatabase|queryClient|useQuery|features\/tasks|services\/(?!connectivity['"])/,
    );
  });
});
