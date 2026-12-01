/**
 * @format
 *
 * The external-map SAFETY GATE (`MAP_PREVIEW_ENABLED` in `services/map/mapConfig.ts`). Since 2026-11-23 the shipped value is
 * `true`, but ONLY for the owner's development-and-pilot sign-off (`MAP_PILOT_SIGNOFF` and `docs/MAP_SIGNOFF.md`). This suite:
 *   - protects the shipped value: it is a plain literal, it is on only together with the recorded sign-off, the allowed
 *     host is exactly the approved one, and the sign-off and host documents exist and say so;
 *   - keeps proving the DISABLED path (kept for any build that switches the gate off): with the gate forced off by a test-only
 *     mock, `MapPreview` is never mounted, MapLibre is never loaded, the style is never read, nothing is requested, a localized
 *     "not available yet" message is shown, and GPS, the evidence card, accuracy, retry and Next are unaffected.
 * MapLibre and the network are replaced by counters; no map, network, GPS or device is involved.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { CaptureLocationScreen } from '../screens/CaptureStepScreens';
import { LocationPreviewMap } from '../screens/LocationPreviewMap';
import { setCapturePorts } from '../capture/ports';
import type { LocationEvidence, LocationPort, LocationResult } from '../capture/ports';
import type { CaptureSession } from '../capture/session';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import { useAppStore } from '../../../store';
import { hostElements } from '../../../../test-utils/render';
import { LOCATION_DISCLOSURES, createDisclosedRenderer } from '../../../../test-utils/openDisclosures';

// Counters (names start with "mock" so the factories may use them). The REAL mapConfig values are used, with
// a read counter on the provider style URL.
let mockStyleUrlReads = 0;
jest.mock('../../../services/map/mapConfig', () => {
  const actual = jest.requireActual('../../../services/map/mapConfig');
  return {
    ...actual,
    // TEST ONLY: the disabled path below is exercised with the gate forced off. The shipped value is checked in 'the configuration'.
    MAP_PREVIEW_ENABLED: false,
    MAP_PROVIDER: {
      ...actual.MAP_PROVIDER,
      get styleUrl() {
        mockStyleUrlReads += 1;
        return actual.MAP_PROVIDER.styleUrl;
      },
    },
  };
});

let mockMapPreviewLoads = 0;
jest.mock('../../../services/map/MapPreview', () => {
  mockMapPreviewLoads += 1;
  return { MapPreview: () => null };
});

let mockMapLibreLoads = 0;
jest.mock('@maplibre/maplibre-react-native', () => {
  mockMapLibreLoads += 1;
  return { Map: () => null, Camera: () => null, Marker: () => null };
});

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

// Any network call from this suite is counted (and refused).
const net = globalThis as unknown as { fetch?: (...args: unknown[]) => unknown };
const originalFetch = net.fetch;
let networkCalls = 0;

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
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const textOf = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
  return found.length ? found[0].children.join('') : undefined;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
/** The value text of an evidence row (the row's testID is `<id>-value`). */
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
const port = (answer: LocationResult) => {
  const location: LocationPort = { requestLocation: jest.fn(async () => answer) };
  setCapturePorts({ location });
  return location;
};

const HATTON = { latitude: 6.8916, longitude: 80.5955 };
const DEVICE: LocationEvidence = { ...HATTON, accuracyMeters: 8, obtainedAt: 5000, deviceFixTime: 4000, source: 'device' };
const MANUAL: LocationEvidence = { latitude: 7.2906, longitude: 80.6337, obtainedAt: 6000, source: 'manual' };

/** Every map-related element a mounted or loading map could add. None may exist while the gate is off. */
const MAP_ONLY_IDS = [
  'maplibre-map',
  'maplibre-marker',
  'map-preview',
  'capture-map-loading',
  'capture-map-caption',
  'capture-map-attribution',
  'capture-map-attribution-links',
  'capture-map-attribution-link-0',
  'capture-map-attribution-link-1',
  'capture-map-retry',
  'capture-map-slow',
  'capture-map-error',
  'capture-map-offline',
  'capture-map-empty',
  'capture-map-invalid',
];

beforeEach(async () => {
  mockStyleUrlReads = 0;
  mockMapPreviewLoads = 0;
  mockMapLibreLoads = 0;
  networkCalls = 0;
  net.fetch = () => {
    networkCalls += 1;
    return Promise.reject(new Error('no network in tests'));
  };
  mockNavigate.mockClear();
  setCapturePorts(null);
  resetCaptureSession();
  await setLanguage('en');
});
afterEach(async () => {
  // The invariant of this whole file: nothing external was touched by ANY test.
  expect(mockMapPreviewLoads).toBe(0);
  expect(mockMapLibreLoads).toBe(0);
  expect(mockStyleUrlReads).toBe(0);
  expect(networkCalls).toBe(0);
  await t.unmountAll();
  net.fetch = originalFetch;
  setCapturePorts(null);
  resetCaptureSession();
  await setLanguage('en');
});

