/**
 * @format
 *
 * Batch 2, item 1: "Select division" became the read-only "My Division" (PDF v1.9 s2: one fixed Division per worker, never chosen or
 * changed in the app). The route and the testIDs keep their names.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { MoreScreen } from '../src/features/more/screens/MoreScreen';
import { ScopeSelectScreen } from '../src/features/scope/screens/ScopeSelectScreen';
import { useAppStore } from '../src/store';
import { createTestRenderer, hostElements } from '../test-utils/render';

declare const __dirname: string;
jest.setTimeout(60000);

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), addListener: () => () => {} }),
  useRoute: () => ({ params: undefined }),
}));

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
const flush = async () => {
  for (let i = 0; i < 6; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};
afterEach(async () => {
  await t.unmountAll();
  await setLanguage('en');
});

const flatten = (o: unknown, out: string[] = []): string[] => {
  if (typeof o === 'string') out.push(o);
  else if (o && typeof o === 'object') Object.values(o).forEach(v => flatten(v, out));
  return out;
};

describe('My Division', () => {
  test('the route title, the More entry and the screen title say "My Division" in en, si and ta', async () => {
    expect(en.routes.scopeSelect).toBe('My Division');
    expect(si.routes.scopeSelect).not.toBe(en.routes.scopeSelect);
    expect(ta.routes.scopeSelect).not.toBe(en.routes.scopeSelect);
    for (const [language, bundle] of [['en', en], ['si', si], ['ta', ta]] as const) {
      await setLanguage(language);
      const more = await render(<MoreScreen />);
      expect(more.root.findAll(n => n.props.testID === 'more-scope' && typeof n.type === 'string')[0]).toBeTruthy();
      expect(texts(more)).toContain(bundle.routes.scopeSelect);
      await t.unmountAll();
      const screen = await render(<ScopeSelectScreen />);
      expect(texts(screen)).toContain(bundle.routes.scopeSelect);
      await t.unmountAll();
    }
  });

  test('the More entry still opens the same ScopeSelect route', async () => {
    const r = await render(<MoreScreen />);
    const row = r.root.findAll(n => n.props.testID === 'more-scope' && typeof n.props.onPress === 'function');
    await ReactTestRenderer.act(async () => row[row.length - 1].props.onPress({}));
    expect(mockNavigate).toHaveBeenCalledWith('ScopeSelect');
  });

  test('the screen is read-only: no picker, no radio, no choice control, and it says the division cannot be changed in the app', async () => {
    const r = await render(<ScopeSelectScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.scope.unavailableTitle, en.scope.unavailableBody]));
    expect(en.scope.unavailableBody).toMatch(/be changed in the app/);
    expect(r.root.findAll(n => n.props.accessibilityRole === 'radio' || n.props.accessibilityRole === 'combobox')).toHaveLength(0);
    expect(r.root.findAll(n => typeof n.props.onPress === 'function' && n.props.testID !== 'app-bar-back')).toHaveLength(0);
  });

  test('no "Select division" or "Choose division" wording is left in any language file', () => {
    for (const bundle of [en, si, ta]) {
      for (const text of flatten(bundle)) {
        expect(text).not.toMatch(/(select|choose|change|switch) (a |your |the )?division/i);
      }
    }
    expect(flatten(si).some(x => x.includes('කොට්ඨාශය තෝරන්න'))).toBe(false);
    expect(flatten(ta).some(x => x.includes('பிரிவைத் தேர்ந்தெடுக்கவும்'))).toBe(false);
  });

  test('the route and testIDs keep their names', () => {
    const fs = require('fs');
    const path = require('path');
    const routes = fs.readFileSync(path.join(__dirname, '..', 'src', 'navigation', 'routes.ts'), 'utf8');
    expect(routes).toMatch(/ScopeSelect: 'routes\.scopeSelect'/);
    const more = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'more', 'screens', 'MoreScreen.tsx'), 'utf8');
    expect(more).toMatch(/testID="more-scope"/);
  });
});
