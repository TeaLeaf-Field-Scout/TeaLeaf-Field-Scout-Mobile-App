/**
 * @format
 *
 * Map tab: the device position is asked for only on a tap, shown only as the device reported it, every failure kind has its own
 * honest message, and the map loads by itself once a position is shown (the worker opened the tab on purpose), with the
 * third-party privacy notice visible. Real map requests are never made in tests: MapLibre is the Jest stand-in.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { MapScreen } from '../src/features/map/screens/MapScreen';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import type { LocationResult } from '../src/features/observations/capture/ports';
import { createTestRenderer, hostElements } from '../test-utils/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {} }),
}));

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const render = async (): Promise<Renderer> => {
  const r = await t.render(
    <SafeAreaProvider>
      <MapScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
const locationReturns = (result: LocationResult | Promise<LocationResult>) => {
  const requestLocation = jest.fn(() => Promise.resolve(result));
  setCapturePorts({ location: { requestLocation } });
  return requestLocation;
};

beforeEach(async () => {
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setCapturePorts(null);
});

describe('Map tab', () => {
  test('opening the tab shows the ready message, no map, and nothing asks for a position by itself', async () => {
    const requestLocation = locationReturns({ kind: 'noFix' });
    const r = await render();
    expect(has(r, 'map-ready')).toBe(true);
    expect(has(r, 'map-unavailable')).toBe(false);
    expect(has(r, 'maplibre-map')).toBe(false);
    expect(has(r, 'map-location-card')).toBe(false);
    expect(requestLocation).not.toHaveBeenCalled();
  });

  test('a device fix shows the position (5 decimals) and the accuracy as reported, and the map loads by itself with the privacy link', async () => {
    locationReturns({
      kind: 'located',
      evidence: { latitude: 7.2906, longitude: 80.6337, accuracyMeters: 6.599999904632568, obtainedAt: 1, source: 'device' },
    });
    const r = await render();
    await press(r, 'map-locate');
    // Collapsed (default): the accuracy is a word (6.6 m is in the first band); no number, no coordinates, no provenance wording.
    expect(texts(r)).toContain(en.map.accuracyWords.excellent);
    expect(texts(r)).not.toContain('7.29060');
    expect(texts(r).join(' ')).not.toMatch(/Device GPS/);
    await press(r, 'map-card-toggle'); // the details are in the collapsible card (collapsed by default)
    expect(texts(r)).toEqual(expect.arrayContaining(['7.29060', '80.63370', en.map.accuracyValue.replace('{{meters}}', '6.6')]));
    expect(has(r, 'capture-map-disabled')).toBe(false);
    expect(has(r, 'map-ready')).toBe(false);
    expect(has(r, 'capture-map-show')).toBe(false); // no extra tap on the Map tab
    expect(has(r, 'maplibre-map')).toBe(true);
    // the long paragraph is not on the screen; the short credit is, and the full credit is in the ⓘ sheet
    expect(texts(r)).not.toContain(en.capture.location.map.privacy.replace('{{provider}}', 'OpenFreeMap').replace('{{cdn}}', 'Cloudflare'));
    expect(texts(r)).toContain(en.map.creditShort);
    expect(has(r, 'capture-map-caption')).toBe(false); // the caption left the screen with the text blocks under the map
    await press(r, 'map-credit-sheet-trigger');
    expect(has(r, 'capture-map-privacy-link')).toBe(true);
    expect(has(r, 'capture-map-attribution')).toBe(true);
    expect(has(r, 'capture-map-attribution-link-0')).toBe(true);
    expect(has(r, 'capture-map-attribution-link-1')).toBe(true);
  });

  test('the privacy link opens the same sheet with the full notice', async () => {
    locationReturns({ kind: 'located', evidence: { latitude: 7.2906, longitude: 80.6337, obtainedAt: 1, source: 'device' } });
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-credit-sheet-trigger');
    await press(r, 'capture-map-privacy-link');
    expect(texts(r)).toContain(en.capture.location.map.privacy.replace('{{provider}}', 'OpenFreeMap').replace('{{cdn}}', 'Cloudflare'));
  });

  test('latitude and longitude are rounded to 5 decimals for DISPLAY only: the evidence the port returned is not changed', async () => {
    const evidence = { latitude: 7.5551234567, longitude: 80.1234567, obtainedAt: 1, source: 'device' as const };
    locationReturns({ kind: 'located', evidence });
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-card-toggle'); // the details are in the collapsible card (collapsed by default)
    expect(texts(r)).toEqual(expect.arrayContaining(['7.55512', '80.12346']));
    expect(texts(r)).not.toContain('7.5551234567');
    expect(evidence.latitude).toBe(7.5551234567);
    expect(evidence.longitude).toBe(80.1234567);
  });

  test('the nearby place (offline gazetteer) is the first line of the card, worded as a nearby place and not an address, with its credit one tap away', async () => {
    locationReturns({ kind: 'located', evidence: { latitude: 7.2906, longitude: 80.6337, obtainedAt: 1, source: 'device' } });
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-place')).toBe(true); // visible while the card is collapsed
    expect(texts(r)).not.toContain('Approximate location');
    expect(en.capture.location.place.explanation).toMatch(/not a verified address/);
    await press(r, 'map-credit-sheet-trigger');
    expect(texts(r)).toContain(en.capture.location.place.attribution); // the place-data credit (GeoNames, Wikidata)
  });

  test('the card is called "Nearby place" in every language (Sinhala and Tamil are provisional)', () => {
    expect(en.capture.location.place.title).toBe('Nearby place');
    expect(si.capture.location.place.title).not.toBe(en.capture.location.place.title);
    expect(ta.capture.location.place.title).not.toBe(en.capture.location.place.title);
    expect(si.capture.location.place.title).not.toBe('ආසන්න ස්ථානය');
    expect(ta.capture.location.place.title.length).toBeGreaterThan(0);
  });

  describe('Nearby road (from map)', () => {
    const maplibre = require('@maplibre/maplibre-react-native') as {
      __mock: {
        state: { road: { features: unknown[]; failQuery: boolean } };
        last: (key: 'maps') => Record<string, () => void>;
        reset: () => void;
      };
    };
    const mock = maplibre.__mock;
    const nearRoad = { properties: { name: 'Near Road' }, geometry: { type: 'LineString', coordinates: [[80.6338, 7.2906], [80.6339, 7.2906]] } };
    const showMap = async () => {
      locationReturns({ kind: 'located', evidence: { latitude: 7.2906, longitude: 80.6337, obtainedAt: 1, source: 'device' } });
      const r = await render();
      await press(r, 'map-locate');
      await ReactTestRenderer.act(async () => {
        mock.last('maps').onDidFinishLoadingMap();
        mock.last('maps').onDidFinishRenderingMapFully();
      });
      await flush();
      return r;
    };
    beforeEach(() => mock.reset());

    test('is shown, labelled as coming from the map, when the loaded map has a road label near the marker', async () => {
      mock.state.road.features = [nearRoad];
      const r = await showMap();
      expect(has(r, 'capture-map-nearby-road')).toBe(false); // collapsed: the road is in the expanded details
      await press(r, 'map-card-toggle');
      expect(texts(r)).toContain('Nearby road (from map): Near Road');
    });

    test('is hidden when nothing is found, when the query fails, and before the map has loaded', async () => {
      mock.state.road.features = [];
      const empty = await showMap();
      await press(empty, 'map-card-toggle'); // expanded, so a missing line really is missing
      expect(has(empty, 'capture-map-nearby-road')).toBe(false);
      await t.unmountAll();
      mock.reset();
      mock.state.road.features = [nearRoad];
      mock.state.road.failQuery = true;
      const failing = await showMap();
      await press(failing, 'map-card-toggle');
      expect(has(failing, 'capture-map-nearby-road')).toBe(false);
      await t.unmountAll();
      mock.reset();
      mock.state.road.features = [nearRoad];
      locationReturns({ kind: 'located', evidence: { latitude: 7.2906, longitude: 80.6337, obtainedAt: 1, source: 'device' } });
      const r = await render();
      await press(r, 'map-locate');
      await press(r, 'map-card-toggle');
      expect(has(r, 'capture-map-nearby-road')).toBe(false); // the map has not reported "loaded" yet
    });

    test('makes no extra network request and logs nothing', async () => {
      const net = globalThis as unknown as { fetch?: unknown };
      const original = net.fetch;
      const fetchSpy = jest.fn(() => Promise.reject(new Error('no network')));
      net.fetch = fetchSpy;
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => jest.spyOn(console, m).mockImplementation(() => undefined));
      mock.state.road.features = [nearRoad];
      await showMap();
      net.fetch = original;
      expect(fetchSpy).not.toHaveBeenCalled();
      for (const spy of spies) {
        expect(JSON.stringify(spy.mock.calls)).not.toMatch(/80\.6337|7\.2906/);
        spy.mockRestore();
      }
    });
  });

  test('a missing accuracy is shown as not available, never as a number', async () => {
    locationReturns({ kind: 'located', evidence: { latitude: 1, longitude: 2, obtainedAt: 1, source: 'device' } });
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-card-toggle'); // the details are in the collapsible card (collapsed by default)
    expect(texts(r)).toContain(en.profile.notAvailable);
    // and the summary and the warning say so in words (no circle, no number)
    expect(texts(r)).toContain(en.map.noAccuracyTitle);
  });

  test.each([
    ['permissionDenied', 'permission'],
    ['permissionBlocked', 'permission'],
    ['gpsDisabled', 'gpsOff'],
    ['timeout', 'noFix'],
    ['unavailable', 'unavailable'],
  ] as const)('%s shows its own message and no position', async (kind, group) => {
    locationReturns({ kind } as LocationResult);
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, `map-problem-${group}`)).toBe(true);
    expect(has(r, 'map-location-card')).toBe(false);
    expect(texts(r)).toContain(en.map.locateAgain);
  });

  test('a low-accuracy reading is labelled and is not presented as recorded', async () => {
    locationReturns({ kind: 'lowAccuracy', evidence: { latitude: 1, longitude: 2, accuracyMeters: 900, obtainedAt: 1, source: 'device' } });
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-low-accuracy')).toBe(true);
  });

  test('a rejected request is a failure message, not a crash', async () => {
    setCapturePorts({ location: { requestLocation: () => Promise.reject(new Error('x')) } });
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-problem-noFix')).toBe(true);
  });
});
