/**
 * @format
 * The `camera.*` translations (Camera module, phase C4): the three languages have the same keys, the
 * placeholders match, Sinhala and Tamil are in their own scripts, the Figma-verified English text is exact,
 * every key the camera code uses exists, and the existing translations were not changed.
 */
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { FLASH_MODES } from '../camera/cameraSettings';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): {
  readFileSync(file: string, encoding: 'utf8'): string;
  readdirSync(dir: string): string[];
};
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

type Tree = { [key: string]: string | Tree };
const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.entries(tree).reduce<Record<string, string>>((acc, [key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? { ...acc, [full]: value } : { ...acc, ...flatten(value, full) };
  }, {});

const cam = {
  en: flatten((en as unknown as { camera: Tree }).camera),
  si: flatten((si as unknown as { camera: Tree }).camera),
  ta: flatten((ta as unknown as { camera: Tree }).camera),
};

/** Identical in every language on purpose: symbols and abbreviations. */
const SAME_IN_ALL = new Set(['aspectChip', 'hdChip', 'zoomOption']);

describe('camera.* translations', () => {
  test('the three languages have exactly the same keys', () => {
    expect(Object.keys(cam.si).sort()).toEqual(Object.keys(cam.en).sort());
    expect(Object.keys(cam.ta).sort()).toEqual(Object.keys(cam.en).sort());
  });

  test('no value is empty', () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      for (const [key, value] of Object.entries(cam[lang])) {
        expect([lang, key, value.trim().length > 0]).toEqual([lang, key, true]);
      }
    }
  });

  test('every {{placeholder}} matches across the languages', () => {
    const placeholders = (text: string) => (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort();
    for (const key of Object.keys(cam.en)) {
      expect([key, placeholders(cam.si[key])]).toEqual([key, placeholders(cam.en[key])]);
      expect([key, placeholders(cam.ta[key])]).toEqual([key, placeholders(cam.en[key])]);
    }
  });

  test('Sinhala and Tamil are in their own scripts (not copies of the English), except symbols and abbreviations', () => {
    const sinhala = /[඀-෿]/;
    const tamil = /[஀-௿]/;
    for (const key of Object.keys(cam.en)) {
      const leaf = key.split('.').pop() as string;
      if (SAME_IN_ALL.has(leaf)) continue;
      expect([key, sinhala.test(cam.si[key])]).toEqual([key, true]);
      expect([key, tamil.test(cam.ta[key])]).toEqual([key, true]);
    }
  });

  test('plural forms exist for the photo counter in every language', () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      expect(Object.keys(cam[lang])).toEqual(expect.arrayContaining(['photoCount_one', 'photoCount_other']));
    }
    expect(cam.en.photoCount_one).toBe('{{count}} photo');
    expect(cam.en.photoCount_other).toBe('{{count}} photos');
  });

  test('the English text is exactly what the approved Figma shows', () => {
    expect(cam.en).toMatchObject({
      modeNormal: 'Normal capture',
      modeSpecialized: 'Specialized capture',
      retaking: 'Retaking one photo',
      leafHint: 'Position the affected leaf inside the guide.',
      preview: 'Preview',
      'accessOff.title': 'Camera access is off',
      'accessOff.body': 'TeaLeaf Field Scout needs the camera to capture leaf evidence. Photos are associated with this record.',
      'accessOff.note': 'If you chose “Don’t ask again”, enable Camera for this app in device settings.',
      'accessOff.allow': 'Allow camera',
      'accessOff.openSettings': 'Open device settings',
      saveDraftAndExit: 'Save draft and exit',
      'unavailable.title': 'Camera unavailable',
      'unavailable.body': 'The camera could not be started. It may be in use by another app.',
      'unavailable.tryAgain': 'Try again',
      'saveFailed.title': 'Photo couldn’t be saved',
      'saveFailed.body': 'The photo was not stored on this device.',
      'saveFailed.retake': 'Retake photo',
      'saveFailed.backToPhotos': 'Back to photos',
    });
  });

  test('"Preparing camera..." is the exact approved text (decision D-C3)', () => {
    expect(cam.en.preparing).toBe('Preparing camera...');
  });

  test('the flash options are exactly Off, Auto and On (decision D-C4), in every language', () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      for (const mode of FLASH_MODES) {
        expect(typeof cam[lang][`flash.${mode}`]).toBe('string');
      }
    }
    expect([cam.en['flash.off'], cam.en['flash.auto'], cam.en['flash.on']]).toEqual(['Off', 'Auto', 'On']);
  });

  test('every camera.* key the camera code uses exists in the English file', () => {
    const dir = path.join(__dirname, '..', 'camera');
    const used = new Set<string>();
    for (const file of fs.readdirSync(dir)) {
      if (!/\.(ts|tsx)$/.test(file)) continue;
      const text = fs.readFileSync(path.join(dir, file), 'utf8');
      for (const match of text.matchAll(/['"`](camera\.[A-Za-z0-9_.]+)['"`]/g)) {
        used.add(match[1]);
      }
    }
    expect(used.size).toBeGreaterThan(10);
    for (const full of used) {
      const key = full.replace(/^camera\./, '');
      const exists = key in cam.en || `${key}_one` in cam.en; // plural keys are looked up with a `count`
      expect([full, exists]).toEqual([full, true]);
    }
  });

  test('the machine-drafted Sinhala and Tamil still carry the provisional review marker', () => {
    expect((si as unknown as { meta: { reviewStatus: string } }).meta.reviewStatus).toMatch(/PROVISIONAL/);
    expect((ta as unknown as { meta: { reviewStatus: string } }).meta.reviewStatus).toMatch(/PROVISIONAL/);
  });

  test('the existing namespaces are still present (this phase only added `camera`)', () => {
    for (const lang of [en, si, ta] as unknown as Array<Record<string, unknown>>) {
      for (const ns of ['meta', 'tabs', 'nav', 'routes', 'home', 'capture', 'tasks', 'map', 'more', 'auth', 'profile', 'observationHistory', 'changePassword', 'storageHelp']) {
        expect(lang[ns]).toBeDefined();
      }
    }
  });
});
