/**
 * @format
 *
 * The Location step layout (F3.3-D2 revision): map, "Update my location" button, approximate
 * place name, Recorded Location card. Rendered with navigation mocked and test-local fake ports.
 * No map, network, GPS or device is involved.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { CaptureLocationScreen } from '../screens/CaptureStepScreens';
import { setCapturePorts } from '../capture/ports';
import type { LocationPort, LocationResult } from '../capture/ports';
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

// This layout suite checks where the map card sits, so it switches the external-map safety gate ON for the tests
// only (MapLibre is the Jest stand-in). The gate is OFF in the product: see `mapGate.test.tsx`.
jest.mock('../../../services/map/mapConfig', () => ({
  ...jest.requireActual('../../../services/map/mapConfig'),
  MAP_PREVIEW_ENABLED: true,
}));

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

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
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
const pressables = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
const press = async (r: Renderer, id: string) => {
  const found = pressables(r, id);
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
    startCaptureSession('sample-inspection');
    dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
  });
};
const withDevice = async (latitude: number, longitude: number) => {
  await ReactTestRenderer.act(async () => {
    const id = startLocationAttempt() as string;
    resolveLocationAttempt(id, {
      kind: 'located',
      evidence: { latitude, longitude, accuracyMeters: 8.5, obtainedAt: 5000, deviceFixTime: 4000, source: 'device' },
    });
  });
  await flush();
};
const port = (answer: LocationResult | (() => Promise<LocationResult>)) => {
  const location: LocationPort = { requestLocation: jest.fn(async () => (typeof answer === 'function' ? answer() : answer)) };
  setCapturePorts({ location });
  return location;
};
/** The testIDs of the main blocks, in the order they appear in the rendered tree. */
const order = (r: Renderer) =>
  r.root
    .findAll(
      n =>
        typeof n.type === 'string' &&
        ['capture-map', 'capture-location-action', 'capture-place', 'capture-location-evidence', 'capture-location-empty', 'capture-location-explanation'].includes(n.props.testID),
    )
    .map(n => n.props.testID as string);

const HATTON = { latitude: 6.8916, longitude: 80.5955 };

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  resetCaptureSession();
  setCapturePorts(null);
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  setCapturePorts(null);
  resetCaptureSession();
  await setLanguage('en');
});

describe('screen order', () => {
  test('with a recorded location: map, button, approximate place name, Recorded Location card', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(order(r)).toEqual([
      'capture-map',
      'capture-location-action',
      'capture-place',
      'capture-location-evidence',
      'capture-location-explanation',
    ]);
  });

  test('with no location: the map card (empty), the button, and an honest empty state', async () => {
    await startAtLocation();
    const r = await render();
    expect(order(r)).toEqual(['capture-map', 'capture-location-action', 'capture-location-empty', 'capture-location-explanation']);
    expect(textOf(r, 'capture-map-empty')).toBe(en.capture.location.map.noLocation);
    expect(has(r, 'maplibre-map')).toBe(false);
    expect(has(r, 'capture-place')).toBe(false);
    expect(has(r, 'capture-location-evidence')).toBe(false);
  });

  test('the stepper and the wizard are unchanged (step 2 of 6, same routes)', async () => {
    await startAtLocation();
    const r = await render();
    expect(texts(r)).toContain('Step 2 of 6 · Location');
    expect(CAPTURE_STEPS).toHaveLength(6);
    for (const name of ['CaptureLocation', 'CapturePhotos', 'CaptureDetails', 'CaptureReview']) {
      expect(FLOW_ROUTE_NAMES as readonly string[]).toContain(name);
    }
  });

  test('the latest attempt message sits with the button, before the place name', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    const ids = r.root
      .findAll(n => typeof n.type === 'string' && ['capture-location-action', 'capture-location-attempt-located', 'capture-place'].includes(n.props.testID))
      .map(n => n.props.testID);
    expect(ids).toEqual(['capture-location-action', 'capture-location-attempt-located', 'capture-place']);
  });
});

