/**
 * @format
 *
 * IMP-1 and IMP-2 (Map Preview): the map provider is isolated to the map configuration and rendering layer.
 *
 * The map preview is tested with the REAL provider configuration and with a replacement configuration. The
 * replacement is a TEST FIXTURE on a reserved `.test` address, not a map provider: nothing is fetched (MapLibre is the
 * Jest stand-in) and no second provider is introduced into the app. The gate is switched on for these tests only (the
 * product ships it off, see `mapGate.test.tsx`).
 *
 * What it proves:
 *   - the map reads its provider (style, attribution, zoom) only through `MAP_PROVIDER`, so a replacement flows through
 *     without a change anywhere else;
 *   - GPS capture, accuracy classification and location acceptance give the same outcomes whether the map is off, on
 *     with the initial provider, or on with a replacement provider;
 *   - GPS capture, accuracy classification, acceptance and the location adapter do not import or mention the map or
 *     any provider, and only `mapConfig.ts` names the initial provider.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import { CaptureLocationScreen } from '../screens/CaptureStepScreens';
import { BUNDLED_STYLES } from '../../../services/map/bundledStyles';
import { LocationPreviewMap } from '../screens/LocationPreviewMap';
import { setCapturePorts } from '../capture/ports';
import type { LocationEvidence, LocationPort } from '../capture/ports';
import type { CaptureSession } from '../capture/session';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import { useAppStore } from '../../../store';
import { hostElements } from '../../../../test-utils/render';
import { LOCATION_DISCLOSURES, createDisclosedRenderer } from '../../../../test-utils/openDisclosures';

// The first render in a file is slow on a loaded machine (the screen, i18n and the navigation stack load once); this keeps that
// cold start from failing a test by timeout. It does not slow a healthy run.
jest.setTimeout(30000);

// The map configuration is mocked with getters so a test can switch the gate and swap the provider at run time.
let mockGate = true;
let mockUseReplacement = false;
const mockReplacement = Object.freeze({
  id: 'replacement-test-fixture',
  name: 'Replacement Test Fixture',
  styleUrl: 'https://maps.example.test/style.json',
  allowedHosts: Object.freeze(['maps.example.test']),
  cdn: 'Example CDN',
  attribution: Object.freeze({ text: 'Replacement Test Credit' }),
  previewZoom: 11,
});
jest.mock('../../../services/map/mapConfig', () => {
  const actual = jest.requireActual('../../../services/map/mapConfig');
  return {
    ...actual,
    get MAP_PREVIEW_ENABLED() {
      return mockGate;
    },
    get MAP_PROVIDER() {
      return mockUseReplacement ? mockReplacement : actual.MAP_PROVIDER;
    },
  };
});

jest.mock('../../../services/connectivity', () => ({ useConnectivity: () => 'unknown' }));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), popTo: jest.fn(), addListener: jest.fn(() => () => {}) }),
}));

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): {
  readFileSync(file: string, encoding: 'utf8'): string;
  readdirSync(dir: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
};
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const srcDir = path.join(__dirname, '..', '..', '..');
const walk = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
const productionSources = (dir: string) =>
  walk(dir).filter(f => /\.(ts|tsx)$/.test(f) && !/__tests__|__mocks__|\.test\./.test(f));

interface MockProps {
  mapStyle?: unknown;
  zoom?: number;
}
const maplibre = require('@maplibre/maplibre-react-native') as {
  __mock: { state: { maps: MockProps[]; cameras: MockProps[] }; last: (key: 'maps' | 'cameras') => MockProps; reset: () => void };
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
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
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
const session = (): CaptureSession => {
  const state = getCaptureState();
  if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
  return state.session;
};

const DEVICE: LocationEvidence = { latitude: 6.8916, longitude: 80.5955, accuracyMeters: 8, obtainedAt: 5000, deviceFixTime: 4000, source: 'device' };
const fix = (accuracyMeters: number | undefined): LocationEvidence => ({
  latitude: 6.8916,
  longitude: 80.5955,
  ...(accuracyMeters === undefined ? {} : { accuracyMeters }),
  obtainedAt: 5000,
  deviceFixTime: 4000,
  source: 'device',
});

beforeEach(async () => {
  mock.reset();
  mockNavigate.mockClear();
  mockGate = true;
  mockUseReplacement = false;
  resetCaptureSession();
  setCapturePorts(null);
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  mockGate = true;
  mockUseReplacement = false;
  setCapturePorts(null);
  resetCaptureSession();
});

describe('the preview reads its provider only through MAP_PROVIDER', () => {
  test('the initial provider is OpenFreeMap with the Liberty style, the stated attribution and zoom 14', async () => {
    const r = await t.render(<LocationPreviewMap evidence={DEVICE} />);
    await flush();
    // The initial provider loads its bundled style (no remote style); a provider without a bundled copy loads its URL.
    expect(mock.last('maps').mapStyle).toBe(BUNDLED_STYLES['openfreemap-liberty']);
    expect(mock.last('cameras').zoom).toBe(14);
    expect(textOf(r, 'capture-map-attribution')).toBe('Map: OpenFreeMap © OpenMapTiles Data from OpenStreetMap');
  });

  test('a replacement provider changes the style, the zoom and the attribution, and nothing names the initial provider', async () => {
    mockUseReplacement = true;
    const r = await t.render(<LocationPreviewMap evidence={DEVICE} />);
    await flush();
    expect(mock.last('maps').mapStyle).toBe('https://maps.example.test/style.json');
    expect(mock.last('cameras').zoom).toBe(11);
    expect(textOf(r, 'capture-map-attribution')).toBe('Map: Replacement Test Credit');
    expect(texts(r).join('|')).not.toMatch(/openfreemap|openmaptiles|openstreetmap/i);
  });

  test('the map card keeps the same structure with either provider', async () => {
    const ids = ['capture-map', 'capture-map-title', 'capture-map-caption', 'capture-map-attribution', 'maplibre-map'];
    const present = async (replacement: boolean) => {
      mockUseReplacement = replacement;
      const r = await t.render(<LocationPreviewMap evidence={DEVICE} />);
      await flush();
      const found = ids.map(id => has(r, id));
      await t.unmountAll();
      return found;
    };
    expect(await present(false)).toEqual(ids.map(() => true));
    expect(await present(true)).toEqual(ids.map(() => true));
  });
});

describe('GPS capture, accuracy classification and acceptance do not depend on the map or its provider', () => {
  const configurations = [
    ['map off', false, false],
    ['map on, initial provider', true, false],
    ['map on, replacement provider', true, true],
  ] as const;

  /** Runs a fix through the real Location screen and reads what the worker would see. */
  const outcome = async (accuracy: number | undefined) => {
    resetCaptureSession();
    const port: LocationPort = { requestLocation: jest.fn(async () => ({ kind: 'located' as const, evidence: fix(accuracy) })) };
    setCapturePorts({ location: port });
    await ReactTestRenderer.act(async () => {
      startCaptureSession();
      dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
    });
    const r = await t.render(
      <SafeAreaProvider>
        <CaptureLocationScreen />
      </SafeAreaProvider>,
    );
    await flush();
    await press(r, 'capture-location-action');
    const result = {
      attempt: session().location.kind,
      recorded: session().locationEvidence !== null,
      recordedCardShown: has(r, 'capture-location-evidence'),
      candidateShown: has(r, 'capture-location-candidate'),
    };
    await t.unmountAll();
    return result;
  };

  const EXPECTED = [
    // EXCELLENT, GOOD, FAIR are accepted automatically; POOR, VERY_POOR and UNKNOWN are held as candidates.
    { accuracy: 8, attempt: 'located', recorded: true, recordedCardShown: true, candidateShown: false },
    { accuracy: 15, attempt: 'located', recorded: true, recordedCardShown: true, candidateShown: false },
    { accuracy: 35, attempt: 'located', recorded: true, recordedCardShown: true, candidateShown: false },
    { accuracy: 75, attempt: 'lowAccuracy', recorded: false, recordedCardShown: false, candidateShown: true },
    { accuracy: 150, attempt: 'lowAccuracy', recorded: false, recordedCardShown: false, candidateShown: true },
    { accuracy: undefined, attempt: 'lowAccuracy', recorded: false, recordedCardShown: false, candidateShown: true },
  ];

  test.each(configurations)('%s: every accuracy class is accepted or held as the policy says', async (_label, gate, replacement) => {
    mockGate = gate;
    mockUseReplacement = replacement;
    const results = [];
    for (const row of EXPECTED) {
      results.push({ accuracy: row.accuracy, ...(await outcome(row.accuracy)) });
    }
    expect(results).toEqual(EXPECTED);
  });

  test('explicit acceptance of a held candidate is the same with the map off, on, or on with another provider', async () => {
    const accepted: unknown[] = [];
    for (const [, gate, replacement] of configurations) {
      mockGate = gate;
      mockUseReplacement = replacement;
      resetCaptureSession();
      setCapturePorts({ location: { requestLocation: async () => ({ kind: 'located', evidence: fix(120) }) } });
      await ReactTestRenderer.act(async () => {
        startCaptureSession();
        dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
      });
      const r = await t.render(
        <SafeAreaProvider>
          <CaptureLocationScreen />
        </SafeAreaProvider>,
      );
      await flush();
      await press(r, 'capture-location-action');
      expect(session().locationEvidence).toBeNull();
      await press(r, 'capture-location-candidate-accept');
      accepted.push({ attempt: session().location.kind, accuracy: session().locationEvidence?.accuracyMeters });
      await t.unmountAll();
    }
    expect(accepted).toEqual([
      { attempt: 'located', accuracy: 120 },
      { attempt: 'located', accuracy: 120 },
      { attempt: 'located', accuracy: 120 },
    ]);
  });

  test('Next works with the map off, on, or on with another provider', async () => {
    for (const [, gate, replacement] of configurations) {
      mockGate = gate;
      mockUseReplacement = replacement;
      mockNavigate.mockClear();
      resetCaptureSession();
      await ReactTestRenderer.act(async () => {
        startCaptureSession();
        dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
      });
      const r = await t.render(
        <SafeAreaProvider>
          <CaptureLocationScreen />
        </SafeAreaProvider>,
      );
      await flush();
      await press(r, 'capture-next');
      expect(mockNavigate).toHaveBeenCalledWith('CapturePhotos');
      await t.unmountAll();
    }
  });
});

