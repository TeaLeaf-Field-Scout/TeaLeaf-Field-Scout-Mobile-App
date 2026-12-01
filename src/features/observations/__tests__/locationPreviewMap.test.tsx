/**
 * @format
 *
 * F3.3-D2: the map preview on the Location step. MapLibre is replaced by the Jest stand-in in
 * `__mocks__/@maplibre/maplibre-react-native.js`, which records the props it receives and lets the
 * tests trigger "loaded" and "failed". No map, network, GPS or device is involved.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { Icon } from '../../../components/common/Icon';
import { colors } from '../../../theme';
import { CaptureLocationScreen } from '../screens/CaptureStepScreens';
import { LocationPreviewMap } from '../screens/LocationPreviewMap';
import { BUNDLED_STYLES } from '../../../services/map/bundledStyles';
import { MAP_PROVIDER, MAP_SLOW_LOAD_MS } from '../../../services/map/mapConfig';
import type { LocationEvidence } from '../capture/ports';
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

// The external-map safety gate is OFF in the product (`MAP_PREVIEW_ENABLED = false`, see `mapGate.test.tsx`). This
// suite exercises the map code that stays in place for a FUTURE approved use, so it switches the gate on for the
// tests only, with MapLibre replaced by the Jest stand-in. It does not approve or enable anything in the app.
jest.mock('../../../services/map/mapConfig', () => ({
  ...jest.requireActual('../../../services/map/mapConfig'),
  MAP_PREVIEW_ENABLED: true,
}));

// The connection state is mocked here (the app registers no real source yet).
let mockConnectivity: 'online' | 'offline' | 'unknown' = 'unknown';
jest.mock('../../../services/connectivity', () => ({ useConnectivity: () => mockConnectivity }));

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: jest.fn(), addListener: jest.fn(() => () => {}) }),
}));

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string; readdirSync(dir: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean }[] };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

interface MockProps {
  mapStyle?: unknown;
  dragPan?: boolean;
  touchRotate?: boolean;
  touchPitch?: boolean;
  touchZoom?: boolean;
  doubleTapZoom?: boolean;
  attribution?: boolean;
  logo?: boolean;
  compass?: boolean;
  scaleBar?: boolean;
  androidView?: string;
  center?: [number, number];
  zoom?: number;
  lngLat?: [number, number];
  onDidFinishLoadingMap?: () => void;
  onDidFailLoadingMap?: () => void;
}
const maplibre = require('@maplibre/maplibre-react-native') as {
  __mock: { state: { maps: MockProps[]; cameras: MockProps[]; markers: MockProps[] }; last: (key: 'maps' | 'cameras' | 'markers') => MockProps; reset: () => void };
};
const mock = maplibre.__mock;

const t = createDisclosedRenderer(...LOCATION_DISCLOSURES);
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const renderScreen = async (): Promise<Renderer> => {
  const r = await t.render(
    <SafeAreaProvider>
      <CaptureLocationScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
};
const renderMap = async (evidence: LocationEvidence | null): Promise<Renderer> => {
  const r = await t.render(<LocationPreviewMap evidence={evidence} />);
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const textOf = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
  return found.length ? found[0].children.join('') : undefined;
};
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
const fire = async (name: 'onDidFinishLoadingMap' | 'onDidFailLoadingMap') => {
  await ReactTestRenderer.act(async () => {
    mock.last('maps')[name]?.();
  });
  await flush();
};

const HATTON = { latitude: 6.8916, longitude: 80.5955 };
const DEVICE: LocationEvidence = { ...HATTON, accuracyMeters: 8, obtainedAt: 5000, deviceFixTime: 4000, source: 'device' };
const MANUAL: LocationEvidence = { latitude: 7.2906, longitude: 80.6337, obtainedAt: 6000, source: 'manual' };

beforeEach(async () => {
  mock.reset();
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  resetCaptureSession();
  mockConnectivity = 'unknown';
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  mockConnectivity = 'unknown';
  resetCaptureSession();
  await setLanguage('en');
});

describe('showing the map', () => {
  test('valid GPS evidence shows the map, centred on the recorded coordinates, with the stock style', async () => {
    const r = await renderMap(DEVICE);
    expect(has(r, 'maplibre-map')).toBe(true);
    const map = mock.last('maps');
    // The style is the bundled copy (no remote style is loaded); its origin is still the stock Liberty style.
    expect(map.mapStyle).toBe(BUNDLED_STYLES[MAP_PROVIDER.id]);
    expect(MAP_PROVIDER.styleUrl).toBe('https://tiles.openfreemap.org/styles/liberty');
    expect(mock.last('cameras').center).toEqual([80.5955, 6.8916]);
    expect(mock.last('cameras').zoom).toBe(MAP_PROVIDER.previewZoom);
  });

  test('valid manual evidence shows the map and says the marker is a Manual Selection', async () => {
    const r = await renderMap(MANUAL);
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(textOf(r, 'capture-map-caption')).toBe('The marker shows the recorded location (Manual Selection).');
    expect(mock.last('markers').lngLat).toEqual([80.6337, 7.2906]);
  });

  test('Batch 5: the marker is the Figma manual pin (map-pin, 28 dp, green), not the red error colour', async () => {
    const r = await renderMap(MANUAL);
    const marker = r.root.findAll(n => typeof n.props.testID === 'string' && n.props.testID.endsWith('-marker'))[0];
    const icon = marker.findAllByType(Icon)[0];
    expect(icon.props.name).toBe('map-pin');
    expect(icon.props.size).toBe(28);
    expect(icon.props.color).toBe(colors.action.primary);
    expect(icon.props.color).not.toBe(colors.action.destructive);
  });

  test('device evidence is labelled Device GPS, never Manual Selection (and the reverse)', async () => {
    expect(textOf(await renderMap(DEVICE), 'capture-map-caption')).toContain('Device GPS');
    await t.unmountAll();
    expect(textOf(await renderMap(MANUAL), 'capture-map-caption')).not.toContain('Device GPS');
  });

  test('latitude and longitude are passed in the right order (longitude first), to the camera and the marker', async () => {
    await renderMap(DEVICE);
    expect(mock.last('cameras').center).toEqual([DEVICE.longitude, DEVICE.latitude]);
    expect(mock.last('markers').lngLat).toEqual([DEVICE.longitude, DEVICE.latitude]);
    expect(mock.last('cameras').center).not.toEqual([DEVICE.latitude, DEVICE.longitude]);
  });

  test('no evidence: an empty message, no map, and no made-up place', async () => {
    const r = await renderMap(null);
    expect(textOf(r, 'capture-map-empty')).toBe(en.capture.location.map.noLocation);
    expect(has(r, 'maplibre-map')).toBe(false);
    expect(mock.state.maps).toHaveLength(0);
    expect(has(r, 'capture-map-attribution')).toBe(false);
  });

  test.each([
    [{ ...DEVICE, latitude: 95 }],
    [{ ...DEVICE, latitude: -91 }],
    [{ ...DEVICE, longitude: 181 }],
    [{ ...DEVICE, longitude: -181 }],
    [{ ...DEVICE, latitude: Number.NaN }],
    [{ ...DEVICE, longitude: Number.POSITIVE_INFINITY }],
    [{ ...MANUAL, accuracyMeters: 5 }],
  ])('invalid evidence %j is refused: nothing is plotted', async evidence => {
    const r = await renderMap(evidence as LocationEvidence);
    expect(textOf(r, 'capture-map-invalid')).toBe(en.capture.location.map.invalidLocation);
    expect(mock.state.maps).toHaveLength(0);
    expect(mock.state.markers).toHaveLength(0);
  });

  test('the map is interactive for viewing only: no panning, rotating or tilting, and no built-in controls', async () => {
    await renderMap(DEVICE);
    const map = mock.last('maps');
    expect(map).toMatchObject({
      dragPan: false,
      touchRotate: false,
      touchPitch: false,
      touchZoom: true,
      doubleTapZoom: true,
      attribution: false,
      logo: false,
      compass: false,
      scaleBar: false,
      androidView: 'texture',
    });
  });

  test('the attribution is visible text, verbatim from the provider', async () => {
    const r = await renderMap(DEVICE);
    expect(MAP_PROVIDER.attribution.text).toBe('OpenFreeMap © OpenMapTiles Data from OpenStreetMap');
    expect(textOf(r, 'capture-map-attribution')).toBe(`Map: ${MAP_PROVIDER.attribution.text}`);
  });

  test('an unrelated re-render (a language change) does not re-centre the camera', async () => {
    await renderMap(DEVICE);
    const first = mock.last('cameras').center;
    const mounts = mock.state.maps.length;
    await setLanguage('si');
    await flush();
    expect(mock.last('cameras').center).toBe(first);
    expect(mock.state.maps.length).toBeGreaterThanOrEqual(mounts);
  });

  test('a new recorded location moves the map to it', async () => {
    const r = await renderMap(DEVICE);
    await ReactTestRenderer.act(async () => {
      r.update(<LocationPreviewMap evidence={MANUAL} />);
    });
    await flush();
    expect(mock.last('cameras').center).toEqual([MANUAL.longitude, MANUAL.latitude]);
  });
});

describe('loading, failure and offline', () => {
  test('loading is shown until the map reports it has loaded', async () => {
    const r = await renderMap(DEVICE);
    expect(textOf(r, 'capture-map-loading')).toBe(en.capture.location.map.loading);
    await fire('onDidFinishLoadingMap');
    expect(has(r, 'capture-map-loading')).toBe(false);
    expect(has(r, 'maplibre-map')).toBe(true);
  });

  test('a failure shows a localized error and a retry; the evidence card and place name stay functional', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const evidence = session().locationEvidence;
    const r = await renderScreen();
    await fire('onDidFailLoadingMap');
    expect(has(r, 'capture-map-error')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.location.map.failedTitle, en.capture.location.map.failedBody]));
    expect(has(r, 'maplibre-map')).toBe(false);
    expect(has(r, 'capture-map-caption')).toBe(false);
    // Everything above the map is unchanged and the evidence is untouched.
    expect(has(r, 'capture-location-evidence')).toBe(true);
    expect(textOf(r, 'capture-place-name')).toBe('Hatton');
    expect(session().locationEvidence).toBe(evidence);
  });

  test('a map failure never blocks the capture flow', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await renderScreen();
    await fire('onDidFailLoadingMap');
    await press(r, 'capture-next');
    expect(session().step).toBe('photos');
    expect(mockNavigate).toHaveBeenCalledWith('CapturePhotos');
  });

  test('while the map is still loading, GPS and Next keep working', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await renderScreen();
    expect(has(r, 'capture-map-loading')).toBe(true);
    await press(r, 'capture-location-action');
    expect(session().location.kind).toBe('unavailable');
    await press(r, 'capture-next');
    expect(session().step).toBe('photos');
  });

  test('"Try again" mounts a fresh map', async () => {
    const r = await renderMap(DEVICE);
    const first = mock.state.maps.length;
    await fire('onDidFailLoadingMap');
    await press(r, 'capture-map-retry');
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(mock.state.maps.length).toBeGreaterThan(first);
    expect(has(r, 'capture-map-error')).toBe(false);
    expect(has(r, 'capture-map-loading')).toBe(true);
  });

  describe('a map that never reports loaded (no connection: MapLibre keeps retrying and reports no failure)', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const wait = async (ms: number) => {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(ms);
      });
    };

    test('it says so after the patience period, keeps the map mounted and offers Try again', async () => {
      const r = await renderMap(DEVICE);
      await wait(MAP_SLOW_LOAD_MS - 1);
      expect(has(r, 'capture-map-slow')).toBe(false);
      expect(has(r, 'capture-map-loading')).toBe(true);
      await wait(1);
      expect(texts(r)).toEqual(expect.arrayContaining([en.capture.location.map.slowTitle, en.capture.location.map.slowBody]));
      expect(has(r, 'maplibre-map')).toBe(true);
      expect(has(r, 'capture-map-retry')).toBe(true);
      expect(has(r, 'capture-map-loading')).toBe(false);
      // No marker is claimed while no map is showing; the attribution stays.
      expect(has(r, 'capture-map-caption')).toBe(false);
      expect(has(r, 'capture-map-attribution')).toBe(true);
    });

    test('the hint goes away if the map loads after all, and is never shown for a map that loaded in time', async () => {
      const r = await renderMap(DEVICE);
      await wait(MAP_SLOW_LOAD_MS);
      expect(has(r, 'capture-map-slow')).toBe(true);
      await fire('onDidFinishLoadingMap');
      expect(has(r, 'capture-map-slow')).toBe(false);
      await t.unmountAll();
      const quick = await renderMap(DEVICE);
      await fire('onDidFinishLoadingMap');
      await wait(MAP_SLOW_LOAD_MS * 2);
      expect(has(quick, 'capture-map-slow')).toBe(false);
    });

    test('Try again mounts a fresh map and starts the wait again', async () => {
      const r = await renderMap(DEVICE);
      await wait(MAP_SLOW_LOAD_MS);
      const mounts = mock.state.maps.length;
      await press(r, 'capture-map-retry');
      expect(mock.state.maps.length).toBeGreaterThan(mounts);
      expect(has(r, 'capture-map-slow')).toBe(false);
      expect(has(r, 'capture-map-loading')).toBe(true);
      await wait(MAP_SLOW_LOAD_MS);
      expect(has(r, 'capture-map-slow')).toBe(true);
    });

    test('the slow hint never touches the evidence, GPS or Next', async () => {
      await startAtLocation();
      await withDevice(HATTON.latitude, HATTON.longitude);
      const evidence = session().locationEvidence;
      const r = await renderScreen();
      await wait(MAP_SLOW_LOAD_MS);
      expect(has(r, 'capture-map-slow')).toBe(true);
      expect(has(r, 'capture-location-evidence')).toBe(true);
      expect(session().locationEvidence).toBe(evidence);
      await press(r, 'capture-next');
      expect(session().step).toBe('photos');
    });

    test('the wait is started only for a mounted map (not for the empty, invalid or offline states), and is cancelled on unmount', async () => {
      // Other libraries keep timers of their own, so compare the states with each other. Nothing is opened: an open sheet has timers too.
      t.setAutoOpen(false);
      const countFor = async (evidence: LocationEvidence | null) => {
        await t.unmountAll();
        jest.clearAllTimers();
        await renderMap(evidence);
        const count = jest.getTimerCount();
        await t.unmountAll();
        return { count, after: jest.getTimerCount() };
      };
      const empty = await countFor(null);
      const invalid = await countFor({ ...DEVICE, latitude: 99 });
      mockConnectivity = 'offline';
      const offline = await countFor(DEVICE);
      mockConnectivity = 'unknown';
      const mounted = await countFor(DEVICE);
      expect(invalid.count).toBe(empty.count);
      expect(offline.count).toBe(empty.count);
      expect(mounted.count).toBe(empty.count + 1);
      // Unmounting removes it again.
      expect(mounted.after).toBe(empty.after);
      t.setAutoOpen(true);
    });

    test('the hint is localized (si, ta)', async () => {
      for (const [language, locale] of [['si', si], ['ta', ta]] as const) {
        await setLanguage(language);
        const r = await renderMap(DEVICE);
        await wait(MAP_SLOW_LOAD_MS);
        expect(texts(r)).toEqual(expect.arrayContaining([locale.capture.location.map.slowTitle, locale.capture.location.map.slowBody]));
        await t.unmountAll();
      }
    });
  });

  test('offline (and not yet loaded): an honest message, no map is mounted, nothing is claimed to work offline', async () => {
    mockConnectivity = 'offline';
    const r = await renderMap(DEVICE);
    expect(textOf(r, 'capture-map-offline')).toBe(en.capture.location.map.offline);
    expect(mock.state.maps).toHaveLength(0);
    expect(en.capture.location.map.offline).toMatch(/can’t load without an internet connection/);
    expect(JSON.stringify(en.capture.location.map)).not.toMatch(/works offline|offline map|downloaded/i);
  });

  test('a map that is already showing stays when the connection drops', async () => {
    const r = await renderMap(DEVICE);
    await fire('onDidFinishLoadingMap');
    mockConnectivity = 'offline';
    await ReactTestRenderer.act(async () => {
      r.update(<LocationPreviewMap evidence={DEVICE} />);
    });
    await flush();
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(has(r, 'capture-map-offline')).toBe(false);
  });

  test('map events never change the recorded location or the attempt state', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    await renderScreen();
    const before = session();
    await fire('onDidFinishLoadingMap');
    await fire('onDidFailLoadingMap');
    expect(session().locationEvidence).toBe(before.locationEvidence);
    expect(session().location).toBe(before.location);
    expect(session().photos).toBe(before.photos);
  });
});

describe('with the Location step', () => {
  test('the map is at the top, above the button, the Approximate Location section and the Recorded Location card', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await renderScreen();
    const order = r.root
      .findAll(
        n =>
          typeof n.type === 'string' &&
          ['capture-location-attempt-located', 'capture-location-evidence', 'capture-place', 'capture-map', 'capture-location-action'].includes(n.props.testID),
      )
      .map(n => n.props.testID as string);
    expect(order).toEqual(['capture-map', 'capture-location-action', 'capture-location-attempt-located', 'capture-place', 'capture-location-evidence']);
    expect(textOf(r, 'capture-location-evidence-title')).toBe(en.capture.location.evidenceTitle);
    expect(textOf(r, 'capture-place-title')).toBe(en.capture.location.place.title);
  });

  test('with no evidence the Location step shows the empty map card and still no fabricated location', async () => {
    await startAtLocation();
    const r = await renderScreen();
    expect(has(r, 'capture-map-empty')).toBe(true);
    expect(has(r, 'capture-location-empty')).toBe(true);
    expect(mock.state.maps).toHaveLength(0);
    expect(session().locationEvidence).toBeNull();
  });

  test('a failed GPS retry keeps the previous evidence and the map keeps showing it', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await renderScreen();
    const center = mock.last('cameras').center;
    await ReactTestRenderer.act(async () => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'noFix' });
    });
    await flush();
    expect(has(r, 'capture-location-attempt-noFix')).toBe(true);
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(mock.last('cameras').center).toEqual(center);
    expect(session().locationEvidence).toMatchObject({ latitude: HATTON.latitude, longitude: HATTON.longitude, source: 'device' });
  });

  test('a successful new fix moves the map to the new evidence', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    await renderScreen();
    await withDevice(7.2906, 80.6337);
    expect(mock.last('cameras').center).toEqual([80.6337, 7.2906]);
  });

  test('the six-step wizard and the routes are unchanged', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await renderScreen();
    expect(texts(r)).toContain('Step 2 of 6 · Location');
    expect(CAPTURE_STEPS).toHaveLength(6);
    for (const name of ['CaptureLocation', 'CapturePhotos', 'CaptureDetails', 'CaptureReview']) {
      expect(FLOW_ROUTE_NAMES as readonly string[]).toContain(name);
    }
  });
});

describe('localization', () => {
  const flatten = (value: unknown, prefix = ''): Record<string, string> =>
    Object.entries(value as Record<string, unknown>).reduce<Record<string, string>>((all, [key, item]) => {
      const name = prefix ? `${prefix}.${key}` : key;
      return typeof item === 'string' ? { ...all, [name]: item } : { ...all, ...flatten(item, name) };
    }, {});
  const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');

  test('every map key exists in English, Sinhala and Tamil, with the same placeholders, translated', () => {
    const base = flatten(en.capture.location.map);
    expect(Object.keys(base)).toHaveLength(20);
    for (const locale of [si, ta]) {
      const other = flatten(locale.capture.location.map);
      expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
      for (const key of Object.keys(base)) {
        expect(other[key].trim().length).toBeGreaterThan(0);
        expect(holes(other[key])).toBe(holes(base[key]));
        expect(other[key]).not.toBe(base[key]);
      }
    }
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('the map states follow the app language (%s)', async (language, locale) => {
    await setLanguage(language);
    const r = await renderMap(DEVICE);
    expect(textOf(r, 'capture-map-title')).toBe(locale.capture.location.map.title);
    expect(textOf(r, 'capture-map-loading')).toBe(locale.capture.location.map.loading);
    expect(textOf(r, 'capture-map-caption')).toBe(
      locale.capture.location.map.markerCaption.replace('{{source}}', locale.capture.location.source.device),
    );
    expect(textOf(r, 'capture-map-attribution')).toBe(locale.capture.location.map.attribution.replace('{{credits}}', MAP_PROVIDER.attribution.text));
    await fire('onDidFailLoadingMap');
    expect(texts(r)).toEqual(expect.arrayContaining([locale.capture.location.map.failedTitle, locale.capture.location.map.failedBody]));
    expect(textOf(r, 'capture-map-title')).not.toBe(en.capture.location.map.title);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('the empty, invalid and offline messages are localized (%s)', async (language, locale) => {
    await setLanguage(language);
    expect(textOf(await renderMap(null), 'capture-map-empty')).toBe(locale.capture.location.map.noLocation);
    await t.unmountAll();
    expect(textOf(await renderMap({ ...DEVICE, latitude: 99 }), 'capture-map-invalid')).toBe(locale.capture.location.map.invalidLocation);
    await t.unmountAll();
    mockConnectivity = 'offline';
    expect(textOf(await renderMap(DEVICE), 'capture-map-offline')).toBe(locale.capture.location.map.offline);
  });

  test('the components contain no hardcoded user-facing text', () => {
    const source = code(fs.readFileSync(path.join(__dirname, '..', 'screens', 'LocationPreviewMap.tsx'), 'utf8'));
    expect(source).not.toMatch(/(title|body|label)=["'][A-Za-z]/);
    expect(source).not.toMatch(/>\s*[A-Z][a-z]+(\s[a-z]+)*\s*</);
    expect(source).toMatch(/t\('capture\.location\.map\./);
  });
});

describe('scope and safety', () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  const sources = walk(path.join(__dirname, '..', '..', '..')).filter(f => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__'));

  test('only MapPreview.tsx and the Inspection pin picker import MapLibre', () => {
    const importers = sources.filter(f => /@maplibre\/maplibre-react-native/.test(code(fs.readFileSync(f, 'utf8'))));
    expect(importers.map(f => f.split(/[\\/]/).pop()).sort()).toEqual(['MapPinPicker.tsx', 'MapPreview.tsx']);
  });

  test('the style URL lives in one file only, and the public OSM tile servers are never referenced', () => {
    const holders = sources.filter(f => /tiles\.openfreemap\.org/.test(code(fs.readFileSync(f, 'utf8'))));
    expect(holders.map(f => f.split(/[\\/]/).pop())).toEqual(['mapConfig.ts']);
    for (const file of sources) {
      expect(code(fs.readFileSync(file, 'utf8'))).not.toMatch(/tile\.openstreetmap\.org|\.tile\.openstreetmap/);
    }
  });

  test('the map code reads evidence only: it cannot request GPS, change the session, pick a pin or download maps', () => {
    const files = [
      path.join(__dirname, '..', 'screens', 'LocationPreviewMap.tsx'),
      path.join(__dirname, '..', '..', '..', 'services', 'map', 'MapPreview.tsx'),
      path.join(__dirname, '..', '..', '..', 'services', 'map', 'mapConfig.ts'),
    ];
    for (const file of files) {
      const text = code(fs.readFileSync(file, 'utf8'));
      expect(text).not.toMatch(
        /dispatchCapture|manualLocationSelected|startLocationAttempt|resolveLocationAttempt|requestDeviceLocation|PermissionsAndroid|Geolocation|OfflineManager|AsyncStorage|MMKV|sqlite|fetch\(|XMLHttpRequest|nominatim|onPress=\{[^}]*(dispatch|evidence)/i,
      );
    }
  });

  test('the capture reducer, session and ports were not changed by the map', () => {
    for (const file of ['captureReducer.ts', 'session.ts', 'ports.ts', 'useCaptureSession.ts', 'locationEvidence.ts']) {
      expect(code(fs.readFileSync(path.join(__dirname, '..', 'capture', file), 'utf8'))).not.toMatch(/maplibre|MapPreview|LocationPreviewMap|openfreemap/i);
    }
  });
});
