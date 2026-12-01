import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';

/**
 * C6.7: the `photoPreview.*` translations ("Captured photos (n)" screen and its removal dialog).
 *
 * English follows the verified Figma wording. SINHALA AND TAMIL ARE PROVISIONAL MACHINE DRAFTS: native-speaker review is
 * PENDING (recorded in the roadmap). These tests only guarantee structure: the same keys, the same placeholders, no empty
 * text, genuinely translated (not copied), and that every key the code uses exists in all three languages.
 */
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

type Tree = { [key: string]: string | Tree };
const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.entries(tree).reduce<Record<string, string>>((all, [key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? { ...all, [full]: value } : { ...all, ...flatten(value, full) };
  }, {});

const flat = { en: flatten(en.photoPreview as Tree), si: flatten(si.photoPreview as Tree), ta: flatten(ta.photoPreview as Tree) };
const placeholders = (text: string) => (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map(p => p.replace(/\s/g, '')).sort();

describe('photoPreview translations', () => {
  test('English, Sinhala and Tamil have EXACTLY the same keys (locale parity)', () => {
    expect(Object.keys(flat.si).sort()).toEqual(Object.keys(flat.en).sort());
    expect(Object.keys(flat.ta).sort()).toEqual(Object.keys(flat.en).sort());
    expect(Object.keys(flat.en).length).toBeGreaterThanOrEqual(30);
  });

  test('every text is non-empty, in every language', () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      for (const [key, text] of Object.entries(flat[lang])) {
        expect(text.trim().length).toBeGreaterThan(0);
        expect(`${lang}:${key}`).toBeTruthy();
      }
    }
  });

  test('every placeholder ({{count}}, {{current}}, {{total}}) is the same in all three languages for each key', () => {
    for (const key of Object.keys(flat.en)) {
      expect(placeholders(flat.si[key])).toEqual(placeholders(flat.en[key]));
      expect(placeholders(flat.ta[key])).toEqual(placeholders(flat.en[key]));
    }
    expect(placeholders(flat.en.title)).toEqual(['{{count}}']);
    expect(placeholders(flat.en.pager)).toEqual(['{{current}}', '{{total}}']);
  });

  test('Sinhala and Tamil are translations, not copies of the English text', () => {
    for (const key of Object.keys(flat.en)) {
      expect(flat.si[key]).not.toBe(flat.en[key]);
      expect(flat.ta[key]).not.toBe(flat.en[key]);
    }
  });

  test('the Figma wording is exact in English', () => {
    expect(flat.en.title).toBe('Captured photos ({{count}})');
    expect(flat.en.note).toBe('Photos shown belong to this observation only. Retake replaces only the selected photo; Remove removes only the selected photo.');
    expect(flat.en['removeDialog.title']).toBe('Remove this photo?');
    expect(flat.en['removeDialog.body']).toBe('It will be removed from this observation only. Your other photos are not affected.');
    expect(flat.en['removeDialog.bodyLast']).toBe('It will be removed from this observation only. Because it is the only photo, the camera will open empty.');
    expect(flat.en['removeDialog.confirm']).toBe('Remove photo');
    expect(flat.en['removeDialog.keep']).toBe('Keep photo');
    expect(flat.en.checkQuality).toBe('Check quality');
    expect(flat.en.mode).toBe('Mode: Specialized Capture');
  });

  test('"Check quality" is an enabled action now: it has a label in every language and no "not available yet" note remains', () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      expect(flat[lang].checkQuality.length).toBeGreaterThan(0);
      expect((flat[lang] as Record<string, string>).checkQualityUnavailable).toBeUndefined();
    }
  });

  test('EVERY photoPreview key used by the screen, the dialog or the route exists in all three languages', () => {
    const dir = path.join(__dirname, '..', 'camera');
    const used = new Set<string>();
    for (const file of ['CapturedPhotosScreen.tsx', 'RemovePhotoDialog.tsx', 'CapturedPhotosRoute.tsx']) {
      let source = '';
      try {
        source = fs.readFileSync(path.join(dir, file), 'utf8');
      } catch {
        continue; // the route file may not exist yet in an early step
      }
      for (const match of source.matchAll(/['"`]photoPreview\.([A-Za-z.]+)['"`]/g)) {
        used.add(match[1]);
      }
    }
    expect(used.size).toBeGreaterThan(15);
    for (const key of used) {
      for (const lang of ['en', 'si', 'ta'] as const) {
        expect(`${lang}:${key}:${flat[lang][key] !== undefined}`).toBe(`${lang}:${key}:true`);
      }
    }
  });

  test('every key defined is actually used somewhere (no dead translations)', () => {
    const dir = path.join(__dirname, '..', 'camera');
    let all = '';
    for (const file of ['CapturedPhotosScreen.tsx', 'RemovePhotoDialog.tsx', 'CapturedPhotosRoute.tsx', 'PhotoFullScreenViewer.tsx']) {
      try {
        all += fs.readFileSync(path.join(dir, file), 'utf8');
      } catch {
        // not created yet
      }
    }
    if (!all.includes('CapturedPhotosRoute') && !all.includes('photoPreview.')) {
      return;
    }
    const unused = Object.keys(flat.en).filter(key => !all.includes(`photoPreview.${key}`));
    expect(unused).toEqual([]);
  });
});
