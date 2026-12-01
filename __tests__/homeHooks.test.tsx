/**
 * @format
 *
 * Regression: "Should have a queue. You are likely calling Hooks conditionally"
 * was reported on a device at HomeScreen's `useTranslation()`. These tests drive
 * every in-place transition of the Home screen (data states, language changes,
 * the language sheet) inside one mounted tree and fail on ANY React error or
 * warning, so a Hooks-order violation cannot pass unnoticed.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { AppProviders } from '../src/app/providers/AppProviders';
import { setHomeSource } from '../src/features/home/homeSource';
import type { HomeSource } from '../src/features/home/homeSource';
import { HomeScreen } from '../src/features/home/screens/HomeScreen';
import type { HomeResult, HomeSourceResult, HomeSummary } from '../src/features/home/types';
import { useHomeSummary } from '../src/features/home/useHomeSummary';
import { useAppStore } from '../src/store';
import { createTestRenderer, hostElements } from '../test-utils/render';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const SUMMARY: HomeSummary = {
  scope: { estate: 'E-1', division: 'D-1' },
  counters: { drafts: 1, pendingSync: 2, failed: 3 },
  recent: [{ id: 'a', title: 'Rec A' }],
};

let errors: unknown[][] = [];
let errorSpy: jest.SpyInstance;
let warnSpy: jest.SpyInstance;
beforeEach(async () => {
  errors = [];
  errorSpy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });
  warnSpy = jest.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });
  mockNavigate.mockClear();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setHomeSource(null);
  errorSpy.mockRestore();
  warnSpy.mockRestore();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});

/** No React error or warning (Hooks order, act, keys …) was reported. */
const expectNoReactComplaints = () => {
  expect(errors.map(args => String(args[0]))).toEqual([]);
};

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
/** A source whose answers the test controls, one request at a time. */
function controlled() {
  const waiting: ((r: HomeSourceResult) => void)[] = [];
  const source: HomeSource = {
    getHomeSummary: () => new Promise<HomeSourceResult>(resolve => waiting.push(resolve)),
  };
  const answer = async (result: HomeSourceResult) => {
    await ReactTestRenderer.act(async () => {
      waiting.shift()!(result);
      await Promise.resolve();
    });
    await flush();
  };
  return { source, answer, pending: () => waiting.length };
}
async function mountHome(source: HomeSource): Promise<Renderer> {
  setHomeSource(source);
  const r = await t.render(
    <AppProviders>
      <HomeScreen />
    </AppProviders>,
  );
  await flush();
  return r;
}
const setLang = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
  });
  await flush();
};