describe('source isolation: only the map layer knows a provider', () => {
  const mapPattern = /maplibre|MapPreview|LocationPreviewMap|mapConfig|services\/map|MAP_PROVIDER|openfreemap|openmaptiles/i;

  test.each(['features/observations/capture', 'services/location'])('nothing under %s imports or mentions the map or a provider', dir => {
    const files = productionSources(path.join(srcDir, dir));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter(file => mapPattern.test(code(fs.readFileSync(file, 'utf8')))).map(f => f.split(/[\\/]/).pop());
    expect(offenders).toEqual([]);
  });

  test('the accuracy classifier and policy are pure: no imports of the map or any provider', () => {
    for (const name of ['locationAccuracy.ts', 'locationPolicy.ts']) {
      const source = code(fs.readFileSync(path.join(srcDir, 'features', 'observations', 'capture', name), 'utf8'));
      expect(source).not.toMatch(mapPattern);
    }
  });

  test('only mapConfig.ts names the initial provider in code', () => {
    const files = productionSources(srcDir).filter(file => /openfreemap|openmaptiles/i.test(code(fs.readFileSync(file, 'utf8'))));
    // The provider is named only in the map configuration layer: its settings and its bundled style copy.
    expect(files.map(f => f.split(/[\\/]/).pop()).sort()).toEqual(['bundledStyles.ts', 'mapConfig.ts']);
  });

  test('the preview takes the style, zoom and attribution from MAP_PROVIDER and nowhere else', () => {
    const preview = code(fs.readFileSync(path.join(srcDir, 'services', 'map', 'MapPreview.tsx'), 'utf8'));
    expect(preview).toMatch(/MAP_PROVIDER\.styleUrl/);
    expect(preview).toMatch(/MAP_PROVIDER\.previewZoom/);
    expect(preview).not.toMatch(/https?:\/\//);
    const wrapper = code(fs.readFileSync(path.join(srcDir, 'features', 'observations', 'screens', 'LocationPreviewMap.tsx'), 'utf8'));
    expect(wrapper).toMatch(/MAP_PROVIDER\.attribution\.text/);
    expect(wrapper).not.toMatch(/https?:\/\//);
  });

  test('the map layer is not imported by the location step except through the optional preview card', () => {
    const step = code(fs.readFileSync(path.join(srcDir, 'features', 'observations', 'screens', 'LocationStep.tsx'), 'utf8'));
    expect(step).toMatch(/LocationPreviewMap/);
    expect(step).not.toMatch(/maplibre|MapPreview|mapConfig|MAP_PROVIDER/);
  });
});
