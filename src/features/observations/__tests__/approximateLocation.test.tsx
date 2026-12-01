/**
 * @format
 *
 * F3.3-D1: the "Approximate location" section of the Location step, rendered with navigation
 * mocked. The bundled offline gazetteer is used for real lookups; test-local fake ports are used
 * for the loading and failure states. No network, GPS or device is involved.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import raw from '../place/data/lkGazetteer.json';
import { CaptureLocationScreen } from '../screens/CaptureStepScreens';
import { placeLanguageOf } from '../screens/ApproximateLocation';
import { parseGazetteer } from '../place/gazetteer';
import { setPlaceNamePort } from '../place/placeName';
import type { PlaceNamePort, PlaceNameResult } from '../place/placeName';
import { CAPTURE_STEPS } from '../capture/session';
import type { CaptureSession } from '../capture/session';
import {
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  resolveLocationAttempt,
  startCaptureSession,
  startLocationAttempt,
} from '../capture/useCaptureSession';
import { FLOW_ROUTE_NAMES } from '../../../navigation/routes';
import { useAppStore } from '../../../store';
import { hostElements } from '../../../../test-utils/render';
import { LOCATION_DISCLOSURES, createDisclosedRenderer } from '../../../../test-utils/openDisclosures';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: jest.fn(), addListener: jest.fn(() => () => {}) }),
}));

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer(...LOCATION_DISCLOSURES);
type Renderer = ReactTestRenderer.ReactTestRenderer;
const gazetteer = parseGazetteer(raw);

const flush = async () => {
  for (let i = 0; i < 8; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const render = async (): Promise<Renderer> => {
  const r = await t.render(
    <SafeAreaProvider>
      <CaptureLocationScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const textOf = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
  return found.length ? found[0].children.join('') : undefined;
};
const valueOf = (r: Renderer, id: string) => textOf(r, `${id}-value`);
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};
const session = (): CaptureSession => {
  const state = getCaptureState();
  if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
  return state.session;
};
const startAtLocation = async () => {
  await ReactTestRenderer.act(async () => {
    startCaptureSession();
    dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
  });
};
const withDevice = async (latitude: number, longitude: number) => {
  await ReactTestRenderer.act(async () => {
    const id = startLocationAttempt() as string;
    resolveLocationAttempt(id, {
      kind: 'located',
      evidence: { latitude, longitude, accuracyMeters: 8, obtainedAt: 5000, deviceFixTime: 4000, source: 'device' },
    });
  });
  await flush();
};
const fakePort = (result: PlaceNameResult | (() => Promise<PlaceNameResult>)): PlaceNamePort => ({
  lookup: jest.fn(async () => (typeof result === 'function' ? result() : result)),
});

const HATTON = { latitude: 6.8916, longitude: 80.5955 };
/** A place that has no Sinhala and no Tamil name and sits alone at its coordinates. */
const LACKING = gazetteer.places.find(
  p => !p.siName && !p.taName && gazetteer.places.filter(q => q.latitude === p.latitude && q.longitude === p.longitude).length === 1,
)!;

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  resetCaptureSession();
  setPlaceNamePort(null);
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  setPlaceNamePort(null);
  resetCaptureSession();
  await setLanguage('en');
});