describe('the Update my location button', () => {
  test('one clearly labelled button in every situation (not yet asked, located, failed)', async () => {
    expect(en.capture.location.action).toBe('Update my location');
    await startAtLocation();
    const r = await render();
    expect(texts(r)).toContain('Update my location');
    expect(pressables(r, 'capture-location-action')).not.toHaveLength(0);
    await press(r, 'capture-location-action');
    expect(session().location.kind).toBe('unavailable');
    expect(texts(r)).toContain('Update my location');
    await withDevice(HATTON.latitude, HATTON.longitude);
    expect(texts(r)).toContain('Update my location');
    // The old situation-specific labels are gone.
    expect(JSON.stringify(en.capture.location)).not.toMatch(/Use my location|Try again”/);
    expect(Object.keys(en.capture.location)).not.toEqual(expect.arrayContaining(['actionStart', 'actionRetry', 'actionAgain']));
  });

  test('the "not yet requested" message names the same button', () => {
    expect(en.capture.location.attempt.notInitialized.body).toContain(`“${en.capture.location.action}”`);
    expect(si.capture.location.attempt.notInitialized.body).toContain(`“${si.capture.location.action}”`);
    expect(ta.capture.location.attempt.notInitialized.body).toContain(`“${ta.capture.location.action}”`);
  });

  test('it uses the existing GPS flow: the registered port is asked once, with a new attempt id', async () => {
    let calls = 0;
    const location = port(async () => {
      calls += 1;
      return {
        kind: 'located',
        evidence: { latitude: 7 + calls, longitude: 80, accuracyMeters: 5, obtainedAt: 9000 + calls, deviceFixTime: 8800 + calls, source: 'device' },
      };
    });
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    expect(location.requestLocation).toHaveBeenCalledTimes(1);
    expect(session().location).toEqual({ kind: 'located' });
    expect(session().locationEvidence).toMatchObject({ latitude: 8, longitude: 80, source: 'device' });
    await press(r, 'capture-location-action');
    expect(location.requestLocation).toHaveBeenCalledTimes(2);
    expect(session().locationEvidence).toMatchObject({ latitude: 9, longitude: 80, source: 'device' });
  });

  test('while requesting it shows a loading state and cannot be pressed again', async () => {
    let finish: (value: LocationResult) => void = () => {};
    const location = port(() => new Promise<LocationResult>(resolve => (finish = resolve)));
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    expect(texts(r)).toContain(en.capture.location.actionBusy);
    // Taps on the busy button are ignored: the port is asked only once.
    await press(r, 'capture-location-action');
    await press(r, 'capture-location-action');
    expect(location.requestLocation).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => {
      finish({ kind: 'failed' });
    });
    await flush();
    expect(texts(r)).not.toContain(en.capture.location.actionBusy);
    await press(r, 'capture-location-action');
    expect(location.requestLocation).toHaveBeenCalledTimes(2);
  });

  test('a failed request keeps the previous evidence, the map, the place name and the card', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const evidence = session().locationEvidence;
    const photos = session().photos;
    port({ kind: 'noFix' });
    const r = await render();
    await press(r, 'capture-location-action');
    expect(has(r, 'capture-location-attempt-noFix')).toBe(true);
    expect(session().locationEvidence).toBe(evidence);
    expect(session().photos).toBe(photos);
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(textOf(r, 'capture-place-name')).toBe('Hatton');
    expect(has(r, 'capture-location-evidence')).toBe(true);
    expect(texts(r).join('|')).toContain(en.capture.location.earlierKept);
  });

  test('the button follows the app language', async () => {
    await startAtLocation();
    for (const [language, locale] of [['si', si], ['ta', ta]] as const) {
      await setLanguage(language);
      const r = await render();
      expect(texts(r)).toContain(locale.capture.location.action);
      expect(texts(r)).not.toContain(en.capture.location.action);
      await t.unmountAll();
    }
  });
});

describe('the other blocks keep their behaviour', () => {
  test('the approximate place is labelled approximate, nearby and not an address, and follows the language', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(textOf(r, 'capture-place-explanation')).toMatch(/Approximate nearby place/);
    expect(textOf(r, 'capture-place-explanation')).toMatch(/not a verified address/);
    expect(textOf(r, 'capture-place-name')).toBe('Hatton');
    await t.unmountAll();
    await setLanguage('si');
    expect(textOf(await render(), 'capture-place-name')).toBe('හැටන්');
  });

  test('the Recorded Location card shows the evidence honestly: GPS accuracy as reported, no claim of exactness', async () => {
    await startAtLocation();
    await withDevice(HATTON.latitude, HATTON.longitude);
    const r = await render();
    expect(textOf(r, 'capture-location-source-value')).toBe('Device GPS');
    expect(textOf(r, 'capture-location-latitude-value')).toBe('6.8916');
    expect(textOf(r, 'capture-location-longitude-value')).toBe('80.5955');
    expect(textOf(r, 'capture-location-accuracy-value')).toBe('8.5 m');
    expect(has(r, 'capture-location-obtained-at')).toBe(true);
    expect(has(r, 'capture-location-device-fix-time')).toBe(true);
    // The permission guidance (P5) must name the phone's "precise location" setting, so it is excluded here; it is guarded in locationStep.test.tsx.
    expect(JSON.stringify({ ...en.capture.location, approximateGuidance: undefined })).not.toMatch(/\bexact(ly)?\b|precise(ly)?|perfect/i);
  });

  test('manual evidence is labelled Manual Selection, with no accuracy and no device fix time', async () => {
    await startAtLocation();
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'manualLocationSelected', latitude: 5.5, longitude: 6.5, now: 7000 });
    });
    const r = await render();
    expect(textOf(r, 'capture-location-source-value')).toBe('Manual Selection');
    expect(has(r, 'capture-location-accuracy')).toBe(false);
    expect(has(r, 'capture-location-device-fix-time')).toBe(false);
    expect(textOf(r, 'capture-map-caption')).toContain('Manual Selection');
  });

  test('no fabricated location: with no evidence no coordinates and no map appear', async () => {
    await startAtLocation();
    const r = await render();
    expect(texts(r).join('|')).not.toMatch(/\d+\.\d+/);
    expect(has(r, 'maplibre-map')).toBe(false);
    expect(session().locationEvidence).toBeNull();
  });

  test('Next is still never blocked by the location or the map', async () => {
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-next');
    expect(session().step).toBe('photos');
    expect(mockNavigate).toHaveBeenCalledWith('CapturePhotos');
  });
});

describe('scope', () => {
  test('the layout change added no second GPS path, permission code or domain change', () => {
    const step = code(fs.readFileSync(path.join(__dirname, '..', 'screens', 'LocationStep.tsx'), 'utf8'));
    expect(step).not.toMatch(/PermissionsAndroid|Geolocation|@react-native-community|getCapturePorts|dispatchCapture|manualLocationSelected/);
    // The same single GPS flow: the main button, plus "Retry GPS" on a pending candidate (P4). No other request path.
    expect(step.match(/requestDeviceLocation\(\)/g)).toHaveLength(2);
    for (const file of ['captureReducer.ts', 'session.ts', 'ports.ts', 'useCaptureSession.ts']) {
      expect(code(fs.readFileSync(path.join(__dirname, '..', 'capture', file), 'utf8'))).not.toMatch(/LocationStep|LocationPreviewMap|ApproximateLocation/);
    }
  });
});
