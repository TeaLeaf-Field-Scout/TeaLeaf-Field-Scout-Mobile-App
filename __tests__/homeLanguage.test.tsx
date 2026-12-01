/**
 * @format
 *
 * Dashboard D5: language selection from the Home App Bar. The selector opens the
 * existing language sheet; choosing a language calls the one existing app store,
 * and the mounted Home screen shows the new language. Persistence does not exist
 * (the language is in memory only) and is deferred.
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
import type { HomeSummary } from '../src/features/home/types';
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
const source = (...parts: string[]) => nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', ...parts), 'utf8');

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const SUMMARY: HomeSummary = {
  scope: { estate: 'E-1', division: 'D-1' },
  counters: { drafts: 1, pendingSync: 2, failed: 3 },
  recent: [],
};
const source1: HomeSource = { getHomeSummary: async () => ({ kind: 'loaded', summary: SUMMARY }) };

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
async function renderHome(): Promise<Renderer> {
  setHomeSource(source1);
  // AppProviders is what switches i18next when the store changes, as in the real app.
  const r = await t.render(
    <AppProviders>
      <HomeScreen />
    </AppProviders>,
  );
  await flush();
  return r;
}

const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const hostById = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const pressable = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  return found[found.length - 1];
};
const press = async (r: Renderer, id: string) => {
  await ReactTestRenderer.act(async () => {
    pressable(r, id).props.onPress({});
  });
  await flush();
};
const sheetOpen = (r: Renderer) => hostById(r, 'home-language-sheet').length > 0;

beforeEach(async () => {
  mockNavigate.mockClear();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setHomeSource(null);
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});

describe('opening and closing the sheet', () => {
  test('the sheet is closed at first and the selector opens it', async () => {
    const r = await renderHome();
    expect(sheetOpen(r)).toBe(false);
    await press(r, 'home-app-bar-language');
    expect(sheetOpen(r)).toBe(true);
    expect(texts(r)).toEqual(
      expect.arrayContaining([en.home.languageSheetTitle, 'English', 'සිංහල', 'தமிழ்', en.home.languageSheetNote]),
    );
  });

  test('closing by the scrim changes nothing', async () => {
    const r = await renderHome();
    await press(r, 'home-app-bar-language');
    await press(r, 'home-language-sheet-scrim');
    expect(sheetOpen(r)).toBe(false);
    expect(useAppStore.getState().language).toBe('en');
    expect(i18n.language).toBe('en');
    expect(texts(r)).toContain(en.home.newObservation);
  });

  test('the Android back button (onRequestClose) closes it without a change', async () => {
    const r = await renderHome();
    await press(r, 'home-app-bar-language');
    const modal = r.root.findAll(n => (n.type as unknown) === 'Modal')[0];
    await ReactTestRenderer.act(async () => {
      modal.props.onRequestClose();
    });
    expect(sheetOpen(r)).toBe(false);
    expect(useAppStore.getState().language).toBe('en');
  });

  test('the selector keeps its 48 dp target, globe, label and chevron', async () => {
    const r = await renderHome();
    const selector = pressable(r, 'home-app-bar-language');
    expect(selector.props.accessibilityRole).toBe('button');
    expect(selector.props.accessibilityLabel).toBe(en.home.languageLabel);
    expect(selector.props.style).toMatchObject({ minHeight: 48 });
    expect(texts(r)).toContain('EN');
  });
});

describe('selecting a language', () => {
  test.each([
    ['si', si, 'සිං'],
    ['ta', ta, 'தமிழ்'],
  ] as const)('%s: the store, i18n, the App Bar label and the Home text all change, and the sheet closes', async (code, locale, shortLabel) => {
    const r = await renderHome();
    expect(texts(r)).toContain(en.home.newObservation);
    await press(r, 'home-app-bar-language');
    await press(r, `home-language-sheet-row-${code}`);
    expect(useAppStore.getState().language).toBe(code);
    expect(i18n.language).toBe(code);
    expect(sheetOpen(r)).toBe(false);
    const shown = texts(r);
    expect(shown).toContain(shortLabel);
    expect(shown).not.toContain('EN');
    expect(shown).toEqual(expect.arrayContaining([locale.home.newObservation, locale.home.drafts, locale.home.pendingSync]));
    expect(shown).not.toContain(en.home.newObservation);
    expect(pressable(r, 'home-app-bar-language').props.accessibilityLabel).toBe(locale.home.languageLabel);
    expect(pressable(r, 'home-app-bar-profile').props.accessibilityLabel).toBe(locale.home.profileLabel);
  });

  test('English can be chosen again after another language', async () => {
    const r = await renderHome();
    await press(r, 'home-app-bar-language');
    await press(r, 'home-language-sheet-row-si');
    await press(r, 'home-app-bar-language');
    await press(r, 'home-language-sheet-row-en');
    expect(useAppStore.getState().language).toBe('en');
    expect(texts(r)).toEqual(expect.arrayContaining(['EN', en.home.newObservation]));
    expect(sheetOpen(r)).toBe(false);
  });

  test('the sheet itself is translated in the new language the next time it opens', async () => {
    const r = await renderHome();
    await press(r, 'home-app-bar-language');
    await press(r, 'home-language-sheet-row-ta');
    await press(r, 'home-app-bar-language');
    expect(texts(r)).toEqual(expect.arrayContaining([ta.home.languageSheetTitle, ta.home.languageSheetNote]));
    // The language names stay in their own script whatever the UI language is.
    expect(texts(r)).toEqual(expect.arrayContaining(['English', 'සිංහල', 'தமிழ்']));
  });

  test('pressing the already-selected row changes nothing (the shared Selection Row ignores it; the scrim closes the sheet)', async () => {
    const r = await renderHome();
    await press(r, 'home-app-bar-language');
    await ReactTestRenderer.act(async () => {
      pressable(r, 'home-language-sheet-row-en').props.onPress({});
    });
    expect(useAppStore.getState().language).toBe('en');
    await press(r, 'home-language-sheet-scrim');
    expect(sheetOpen(r)).toBe(false);
  });
});

describe('selected-language indicator and accessibility', () => {
  test.each(['en', 'si', 'ta'] as const)('with %s active, only that row is selected and checked', async code => {
    await ReactTestRenderer.act(async () => {
      useAppStore.getState().setLanguage(code);
      await i18n.changeLanguage(code);
    });
    const r = await renderHome();
    await press(r, 'home-app-bar-language');
    for (const other of ['en', 'si', 'ta'] as const) {
      const row = r.root.findAll(
        n => n.props.testID === `home-language-sheet-row-${other}` && n.props.accessibilityRole === 'radio',
      );
      expect(row.length).toBeGreaterThan(0);
      expect(row[row.length - 1].props.accessibilityState).toMatchObject({ checked: other === code });
      expect(hostById(r, `home-language-sheet-check-${other}`).length).toBe(other === code ? 1 : 0);
    }
  });

  test('the dimmed area is a labelled button, and the options are a labelled radio group', async () => {
    const r = await renderHome();
    await press(r, 'home-app-bar-language');
    const scrim = pressable(r, 'home-language-sheet-scrim');
    expect(scrim.props.accessibilityRole).toBe('button');
    expect(scrim.props.accessibilityLabel).toBe(en.home.languageCloseSheet);
    const group = hostById(r, 'home-language-sheet-options')[0];
    expect(group.props.accessibilityRole).toBe('radiogroup');
    expect(group.props.accessibilityLabel).toBe(en.home.languageSheetTitle);
  });

  test('the note says only what is true: it does not claim the choice is saved', () => {
    for (const locale of [en, si, ta]) {
      expect(locale.home.languageSheetNote).toBe(locale.auth.language.sheetNote);
    }
    expect(en.home.languageSheetNote).not.toMatch(/kept on this device|saved|remember/i);
  });
});

describe('authentication and architecture are unchanged', () => {
  test('there is one language store: Home reads and writes the existing app store only', () => {
    const screen = source('features', 'home', 'screens', 'HomeScreen.tsx');
    expect(screen).toMatch(/useAppStore\(s => s\.setLanguage\)/);
    expect(screen).not.toMatch(/changeLanguage|i18n\.|[^.]create\(|zustand|useAuthStore/);
  });

  test('the shared selector and the auth sheet are the existing ones, and the sheet is not copied', () => {
    expect(source('features', 'home', 'screens', 'HomeScreen.tsx')).toMatch(
      /from '\.\.\/\.\.\/auth\/components\/LanguageSheet'/,
    );
    expect(source('features', 'home', 'components', 'HomeAppBar.tsx')).toMatch(/LanguageSelector/);
  });

  test('the auth language strings are consistent in count (92 after the 2026-11-25 removal of the Remember helper) and the three locales still match', () => {
    const count = (o: object): number =>
      Object.values(o).reduce<number>((n, v) => n + (typeof v === 'object' && v ? count(v) : 1), 0);
    expect(count(en.auth)).toBe(92);
    expect(count(si.auth)).toBe(92);
    expect(count(ta.auth)).toBe(92);
  });

  test('persistence lives in services/preferences only: no storage library in the store, the screen or the sheet', () => {
    for (const parts of [
      ['store', 'appStore.ts'],
      ['features', 'home', 'screens', 'HomeScreen.tsx'],
      ['features', 'auth', 'components', 'LanguageSheet.tsx'],
    ]) {
      expect(source(...parts).replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(
        /AsyncStorage|MMKV|SecureStore|Keychain|sqlite|localStorage/i,
      );
    }
    expect(source('store', 'appStore.ts')).toMatch(/saveLanguagePreference/);
  });
});