type ActualConfig = {
  MAP_PREVIEW_ENABLED: boolean;
  MAP_PILOT_SIGNOFF: { scope: string; approvedBy: string; date: string; provider: string; document: string; conditions: string[] };
  MAP_PROVIDER: { id: string; allowedHosts: string[] };
};
const actualConfig = () => jest.requireActual('../../../services/map/mapConfig') as ActualConfig;
const repoFile = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', ...parts), 'utf8');

describe('the configuration', () => {
  test('the shipped gate is ON only together with the recorded pilot sign-off', () => {
    const config = actualConfig();
    expect(config.MAP_PREVIEW_ENABLED).toBe(true);
    const signoff = config.MAP_PILOT_SIGNOFF;
    expect(signoff.scope).toBe('development and pilot only');
    expect(signoff.approvedBy.length).toBeGreaterThan(0);
    expect(signoff.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(signoff.provider).toBe(config.MAP_PROVIDER.id);
    expect(signoff.document).toBe('docs/MAP_SIGNOFF.md');
    expect(signoff.conditions.join('|')).toMatch(/privacy notice/);
    expect(signoff.conditions.join('|')).toMatch(/https only/);
    expect(signoff.conditions.join('|')).toMatch(/read-only/);
  });

  test('the sign-off document exists, states the scope and records the open items', () => {
    const doc = repoFile('docs', 'MAP_SIGNOFF.md');
    expect(doc).toMatch(/development and pilot only/i);
    expect(doc).toMatch(/OPEN ITEM/);
    expect(doc).toMatch(/usesCleartextTraffic/);
    expect(doc).toMatch(/not approved/i);
  });

  test('the allowed host is exactly the approved one, and the host list documents it', () => {
    const config = actualConfig();
    expect([...config.MAP_PROVIDER.allowedHosts]).toEqual(['tiles.openfreemap.org']);
    const hosts = repoFile('docs', 'MAP_HOSTS.md');
    for (const host of config.MAP_PROVIDER.allowedHosts) {
      expect(hosts).toContain(host);
    }
    expect(hosts).toMatch(/OPEN ITEM/);
  });

  test('it is a plain literal: no environment, build flag, __DEV__, platform or runtime switch can change it', () => {
    const source = code(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'services', 'map', 'mapConfig.ts'), 'utf8'));
    expect(source).toMatch(/export const MAP_PREVIEW_ENABLED = true as boolean;/);
    expect(source).not.toMatch(/process\.env|__DEV__|Platform|NativeModules|require\(|import |fetch\(|Config\b|AsyncStorage|Linking/);
  });

  test('only the configuration and the preview wrapper mention the gate, and nothing sets it', () => {
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });
    const sources = walk(path.join(__dirname, '..', '..', '..')).filter(f => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__'));
    const mentioning = sources.filter(f => /MAP_PREVIEW_ENABLED/.test(code(fs.readFileSync(f, 'utf8')))).map(f => f.split(/[\\/]/).pop());
    // ManualPin reads it too: with the gate off no pin is offered, so no map is mounted.
    expect(mentioning.sort()).toEqual(['LocationPreviewMap.tsx', 'ManualPin.tsx', 'mapConfig.ts']);
    const root = code(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'index.js'), 'utf8'));
    expect(root).not.toMatch(/MAP_PREVIEW_ENABLED|mapConfig/);
  });

  test('the preview wrapper does not import MapPreview or MapLibre: it loads MapPreview only on the enabled path', () => {
    const source = code(fs.readFileSync(path.join(__dirname, '..', 'screens', 'LocationPreviewMap.tsx'), 'utf8'));
    expect(source).not.toMatch(/^\s*import[^;]*MapPreview/m);
    expect(source).not.toMatch(/maplibre/i);
    expect(source.match(/require\('\.\.\/\.\.\/\.\.\/services\/map\/MapPreview'\)/g)).toHaveLength(1);
    // the gate decides before anything else: the disabled branch never reaches the loader
    expect(source).toMatch(/MAP_PREVIEW_ENABLED \? \(\s*<EnabledLocationPreviewMap[^>]*\/>\s*\) : \(\s*<MapPreviewDisabled \/>\s*\)/);
  });
});

