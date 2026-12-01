/**
 * @format
 *
 * IMP-4 (Map Preview): the map's JavaScript-level failure states. The map is replaced by test doubles that can
 * throw while the map module is loaded or while it renders, and MapLibre is never involved. The gate is switched on
 * for these tests only (the product ships it off, see `mapGate.test.tsx`). No map, network, GPS or device is involved.
 *
 * What it proves: a map that cannot load or draw is shown as the map failure state with "Try again", never takes the
 * Location step down, and never blocks GPS, the evidence card, the place name or Next.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import { CaptureLocationScreen } from '../screens/CaptureStepScreens';
import { setCapturePorts } from '../capture/ports';
import type { LocationEvidence, LocationPort } from '../capture/ports';
import type { CaptureSession } from '../capture/session';
import {
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  resolveLocationAttempt,
  startCaptureSession,
  startLocationAttempt,
} from '../capture/useCaptureSession';
import { useAppStore } from '../../../store';
import { hostElements } from '../../../../test-utils/render';
import { LOCATION_DISCLOSURES, createDisclosedRenderer } from '../../../../test-utils/openDisclosures';

// The first render in a file is slow on a loaded machine (the screen, i18n and the navigation stack load once); this keeps that
// cold start from failing a test by timeout. It does not slow a healthy run.
jest.setTimeout(30000);

jest.mock('../../../services/map/mapConfig', () => ({
  ...jest.requireActual('../../../services/map/mapConfig'),
  MAP_PREVIEW_ENABLED: true,
}));

jest.mock('../../../services/connectivity', () => ({ useConnectivity: () => 'unknown' }));

// The map module: healthy, failing to load, or throwing while it renders. `MapPreview` is a getter so that the
// failure happens when the preview asks for the module, exactly where a missing or broken native module would.
let mockMapPreviewMode: 'ok' | 'loadError' | 'renderError' = 'ok';
jest.mock('../../../services/map/MapPreview', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  const Healthy = () => ReactLocal.createElement(View, { testID: 'fake-map' });
  const Broken = () => {
    throw new Error('the map failed while rendering');
  };
  return {
    get MapPreview() {
      if (mockMapPreviewMode === 'loadError') {
        throw new Error('the map module could not be loaded');
      }
      return mockMapPreviewMode === 'renderError' ? Broken : Healthy;
    },
  };
});

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: jest.fn(), addListener: jest.fn(() => () => {}) }),
}));

// Any network call from this suite is counted.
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
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const valueOf = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === `${id}-value` && typeof n.type === 'string');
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

const HATTON = { latitude: 6.8916, longitude: 80.5955 };
const FIRST: LocationEvidence = { ...HATTON, accuracyMeters: 8, obtainedAt: 5000, deviceFixTime: 4000, source: 'device' };
const SECOND: LocationEvidence = { latitude: 7.2906, longitude: 80.6337, accuracyMeters: 6, obtainedAt: 9000, deviceFixTime: 8800, source: 'device' };

/** A session at the Location step holding a recorded location, so the map is mounted. */
const withRecordedLocation = async () => {
  await ReactTestRenderer.act(async () => {
    startCaptureSession();
    dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
    const id = startLocationAttempt() as string;
    resolveLocationAttempt(id, { kind: 'located', evidence: FIRST });
  });
  await flush();
};

let consoleError: jest.SpyInstance;
beforeEach(async () => {
  // React reports an error caught by an error boundary on the console; it is expected here.
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  mockMapPreviewMode = 'ok';
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  resetCaptureSession();
  setCapturePorts(null);
  networkCalls = 0;
  net.fetch = () => {
    networkCalls += 1;
    throw new Error('no network call is allowed in this suite');
  };
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  mockMapPreviewMode = 'ok';
  consoleError.mockRestore();
  setCapturePorts(null);
  resetCaptureSession();
  net.fetch = originalFetch;
});