describe('placement', () => {
  test('there is no section without evidence', async () => {
    await startAtLocation();
    const r = await render();
    expect(has(r, 'capture-place')).toBe(false);
    expect(has(r, 'capture-location-empty')).toBe(true);
  });

  test('the Recorded Location card is unchanged, and it now comes after the section', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    // The card keeps its title and rows exactly as before.
    expect(textOf(r, 'capture-location-evidence-title')).toBe(en.capture.location.evidenceTitle);
    expect(valueOf(r, 'capture-location-source')).toBe('Device GPS');
    expect(valueOf(r, 'capture-location-latitude')).toBe('6.8916');
    expect(valueOf(r, 'capture-location-longitude')).toBe('80.5955');
    expect(valueOf(r, 'capture-location-accuracy')).toBe('8 m');
    // Order in the rendered tree: the button, its feedback, the approximate place, then the Recorded Location card.
    const order = r.root
      .findAll(n => typeof n.type === 'string' && ['capture-location-attempt-located', 'capture-location-evidence', 'capture-place', 'capture-location-action'].includes(n.props.testID))
      .map(n => n.props.testID as string);
    expect(order).toEqual(['capture-location-action', 'capture-location-attempt-located', 'capture-place', 'capture-location-evidence']);
  });

  test('the section has a map-pin icon, a title and no map', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(has(r, 'capture-place-icon')).toBe(true);
    expect(textOf(r, 'capture-place-title')).toBe(en.capture.location.place.title);
    const source = code(fs.readFileSync(path.join(__dirname, '..', 'screens', 'ApproximateLocation.tsx'), 'utf8'));
    expect(source).not.toMatch(/MapView|maplibre|Marker|tile/i);
  });

  test('the six-step wizard and the routes are unchanged', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(texts(r)).toContain('Step 2 of 6 · Location');
    expect(CAPTURE_STEPS).toHaveLength(6);
    for (const name of ['CaptureLocation', 'CapturePhotos', 'CaptureDetails', 'CaptureReview']) {
      expect(FLOW_ROUTE_NAMES as readonly string[]).toContain(name);
    }
  });
});

describe('language', () => {
  test('English: the English name and the English district and province', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(textOf(r, 'capture-place-name')).toBe('Hatton');
    expect(textOf(r, 'capture-place-area')).toMatch(/Nuwara Eliya District/);
    expect(has(r, 'capture-place-language-unavailable')).toBe(false);
  });

  test('Sinhala: the Sinhala name, and no English district or province line', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    await setLanguage('si');
    const r = await render();
    expect(textOf(r, 'capture-place-name')).toBe('හැටන්');
    expect(textOf(r, 'capture-place-title')).toBe(si.capture.location.place.title);
    expect(has(r, 'capture-place-area')).toBe(false);
    expect(texts(r).join('|')).not.toMatch(/Nuwara Eliya|Hatton/);
  });

  test('Tamil: the Tamil name, and no English district or province line', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    await setLanguage('ta');
    const r = await render();
    expect(textOf(r, 'capture-place-name')).toBe('ஹட்டன்');
    expect(textOf(r, 'capture-place-title')).toBe(ta.capture.location.place.title);
    expect(has(r, 'capture-place-area')).toBe(false);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: a place with no name in that language says so and labels the Latin name; nothing is guessed', async (language, locale) => {
    await startAtLocation();
    await withDevice(LACKING.latitude, LACKING.longitude);
    await setLanguage(language);
    const r = await render();
    const notice = locale.capture.location.place.noNativeName.replace('{{language}}', locale.languages[language]);
    expect(textOf(r, 'capture-place-language-unavailable')).toBe(notice);
    expect(textOf(r, 'capture-place-latin-label')).toBe(locale.capture.location.place.latinNameLabel);
    expect(textOf(r, 'capture-place-name')).toBe(LACKING.latinName);
    expect(has(r, 'capture-place-area')).toBe(false);
  });

  test('English never shows the "no name" notice (the Latin name IS the English name)', async () => {
    await startAtLocation();
    await withDevice(LACKING.latitude, LACKING.longitude);
    const r = await render();
    expect(textOf(r, 'capture-place-name')).toBe(LACKING.latinName);
    expect(has(r, 'capture-place-language-unavailable')).toBe(false);
  });

  test('changing the language re-reads the name without losing the evidence', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(textOf(r, 'capture-place-name')).toBe('Hatton');
    const evidence = session().locationEvidence;
    await setLanguage('si');
    await flush();
    expect(textOf(r, 'capture-place-name')).toBe('හැටන්');
    expect(session().locationEvidence).toBe(evidence);
  });

  test('the language comes from the existing app language, not a new selector', () => {
    expect(placeLanguageOf('en')).toBe('en');
    expect(placeLanguageOf('si')).toBe('si');
    expect(placeLanguageOf('ta')).toBe('ta');
    expect(placeLanguageOf('si-LK')).toBe('si');
    expect(placeLanguageOf(undefined)).toBe('en');
    expect(placeLanguageOf('fr')).toBe('en');
  });
});