describe('while the map is disabled', () => {
  test.each([
    ['no evidence', null],
    ['device GPS evidence', DEVICE],
    ['manual evidence', MANUAL],
    ['invalid evidence', { ...DEVICE, latitude: 99 }],
  ] as const)('%s: the message is shown and no map, loader, attribution or retry exists', async (_label, evidence) => {
    const r = await renderMap(evidence);
    expect(textOf(r, 'capture-map-disabled')).toBe('Map preview is not available yet.');
    expect(textOf(r, 'capture-map-title')).toBe(en.capture.location.map.title);
    for (const id of MAP_ONLY_IDS) {
      expect([id, has(r, id)]).toEqual([id, false]);
    }
    expect(mockMapPreviewLoads).toBe(0);
    expect(mockMapLibreLoads).toBe(0);
    expect(mockStyleUrlReads).toBe(0);
  });

  test('no loading indicator of any kind appears, and the card holds only its title and the message', async () => {
    const r = await renderMap(DEVICE);
    const ids = r.root.findAll(n => typeof n.type === 'string' && typeof n.props.testID === 'string').map(n => n.props.testID as string);
    expect(ids.filter(id => /load|spinner|progress|activity/i.test(id))).toEqual([]);
    expect(texts(r)).toEqual([en.capture.location.map.title, en.capture.location.map.disabled]);
  });

  test('the English wording is exactly the approved text', () => {
    expect(en.capture.location.map.disabled).toBe('Map preview is not available yet.');
  });

  test.each([
    ['si', si, 'සිතියම් පෙරදසුන දැනට ලබාගත නොහැක.'],
    ['ta', ta, 'வரைபட முன்னோட்டம் இப்போது கிடைக்கவில்லை.'],
  ] as const)('the message is localized (%s)', async (language, locale, expected) => {
    await setLanguage(language);
    const r = await renderMap(DEVICE);
    expect(locale.capture.location.map.disabled).toBe(expected);
    expect(textOf(r, 'capture-map-disabled')).toBe(expected);
    expect(textOf(r, 'capture-map-title')).toBe(locale.capture.location.map.title);
    expect(expected).not.toBe(en.capture.location.map.disabled);
  });

  test('the message follows a language change while it is on screen', async () => {
    const r = await renderMap(DEVICE);
    expect(textOf(r, 'capture-map-disabled')).toBe(en.capture.location.map.disabled);
    await setLanguage('si');
    expect(textOf(r, 'capture-map-disabled')).toBe(si.capture.location.map.disabled);
  });
});

describe('the Location step with the map disabled (GPS is unchanged)', () => {
  test('with no evidence: the disabled card, the empty state and the action are shown', async () => {
    await startAtLocation();
    const r = await renderScreen();
    expect(has(r, 'capture-map-disabled')).toBe(true);
    expect(has(r, 'capture-location-empty')).toBe(true);
    expect(has(r, 'capture-location-action')).toBe(true);
    expect(session().locationEvidence).toBeNull();
  });

  test('a GPS fix still records evidence and shows coordinates, source and accuracy beside the message', async () => {
    await startAtLocation();
    const location = port({ kind: 'located', evidence: DEVICE });
    const r = await renderScreen();
    await press(r, 'capture-location-action');
    expect(location.requestLocation).toHaveBeenCalledTimes(1);
    expect(session().locationEvidence).toEqual(DEVICE);
    expect(has(r, 'capture-location-attempt-located')).toBe(true);
    expect(valueOf(r, 'capture-location-latitude')).toBe(String(HATTON.latitude));
    expect(valueOf(r, 'capture-location-longitude')).toBe(String(HATTON.longitude));
    expect(valueOf(r, 'capture-location-source')).toBe(en.capture.location.source.device);
    expect(valueOf(r, 'capture-location-accuracy')).toBe('8 m');
    expect(has(r, 'capture-location-obtained-at')).toBe(true);
    expect(has(r, 'capture-location-device-fix-time')).toBe(true);
    expect(textOf(r, 'capture-map-disabled')).toBe(en.capture.location.map.disabled);
    for (const id of MAP_ONLY_IDS) {
      expect([id, has(r, id)]).toEqual([id, false]);
    }
  });

  test('a failed retry keeps the earlier evidence visible, and the map message stays the same', async () => {
    await startAtLocation();
    port({ kind: 'located', evidence: DEVICE });
    const r = await renderScreen();
    await press(r, 'capture-location-action');
    port({ kind: 'noFix' });
    await press(r, 'capture-location-action');
    expect(has(r, 'capture-location-attempt-noFix')).toBe(true);
    expect(session().locationEvidence).toEqual(DEVICE);
    expect(valueOf(r, 'capture-location-latitude')).toBe(String(HATTON.latitude));
    expect(has(r, 'capture-map-disabled')).toBe(true);
  });

  test('the message does not interfere with navigation: Next goes to Photos with or without evidence', async () => {
    await startAtLocation();
    const r = await renderScreen();
    await press(r, 'capture-next');
    expect(session().step).toBe('photos');
    expect(mockNavigate).toHaveBeenCalledWith('CapturePhotos');
  });

  test('Back and Next keep working after a fix, and the evidence survives the step change', async () => {
    await startAtLocation();
    port({ kind: 'located', evidence: DEVICE });
    const r = await renderScreen();
    await press(r, 'capture-location-action');
    await press(r, 'capture-next');
    expect(session().step).toBe('photos');
    expect(session().locationEvidence).toEqual(DEVICE);
  });

  test('the map card sits where it always did (first), so the layout is the same with the gate off', async () => {
    await startAtLocation();
    port({ kind: 'located', evidence: DEVICE });
    const r = await renderScreen();
    await press(r, 'capture-location-action');
    const order = r.root
      .findAll(
        n =>
          typeof n.type === 'string' &&
          ['capture-map', 'capture-location-action', 'capture-location-attempt-located', 'capture-place', 'capture-location-evidence'].includes(n.props.testID),
      )
      .map(n => n.props.testID as string);
    expect(order).toEqual(['capture-map', 'capture-location-action', 'capture-location-attempt-located', 'capture-place', 'capture-location-evidence']);
  });
});
