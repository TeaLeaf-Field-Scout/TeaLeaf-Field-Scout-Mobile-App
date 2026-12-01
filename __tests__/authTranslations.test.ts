/**
 * @format
 */

import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

type Tree = { [key: string]: string | Tree };
const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.entries(tree).reduce<Record<string, string>>((acc, [key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? { ...acc, [full]: value } : { ...acc, ...flatten(value, full) };
  }, {});

const auth = { en: flatten(en.auth as Tree), si: flatten(si.auth as Tree), ta: flatten(ta.auth as Tree) };
const placeholders = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort();

describe('auth.* translations', () => {
  test('the three languages have exactly the same keys', () => {
    expect(Object.keys(auth.si).sort()).toEqual(Object.keys(auth.en).sort());
    expect(Object.keys(auth.ta).sort()).toEqual(Object.keys(auth.en).sort());
    expect(Object.keys(auth.en).length).toBeGreaterThan(60);
  });

  test('no value is empty', () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      for (const [key, value] of Object.entries(auth[lang])) {
        expect(`${lang}:${key}:${value.trim().length > 0}`).toBe(`${lang}:${key}:true`);
      }
    }
  });

  test('every {{placeholder}} matches across the languages', () => {
    for (const key of Object.keys(auth.en)) {
      expect(`${key}:${placeholders(auth.si[key])}`).toBe(`${key}:${placeholders(auth.en[key])}`);
      expect(`${key}:${placeholders(auth.ta[key])}`).toBe(`${key}:${placeholders(auth.en[key])}`);
    }
  });

  test('Sinhala and Tamil are in their own scripts (not copies of the English)', () => {
    const SINHALA = /[඀-෿]/;
    const TAMIL = /[஀-௿]/;
    for (const key of Object.keys(auth.en)) {
      expect(`${key}:${SINHALA.test(auth.si[key])}`).toBe(`${key}:true`);
      expect(`${key}:${TAMIL.test(auth.ta[key])}`).toBe(`${key}:true`);
    }
  });

  test('every auth key used by the authentication code exists', () => {
    const dir = path.join(__dirname, '..', 'src', 'features', 'auth');
    const walk = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(d, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });
    const used = new Set<string>();
    for (const file of walk(dir).filter(f => /\.tsx?$/.test(f))) {
      const text = fs.readFileSync(file, 'utf8');
      for (const match of text.matchAll(/['"`](auth\.[A-Za-z0-9_.]+)['"`]/g)) {
        used.add(match[1]);
      }
    }
    // The checklist builds its rule keys from the five rule ids.
    for (const id of ['minLength', 'uppercase', 'lowercase', 'digit', 'special']) {
      used.add(`auth.newPassword.rules.${id}`);
    }
    expect(used.size).toBeGreaterThan(50);
    for (const key of used) {
      const short = key.replace(/^auth\./, '');
      expect(`${key}:${short in auth.en}`).toBe(`${key}:true`);
    }
  });

  test('the Remember Me helper and its info sheet are gone (2026-11-25): the Remember row is the short label only', () => {
    for (const bundle of [en, si, ta]) {
      for (const key of ['rememberMeHelper', 'rememberInfoLabel', 'rememberInfoClose']) {
        expect(Object.keys(bundle.auth.login)).not.toContain(key);
      }
      expect(bundle.auth.login.rememberMe.length).toBeGreaterThan(0);
    }
  });

  test('the language sheet note is truthful: provisional, never approved', () => {
    expect(auth.en['language.sheetNote']).toBe('Some translations are provisional and may be refined.');
    for (const lang of ['en', 'si', 'ta'] as const) {
      expect(auth[lang]['language.sheetNote'].trim().length).toBeGreaterThan(10);
    }
    // The outdated Figma note must not come back.
    expect(auth.en['language.sheetNote']).not.toMatch(/in progress|not yet translated|stay in English/i);
    expect(auth.en['language.sheetNote']).not.toMatch(/approved|reviewed|verified/i);
  });

  test('both demonstration-only notices are present and non-empty in all three languages', () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      expect(auth[lang]['verify.demoNotice'].trim().length).toBeGreaterThan(10);
      expect(auth[lang]['success.demoNotice'].trim().length).toBeGreaterThan(10);
    }
    expect(auth.en['verify.demoNotice']).toBe('Demonstration only. No email was sent and no code is checked.');
    expect(auth.en['success.demoNotice']).toBe('Demonstration only. No password was changed.');
  });

  test('existing, non-auth translations are still present', () => {
    expect(en.tabs.home).toBe('Home');
    expect(Object.keys(en.tasks).length).toBeGreaterThan(20);
    expect(Object.keys(si.tasks)).toEqual(Object.keys(en.tasks));
    expect(Object.keys(ta.tasks)).toEqual(Object.keys(en.tasks));
  });

  test('Sinhala and Tamil keep the provisional review marker', () => {
    expect(si.meta.reviewStatus).toMatch(/PROVISIONAL/);
    expect(ta.meta.reviewStatus).toMatch(/PROVISIONAL/);
  });
});