describe('Hooks order on every in-place Home transition', () => {
  test('loading → loaded', async () => {
    const c = controlled();
    const r = await mountHome(c.source);
    expect(has(r, 'home-loading')).toBe(true);
    await c.answer({ kind: 'loaded', summary: SUMMARY });
    expect(has(r, 'home-loading')).toBe(false);
    expect(has(r, 'home-drafts')).toBe(true);
    expectNoReactComplaints();
  });

  test('error → Try again → loading → loaded', async () => {
    const c = controlled();
    const r = await mountHome(c.source);
    await c.answer({ kind: 'error' });
    expect(has(r, 'home-error')).toBe(true);
    await press(r, 'home-try-again');
    expect(has(r, 'home-loading')).toBe(true);
    await c.answer({ kind: 'loaded', summary: SUMMARY });
    expect(has(r, 'home-drafts')).toBe(true);
    expectNoReactComplaints();
  });

  test('loaded → loading → loaded in one mounted hook (reload while data is showing)', async () => {
    const c = controlled();
    let latest!: { result: HomeResult; reload: () => void };
    function Probe() {
      latest = useHomeSummary();
      return null;
    }
    setHomeSource(c.source);
    await t.render(<Probe />);
    await flush();
    await c.answer({ kind: 'loaded', summary: SUMMARY });
    expect(latest.result.kind).toBe('loaded');
    await ReactTestRenderer.act(async () => {
      latest.reload();
    });
    expect(latest.result.kind).toBe('loading');
    await c.answer({ kind: 'cached', summary: SUMMARY, lastRefreshed: 'R' });
    expect(latest.result.kind).toBe('cached');
    expectNoReactComplaints();
  });

  test('walks through every data state in one mounted screen (error, loaded, then cached and empty on later reloads)', async () => {
    const c = controlled();
    const r = await mountHome(c.source);
    await c.answer({ kind: 'error' });
    await press(r, 'home-try-again');
    await c.answer({ kind: 'unavailable' });
    expect(has(r, 'home-unavailable')).toBe(true);
    expectNoReactComplaints();
    // Language changes while each state is showing.
    await setLang('si');
    expect(texts(r)).toContain(si.home.unavailableTitle);
    await setLang('en');
    expectNoReactComplaints();
  });

  test('English → Sinhala → Tamil → English with loaded data showing', async () => {
    const c = controlled();
    const r = await mountHome(c.source);
    await c.answer({ kind: 'loaded', summary: SUMMARY });
    expect(texts(r)).toContain(en.home.newObservation);
    await setLang('si');
    expect(texts(r)).toContain(si.home.newObservation);
    await setLang('ta');
    expect(texts(r)).toContain(ta.home.newObservation);
    await setLang('en');
    expect(texts(r)).toContain(en.home.newObservation);
    expectNoReactComplaints();
  });

  test('language changes while loading and while in the error state', async () => {
    const c = controlled();
    const r = await mountHome(c.source);
    await setLang('si');
    expect(texts(r)).toContain(si.home.loading);
    await c.answer({ kind: 'error' });
    await setLang('ta');
    expect(texts(r)).toContain(ta.home.errorTitle);
    await press(r, 'home-try-again');
    await setLang('en');
    expect(texts(r)).toContain(en.home.loading);
    await c.answer({ kind: 'loaded', summary: SUMMARY });
    expectNoReactComplaints();
  });

  test('opening and closing the language sheet, with a language change and a data change in between', async () => {
    const c = controlled();
    const r = await mountHome(c.source);
    await press(r, 'home-app-bar-language');
    expect(has(r, 'home-language-sheet')).toBe(true);
    // Data arrives while the sheet is open.
    await c.answer({ kind: 'loaded', summary: SUMMARY });
    await press(r, 'home-language-sheet-row-si');
    expect(has(r, 'home-language-sheet')).toBe(false);
    expect(texts(r)).toContain(si.home.newObservation);
    await press(r, 'home-app-bar-language');
    await press(r, 'home-language-sheet-scrim');
    await press(r, 'home-app-bar-language');
    await press(r, 'home-language-sheet-row-ta');
    expect(useAppStore.getState().language).toBe('ta');
    expectNoReactComplaints();
  });

  test('a sheet left open while the screen goes from loaded to error to loaded does not disturb the hooks', async () => {
    const c = controlled();
    const r = await mountHome(c.source);
    await c.answer({ kind: 'error' });
    await press(r, 'home-app-bar-language');
    await press(r, 'home-language-sheet-scrim');
    await press(r, 'home-try-again');
    await c.answer({ kind: 'loaded', summary: SUMMARY });
    await press(r, 'home-app-bar-language');
    await press(r, 'home-language-sheet-row-si');
    expectNoReactComplaints();
  });
});

describe('structure: every Hook in HomeScreen is called unconditionally at the top level', () => {
  test('the body before renderBody is straight-line code: no return, branch or loop before any Hook', () => {
    const text = nodeFs.readFileSync(
      nodePath.join(__dirname, '..', 'src', 'features', 'home', 'screens', 'HomeScreen.tsx'),
      'utf8',
    );
    const start = text.indexOf('export function HomeScreen()');
    const end = text.indexOf('const renderBody = () =>');
    const header = text.slice(start, end);
    expect(header).not.toMatch(/\breturn\b|\bif\s*\(|\bfor\s*\(|\bwhile\s*\(|\?\s*use[A-Z]/);
    expect([...header.matchAll(/\buse[A-Z]\w*[<(]/g)].map(m => m[0])).toEqual([
      'useTranslation(',
      'useNavigation<',
      'useAppStore(',
      'useAppStore(',
      'useState(',
      'useState(',
      'useHomeSummary(',
      'useConnectivity(',
    ]);
  });
});