describe('the map module cannot be loaded or drawn', () => {
  test.each([
    ['cannot be loaded', 'loadError'],
    ['throws while rendering', 'renderError'],
  ] as const)('a map module that %s shows the map failure state, not a crash', async (_label, mode) => {
    await withRecordedLocation();
    mockMapPreviewMode = mode;
    const r = await renderScreen();
    expect(has(r, 'capture-map-error')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.location.map.failedTitle, en.capture.location.map.failedBody]));
    expect(has(r, 'capture-map-retry')).toBe(true);
    expect(has(r, 'fake-map')).toBe(false);
    // The marker is only claimed while a map is on screen.
    expect(has(r, 'capture-map-caption')).toBe(false);
  });

  test('everything outside the map card stays usable: evidence card, place name, the GPS button and Next', async () => {
    await withRecordedLocation();
    mockMapPreviewMode = 'loadError';
    const r = await renderScreen();
    expect(has(r, 'capture-map-error')).toBe(true);
    expect(has(r, 'capture-location-evidence')).toBe(true);
    expect(valueOf(r, 'capture-location-accuracy')).toBe('8 m');
    expect(has(r, 'capture-place-name')).toBe(true);
    expect(has(r, 'capture-location-action')).toBe(true);
    await press(r, 'capture-next');
    expect(session().step).toBe('photos');
    expect(mockNavigate).toHaveBeenCalledWith('CapturePhotos');
  });

  test('GPS still works while the map has failed: a new fix is recorded and the map failure stays a map matter', async () => {
    await withRecordedLocation();
    mockMapPreviewMode = 'renderError';
    const port: LocationPort = { requestLocation: jest.fn(async () => ({ kind: 'located' as const, evidence: SECOND })) };
    setCapturePorts({ location: port });
    const r = await renderScreen();
    expect(has(r, 'capture-map-error')).toBe(true);
    await press(r, 'capture-location-action');
    expect(port.requestLocation).toHaveBeenCalledTimes(1);
    expect(session().locationEvidence).toEqual(SECOND);
    expect(session().location).toEqual({ kind: 'located' });
    expect(valueOf(r, 'capture-location-accuracy')).toBe('6 m');
  });

  test('a map error never changes the recorded location or the attempt state', async () => {
    await withRecordedLocation();
    const before = session();
    mockMapPreviewMode = 'loadError';
    const r = await renderScreen();
    expect(has(r, 'capture-map-error')).toBe(true);
    expect(session().locationEvidence).toBe(before.locationEvidence);
    expect(session().location).toBe(before.location);
    expect(session().photos).toBe(before.photos);
  });

  test('a map error makes no network call', async () => {
    await withRecordedLocation();
    mockMapPreviewMode = 'loadError';
    await renderScreen();
    expect(networkCalls).toBe(0);
  });
});

describe('Try again', () => {
  test('mounts a fresh map when the problem is gone', async () => {
    await withRecordedLocation();
    mockMapPreviewMode = 'loadError';
    const r = await renderScreen();
    expect(has(r, 'capture-map-error')).toBe(true);
    mockMapPreviewMode = 'ok';
    await press(r, 'capture-map-retry');
    expect(has(r, 'capture-map-error')).toBe(false);
    expect(has(r, 'fake-map')).toBe(true);
    expect(has(r, 'capture-map-attribution')).toBe(true);
  });

  test('shows the failure state again, without a loop or a crash, while the problem persists', async () => {
    await withRecordedLocation();
    mockMapPreviewMode = 'renderError';
    const r = await renderScreen();
    for (let i = 0; i < 3; i += 1) {
      expect(has(r, 'capture-map-error')).toBe(true);
      await press(r, 'capture-map-retry');
    }
    expect(has(r, 'capture-map-error')).toBe(true);
    expect(has(r, 'capture-location-evidence')).toBe(true);
    expect(session().locationEvidence).toEqual(FIRST);
  });

  test('a new recorded location starts a new map load after a failure', async () => {
    await withRecordedLocation();
    mockMapPreviewMode = 'loadError';
    const r = await renderScreen();
    expect(has(r, 'capture-map-error')).toBe(true);
    mockMapPreviewMode = 'ok';
    await ReactTestRenderer.act(async () => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'located', evidence: SECOND });
    });
    await flush();
    expect(has(r, 'capture-map-error')).toBe(false);
    expect(has(r, 'fake-map')).toBe(true);
  });
});

describe('leaving the screen', () => {
  test('unmounting while the map has failed is clean, and the session survives', async () => {
    await withRecordedLocation();
    mockMapPreviewMode = 'loadError';
    await renderScreen();
    await t.unmountAll();
    expect(session().locationEvidence).toEqual(FIRST);
    expect(consoleError).toHaveBeenCalled(); // the caught error was reported once, nothing else threw
  });
});