describe('states', () => {
  test('loading is shown while the lookup runs, then replaced by the name', async () => {
    let finish: (value: PlaceNameResult) => void = () => {};
    setPlaceNamePort(fakePort(() => new Promise<PlaceNameResult>(resolve => (finish = resolve))));
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(textOf(r, 'capture-place-loading')).toBe(en.capture.location.place.loading);
    expect(has(r, 'capture-place-name')).toBe(false);
    await ReactTestRenderer.act(async () => {
      finish({ kind: 'found', placeId: 'gn:x', source: 'geonames', distanceKm: 0.2, name: { status: 'inRequestedLanguage', language: 'en', text: 'Fake Town' }, area: { status: 'available', language: 'en', district: null, province: null } });
    });
    await flush();
    expect(has(r, 'capture-place-loading')).toBe(false);
    expect(textOf(r, 'capture-place-name')).toBe('Fake Town');
    expect(has(r, 'capture-place-area')).toBe(false);
  });

  test('no nearby place: an honest message, and the coordinates are untouched', async () => {
    await startAtLocation();
    await withDevice(5.0, 85.0);
    const r = await render();
    expect(textOf(r, 'capture-place-none')).toBe(en.capture.location.place.noNearby);
    expect(has(r, 'capture-place-name')).toBe(false);
    expect(valueOf(r, 'capture-location-latitude')).toBe('5');
    expect(session().locationEvidence).toMatchObject({ latitude: 5, longitude: 85, source: 'device' });
  });

  test.each([
    ['unavailable', { kind: 'unavailable' } as PlaceNameResult],
    ['invalid coordinates', { kind: 'invalidCoordinates' } as PlaceNameResult],
  ])('%s: the unavailable message is shown, and the evidence is unchanged', async (_label, result) => {
    setPlaceNamePort(fakePort(result));
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const evidence = session().locationEvidence;
    const r = await render();
    expect(textOf(r, 'capture-place-unavailable')).toBe(en.capture.location.place.unavailable);
    expect(valueOf(r, 'capture-location-latitude')).toBe('6.8916');
    expect(session().locationEvidence).toBe(evidence);
  });

  test('a port that throws or rejects ends as "unavailable", never a crash', async () => {
    setPlaceNamePort({
      lookup: jest.fn(() => Promise.reject(new Error('boom'))),
    });
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(has(r, 'capture-place-unavailable')).toBe(true);
  });

  test('a lookup failure never blocks Next', async () => {
    setPlaceNamePort(fakePort({ kind: 'unavailable' }));
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    await press(r, 'capture-next');
    expect(session().step).toBe('photos');
    expect(mockNavigate).toHaveBeenCalledWith('CapturePhotos');
  });

  test('a late answer after the screen has gone is ignored without errors', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    let finish: (value: PlaceNameResult) => void = () => {};
    setPlaceNamePort(fakePort(() => new Promise<PlaceNameResult>(resolve => (finish = resolve))));
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    await ReactTestRenderer.act(async () => {
      r.unmount();
    });
    await ReactTestRenderer.act(async () => {
      finish({ kind: 'unavailable' });
    });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('a new location replaces the name; an old lookup cannot overwrite it', async () => {
    const answers: Array<(value: PlaceNameResult) => void> = [];
    setPlaceNamePort(fakePort(() => new Promise<PlaceNameResult>(resolve => answers.push(resolve))));
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    await withDevice(7.2906, 80.6337);
    await flush();
    const found = (text: string): PlaceNameResult => ({
      kind: 'found',
      placeId: text,
      source: 'geonames',
      distanceKm: 0,
      name: { status: 'inRequestedLanguage', language: 'en', text },
      area: { status: 'available', language: 'en', district: null, province: null },
    });
    await ReactTestRenderer.act(async () => {
      answers[answers.length - 1](found('Newer'));
    });
    await ReactTestRenderer.act(async () => {
      answers[0](found('Older'));
    });
    await flush();
    expect(textOf(r, 'capture-place-name')).toBe('Newer');
  });
});

describe('wording and attribution', () => {
  test('the explanation says it is approximate and not an address, in every language', async () => {
    expect(en.capture.location.place.explanation).toMatch(/Approximate nearby place/);
    expect(en.capture.location.place.explanation).toMatch(/not a verified address/);
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    for (const [language, locale] of [['en', en], ['si', si], ['ta', ta]] as const) {
      await setLanguage(language);
      const r = await render();
      expect(textOf(r, 'capture-place-explanation')).toBe(locale.capture.location.place.explanation);
      await t.unmountAll();
    }
  });

  test('the place card text uses the owner-approved wording and never says "recorded coordinates"', () => {
    expect(en.capture.location.place.explanation).toBe(
      'Approximate nearby place based on your current location reading. This is not a verified address.',
    );
    for (const locale of [en, si, ta]) {
      expect(JSON.stringify(locale.capture.location.place)).not.toMatch(/recorded coordinates/i);
    }
  });

  test('the text never claims an exact address, a town the worker is in, or shows a distance', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    const place = texts(r).join('|');
    expect(place).not.toMatch(/\bkm\b|metres away|you are in|your town|exact/i);
    const copy = JSON.stringify(en.capture.location.place);
    expect(copy).not.toMatch(/\bkm\b|you are in|your town|exact address/i);
  });

  test('the GeoNames credit (CC BY 4.0) and the Wikidata credit are shown in every language', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    for (const [language, locale] of [['en', en], ['si', si], ['ta', ta]] as const) {
      await setLanguage(language);
      const r = await render();
      const credit = textOf(r, 'capture-place-attribution');
      expect(credit).toBe(locale.capture.location.place.attribution);
      expect(credit).toMatch(/GeoNames/);
      expect(credit).toMatch(/geonames\.org/);
      expect(credit).toMatch(/CC BY 4\.0/);
      expect(credit).toMatch(/Wikidata/);
      await t.unmountAll();
    }
  });
});

