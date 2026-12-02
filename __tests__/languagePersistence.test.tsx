/**
 * @format
 *
 * BUG-17: the saved language preference (AsyncStorage, language only). English is the first-launch default, a saved
 * Sinhala or Tamil choice is restored before the first screen, bad or failing storage falls back to English, and
 * nothing but the language is ever written.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { AppProviders } from '../src/app/providers/AppProviders';
import { useAppStore } from '../src/store';
import {
  LANGUAGE_STORAGE_KEY,
  loadLanguagePreference,
  saveLanguagePreference,
} from '../src/services/preferences/languagePreference';
import { useLanguageHydration } from '../src/services/preferences/useLanguageHydration';
import { createTestRenderer, hostElements } from '../test-utils/render';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string; readdirSync(dir: string, opts: { withFileTypes: true }): { name: string; isDirectory(): boolean }[] };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');

const t = createTestRenderer();
const flush = async () => {
  for (let i = 0; i < 8; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};

/** Mimics App: nothing until the saved language is applied, then a screen that shows translated text. */
function Gate() {
  const ready = useLanguageHydration();
  const { t: tr } = useTranslation();
  return ready ? <Text testID="shown">{tr('capture.start')}</Text> : <Text testID="blank">loading</Text>;
}
const shown = (r: ReactTestRenderer.ReactTestRenderer) => hostElements(r, 'Text').map(n => n.children.join(''));

beforeEach(async () => {
  await AsyncStorage.clear();
  await ReactTestRenderer.act(async () => {
    useAppStore.setState({ language: 'en' });
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
});

describe('restoring the language at start-up', () => {
  test('1. no saved preference: English', async () => {
    expect(await loadLanguagePreference()).toBe('en');
    const r = await t.render(<Gate />);
    await flush();
    expect(shown(r)).toEqual([en.capture.start]);
    expect(useAppStore.getState().language).toBe('en');
  });

  test('2. a saved Sinhala preference is restored before the first screen', async () => {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, 'si');
    const r = await t.render(<Gate />);
    await flush();
    expect(shown(r)).toEqual([si.capture.start]);
    expect(useAppStore.getState().language).toBe('si');
    expect(i18n.language).toBe('si');
  });

  test('3. a saved Tamil preference is restored', async () => {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, 'ta');
    const r = await t.render(<Gate />);
    await flush();
    expect(shown(r)).toEqual([ta.capture.start]);
    expect(useAppStore.getState().language).toBe('ta');
  });

  test('5. a missing, invalid or corrupted saved value falls back to English', async () => {
    for (const bad of ['fr', '', 'EN', 'si ', '{"language":"si"}', 'null', '\u0000', 'x'.repeat(5000)]) {
      await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, bad);
      expect(await loadLanguagePreference()).toBe('en');
    }
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
    const r = await t.render(<Gate />);
    await flush();
    expect(shown(r)).toEqual([en.capture.start]);
  });

  test('6. a storage read failure falls back to English and the app still starts', async () => {
    // Once per read below (not spyOn: restoring a spy would wipe the library mock's own implementation).
    const getItem = AsyncStorage.getItem as jest.Mock;
    getItem.mockRejectedValueOnce(new Error('disk read failed')).mockRejectedValueOnce(new Error('disk read failed'));
    expect(await loadLanguagePreference()).toBe('en');
    const r = await t.render(<Gate />);
    await flush();
    expect(shown(r)).toEqual([en.capture.start]);
  });
});

describe('saving the language', () => {
  test('4. choosing a language saves it, and a later launch restores it', async () => {
    useAppStore.getState().setLanguage('ta');
    await flush();
    expect(await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ta');
    useAppStore.getState().setLanguage('si');
    await flush();
    expect(await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('si');
    // "Restart": reset the in-memory state, then start again.
    await ReactTestRenderer.act(async () => {
      useAppStore.setState({ language: 'en' });
      await i18n.changeLanguage('en');
    });
    const r = await t.render(<Gate />);
    await flush();
    expect(shown(r)).toEqual([si.capture.start]);
  });

  test('7. a storage write failure never crashes and the language still changes for this session', async () => {
    const setItem = AsyncStorage.setItem as jest.Mock;
    setItem.mockRejectedValueOnce(new Error('disk full')).mockRejectedValueOnce(new Error('disk full'));
    expect(await saveLanguagePreference('si')).toBe(false);
    expect(() => useAppStore.getState().setLanguage('ta')).not.toThrow();
    await flush();
    expect(useAppStore.getState().language).toBe('ta');
  });

  test('only the language is ever written: no worker, password or other key', async () => {
    useAppStore.getState().setLanguage('si');
    await flush();
    expect(await AsyncStorage.getAllKeys()).toEqual([LANGUAGE_STORAGE_KEY]);
    expect(await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('si');
  });

  test('AsyncStorage is used by the language preference file and the remembered Worker ID file (a non-secret identifier) and nothing else in src', () => {
    const users: string[] = [];
    const walk = (dir: string) => {
      for (const e of nodeFs.readdirSync(dir, { withFileTypes: true })) {
        const p = nodePath.join(dir, e.name);
        if (e.isDirectory()) {
          if (e.name !== '__tests__') {
            walk(p);
          }
        } else if (/\.tsx?$/.test(e.name) && nodeFs.readFileSync(p, 'utf8').includes('async-storage')) {
          users.push(e.name);
        }
      }
    };
    walk(nodePath.join(__dirname, '..', 'src'));
    // debugRuntime.ts (src/dev/db) is the debug-only workspace registry store; it is never part of a release bundle (designKit.test.tsx).
    expect([...users].sort()).toEqual(['debugRuntime.ts', 'languagePreference.ts', 'rememberedWorkerId.ts']);
  });
});

describe('switching while the app is running, and offline', () => {
  test('8. the screen updates at once when the language changes', async () => {
    const r = await t.render(
      <AppProviders>
        <Gate />
      </AppProviders>,
    );
    await flush();
    expect(shown(r)).toEqual([en.capture.start]);
    await ReactTestRenderer.act(async () => {
      useAppStore.getState().setLanguage('si');
    });
    await flush();
    expect(shown(r)).toEqual([si.capture.start]);
    await ReactTestRenderer.act(async () => {
      useAppStore.getState().setLanguage('ta');
    });
    await flush();
    expect(shown(r)).toEqual([ta.capture.start]);
  });

  test('9. it works with no network at all', async () => {
    const fetchSpy = jest.fn(() => Promise.reject(new Error('offline')));
    (globalThis as unknown as { fetch: unknown }).fetch = fetchSpy;
    useAppStore.getState().setLanguage('ta');
    await flush();
    expect(await loadLanguagePreference()).toBe('ta');
    expect(fetchSpy).not.toHaveBeenCalled();
    const text = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', 'services', 'preferences', 'languagePreference.ts'), 'utf8');
    expect(text).not.toMatch(/fetch\(|XMLHttpRequest|NetInfo/);
  });

  test('every supported language has the same translated start action key (regression)', () => {
    for (const locale of [en, si, ta]) {
      expect(locale.capture.start.length).toBeGreaterThan(0);
    }
  });
});