describe('localization resources', () => {
  const flatten = (value: unknown, prefix = ''): Record<string, string> =>
    Object.entries(value as Record<string, unknown>).reduce<Record<string, string>>((all, [key, item]) => {
      const name = prefix ? `${prefix}.${key}` : key;
      return typeof item === 'string' ? { ...all, [name]: item } : { ...all, ...flatten(item, name) };
    }, {});
  const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');

  test('every place key exists in English, Sinhala and Tamil, with the same placeholders, translated', () => {
    const base = flatten(en.capture.location.place);
    expect(Object.keys(base)).toHaveLength(8);
    for (const locale of [si, ta]) {
      const other = flatten(locale.capture.location.place);
      expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
      for (const key of Object.keys(base)) {
        expect(other[key].trim().length).toBeGreaterThan(0);
        expect(holes(other[key])).toBe(holes(base[key]));
        expect(other[key]).not.toBe(base[key]);
      }
    }
  });

  test('the component contains no hardcoded user-facing text', () => {
    const source = code(fs.readFileSync(path.join(__dirname, '..', 'screens', 'ApproximateLocation.tsx'), 'utf8'));
    expect(source).not.toMatch(/(title|body|label)=["'][A-Za-z]/);
    expect(source).not.toMatch(/>\s*[A-Z][a-z]+(\s[a-z]+)*\s*</);
    expect(source).toMatch(/t\('capture\.location\.place\./);
  });

  test('LocationEvidence is unchanged: no place or geocoding field was added to it', () => {
    const ports = code(fs.readFileSync(path.join(__dirname, '..', 'capture', 'ports.ts'), 'utf8'));
    const evidence = /export interface LocationEvidence \{([\s\S]*?)\n\}/.exec(ports)![1];
    expect(evidence).not.toMatch(/place|name|district|province|address/i);
    for (const field of ['latitude', 'longitude', 'accuracyMeters', 'obtainedAt', 'deviceFixTime', 'source']) {
      expect(evidence).toContain(field);
    }
  });
});
