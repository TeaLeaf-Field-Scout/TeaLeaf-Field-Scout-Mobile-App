/**
 * @format
 *
 * Batch 2, item 5: Map tab offline and slow-load messages. MapLibre is the Jest stand-in, the location port and the ConnectivityPort
 * are fakes: nothing here reads a GPS or a network. Positions are synthetic (a point in the sea south-west of Sri Lanka).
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
import { LocationPreviewMap } from '../src/features/observations/screens/LocationPreviewMap';
import { setPlaceNamePort } from '../src/features/observations/place/placeName';
import { MAP_SLOW_LOAD_MS } from '../src/services/map/mapConfig';
import { setConnectivityPort } from '../src/services/connectivity';
import { useAppStore } from '../src/store';
import { createFakeConnectivityPort } from '../test-utils/fakeConnectivity';
import { createTestRenderer } from '../test-utils/render';

declare const __dirname: string;
jest.setTimeout(60000);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true, addListener: () => () => {} }),
}));

const maplibre = require('@maplibre/maplibre-react-native') as {
  __mock: { state: { maps: unknown[] }; last: (k: 'maps') => Record<string, () => void>; reset: () => void };
};
const mock = maplibre.__mock;

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const located: LocationResult = { kind: 'located', evidence: { latitude: 5.5, longitude: 79.5, obtainedAt: 1, source: 'device', accuracyMeters: 8 } };
const flush = async () => {
  for (let i = 0; i < 8; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
};
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const texts = (r: Renderer) =>
  r.root.findAll(n => (n.type as unknown) === 'Text').map(n => n.children.join(''));
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  await ReactTestRenderer.act(async () => {
    await found[found.length - 1].props.onPress({});
  });
  await flush();
};
const mapEvent = async (name: 'onDidFinishLoadingMap' | 'onDidFinishRenderingMapFully' | 'onDidFailLoadingMap') => {
  await ReactTestRenderer.act(async () => {
    mock.last('maps')[name]();
  });
  await flush();
};
const frame = async (fully: boolean) => {
  await ReactTestRenderer.act(async () => {
    mock.last('maps')[fully ? 'onDidFinishRenderingFrameFully' : 'onDidFinishRenderingFrame']();
  });
};
const wait = async (ms: number) => {
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(ms);
  });
};
const showPosition = async () => {
  setCapturePorts({ location: { requestLocation: jest.fn(() => Promise.resolve(located)) } });
  const r = await t.render(
    <SafeAreaProvider>
      <MapScreen />
    </SafeAreaProvider>,
  );
  await flush();
  await press(r, 'map-locate');
  return r;
};

beforeEach(async () => {
  mock.reset();
  setPlaceNamePort({ lookup: async () => ({ kind: 'found', name: { status: 'inRequestedLanguage', text: 'Samplevillage' }, area: { status: 'unavailable' } }) } as never);
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  jest.useRealTimers();
  setConnectivityPort(null);
  setCapturePorts(null);
  setPlaceNamePort(null);
  await t.unmountAll();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});

describe('offline (ConnectivityPort says offline)', () => {
  test('a short message with Retry replaces the map; no map is requested; the card and the credit stay', async () => {
    const fake = createFakeConnectivityPort('offline');
    fake.install();
    const r = await showPosition();
    expect(has(r, 'capture-map-offline')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.map.tab.offlineTitle, en.map.tab.offline]));
    expect(en.map.tab.offlineTitle).toBe('Map needs an internet connection');
    expect(has(r, 'capture-map-retry')).toBe(true);
    expect(has(r, 'maplibre-map')).toBe(false);
    expect(mock.state.maps).toHaveLength(0);
    // nothing is hidden
    expect(has(r, 'map-details-card')).toBe(true);
    expect(has(r, 'map-credit')).toBe(true);
    expect(has(r, 'map-credit-sheet-trigger')).toBe(true);
  });

  test('Retry while still offline re-checks the connection and keeps the message', async () => {
    const fake = createFakeConnectivityPort('offline');
    fake.install();
    const r = await showPosition();
    await press(r, 'capture-map-retry');
    expect(fake.refreshCalls).toBe(1);
    expect(has(r, 'capture-map-offline')).toBe(true);
    expect(has(r, 'maplibre-map')).toBe(false);
  });

  test('Retry when the connection is back loads the map and the message goes away', async () => {
    const fake = createFakeConnectivityPort('offline');
    fake.install();
    const r = await showPosition();
    fake.refreshTo = 'online';
    await press(r, 'capture-map-retry');
    expect(fake.refreshCalls).toBe(1);
    expect(has(r, 'capture-map-offline')).toBe(false);
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(has(r, 'map-details-card')).toBe(true);
    expect(has(r, 'map-credit')).toBe(true);
  });

  test('the connection coming back by itself also mounts the map; going offline again before it renders shows the message again', async () => {
    const fake = createFakeConnectivityPort('offline');
    fake.install();
    const r = await showPosition();
    await ReactTestRenderer.act(async () => {
      fake.set('online');
    });
    await flush();
    expect(has(r, 'capture-map-offline')).toBe(false);
    expect(has(r, 'maplibre-map')).toBe(true);
    await ReactTestRenderer.act(async () => {
      fake.set('offline');
    });
    await flush();
    expect(has(r, 'capture-map-offline')).toBe(true);
  });

  test('a map that has already rendered stays on screen under the offline message', async () => {
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const r = await showPosition();
    await mapEvent('onDidFinishRenderingMapFully');
    await ReactTestRenderer.act(async () => {
      fake.set('offline');
    });
    await flush();
    expect(has(r, 'capture-map-offline')).toBe(true);
    expect(has(r, 'maplibre-map')).toBe(true);
  });

  test('unknown is not offline: the map loads and no offline message shows', async () => {
    const r = await showPosition();
    expect(has(r, 'capture-map-offline')).toBe(false);
    expect(has(r, 'maplibre-map')).toBe(true);
  });
});

describe('slow (online, not rendered after MAP_SLOW_LOAD_MS)', () => {
  test('the one timeout constant is 15 s and the Map code uses it, not a literal', () => {
    expect(MAP_SLOW_LOAD_MS).toBe(15_000);
    const fs = require('fs');
    const path = require('path');
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'observations', 'screens', 'LocationPreviewMap.tsx'), 'utf8');
    expect(source).toMatch(/MAP_SLOW_LOAD_MS/);
    expect(source).not.toMatch(/15_?000/);
  });

  test('"Map is taking longer than usual" with Retry shows after the timeout; the card and the credit stay', async () => {
    jest.useFakeTimers();
    createFakeConnectivityPort('online').install();
    const r = await showPosition();
    expect(has(r, 'capture-map-slow')).toBe(false);
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(MAP_SLOW_LOAD_MS - 100);
    });
    expect(has(r, 'capture-map-slow')).toBe(false); // not before the timeout
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(has(r, 'capture-map-slow')).toBe(true);
    expect(texts(r)).toContain(en.map.tab.slowTitle);
    expect(en.map.tab.slowTitle).toBe('Map is taking longer than usual');
    expect(has(r, 'capture-map-retry')).toBe(true);
    expect(has(r, 'capture-map-loading')).toBe(false);
    expect(has(r, 'map-details-card')).toBe(true);
    expect(has(r, 'map-credit')).toBe(true);
    expect(has(r, 'map-credit-sheet-trigger')).toBe(true);
  });

  test('the style loading is not enough: without the rendered event the slow message still shows', async () => {
    jest.useFakeTimers();
    createFakeConnectivityPort('online').install();
    const r = await showPosition();
    await mapEvent('onDidFinishLoadingMap');
    expect(has(r, 'capture-map-loading')).toBe(true);
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(MAP_SLOW_LOAD_MS + 100);
    });
    expect(has(r, 'capture-map-slow')).toBe(true);
  });

  test('the slow message goes away when the map renders', async () => {
    jest.useFakeTimers();
    createFakeConnectivityPort('online').install();
    const r = await showPosition();
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(MAP_SLOW_LOAD_MS + 100);
    });
    expect(has(r, 'capture-map-slow')).toBe(true);
    await mapEvent('onDidFinishRenderingMapFully');
    expect(has(r, 'capture-map-slow')).toBe(false);
    expect(has(r, 'capture-map-retry')).toBe(false);
    expect(has(r, 'capture-map-loading')).toBe(false);
    expect(has(r, 'maplibre-map')).toBe(true);
  });

  test('Retry re-checks the connection and starts a fresh load', async () => {
    jest.useFakeTimers();
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const r = await showPosition();
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(MAP_SLOW_LOAD_MS + 100);
    });
    await press(r, 'capture-map-retry');
    expect(fake.refreshCalls).toBe(1);
    expect(has(r, 'capture-map-slow')).toBe(false);
    expect(has(r, 'capture-map-loading')).toBe(true);
    expect(r.root.findAll(n => n.props.testID === 'maplibre-map' && typeof n.type === 'string')).toHaveLength(1); // a fresh map replaced the old one
  });

  test('Retry after the connection dropped shows the offline message instead of a map request', async () => {
    jest.useFakeTimers();
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const r = await showPosition();
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(MAP_SLOW_LOAD_MS + 100);
    });
    fake.refreshTo = 'offline';
    await press(r, 'capture-map-retry');
    expect(has(r, 'capture-map-offline')).toBe(true);
    expect(has(r, 'maplibre-map')).toBe(false);
  });
});

describe('after the first render: panning or zooming into tiles that do not arrive', () => {
  /** A healthy map on screen: rendered once, with a full frame. */
  const rendered = async (state: 'online' | 'unknown' = 'online') => {
    jest.useFakeTimers();
    const fake = createFakeConnectivityPort(state);
    fake.install();
    const r = await showPosition();
    await frame(false);
    await frame(true);
    await mapEvent('onDidFinishRenderingMapFully');
    return { r, fake };
  };
  const clean = (r: Renderer) => {
    for (const id of ['capture-map-slow', 'capture-map-offline', 'capture-map-retry', 'capture-map-loading']) {
      expect(has(r, id)).toBe(false);
    }
    expect(has(r, 'maplibre-map')).toBe(true);
  };

  test('no false message on a healthy map: idle, and panning whose frames become full again within the wait', async () => {
    const { r } = await rendered();
    await wait(MAP_SLOW_LOAD_MS * 4);
    clean(r);
    for (let pan = 0; pan < 5; pan += 1) {
      await frame(false);
      await frame(false);
      await wait(MAP_SLOW_LOAD_MS - 100);
      await frame(true);
      await wait(MAP_SLOW_LOAD_MS);
      clean(r);
    }
  });

  test.each(['online', 'unknown'] as const)('%s: a view that stays incomplete shows the slow message and Retry after the same wait; later frames do not restart it', async state => {
    const { r } = await rendered(state);
    await frame(false);
    await wait(MAP_SLOW_LOAD_MS - 100);
    await frame(false); // more panning: the wait runs from the first missing frame
    clean(r);
    await wait(200);
    expect(has(r, 'capture-map-slow')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.map.tab.slowTitle, en.map.tab.slowBody]));
    expect(has(r, 'capture-map-retry')).toBe(true);
    expect(has(r, 'maplibre-map')).toBe(true); // the tiles that are there stay visible
    expect(has(r, 'map-details-card')).toBe(true);
    expect(has(r, 'map-credit')).toBe(true);
  });

  test('the message goes away when the view renders fully, and comes back for the next blank area', async () => {
    const { r } = await rendered();
    await frame(false);
    await wait(MAP_SLOW_LOAD_MS + 100);
    expect(has(r, 'capture-map-slow')).toBe(true);
    await frame(true);
    clean(r);
    await frame(false);
    await wait(MAP_SLOW_LOAD_MS + 100);
    expect(has(r, 'capture-map-slow')).toBe(true);
  });

  test('Retry re-checks the connection, loads a fresh map, and a successful load leaves no message', async () => {
    const { r, fake } = await rendered();
    await frame(false);
    await wait(MAP_SLOW_LOAD_MS + 100);
    await press(r, 'capture-map-retry');
    expect(fake.refreshCalls).toBe(1);
    expect(has(r, 'capture-map-slow')).toBe(false);
    expect(has(r, 'capture-map-loading')).toBe(true);
    await frame(true);
    await mapEvent('onDidFinishRenderingMapFully');
    await wait(MAP_SLOW_LOAD_MS * 2);
    clean(r);
  });

  test('offline: the "needs an internet connection" message shows at once over the map; back online it goes away', async () => {
    const { r, fake } = await rendered();
    await ReactTestRenderer.act(async () => {
      fake.set('offline');
    });
    expect(has(r, 'capture-map-offline')).toBe(true); // no wait
    expect(texts(r)).toEqual(expect.arrayContaining([en.map.tab.offlineTitle, en.map.tab.offline]));
    expect(has(r, 'capture-map-retry')).toBe(true);
    expect(has(r, 'maplibre-map')).toBe(true);
    await ReactTestRenderer.act(async () => {
      fake.set('online');
    });
    clean(r);
  });

  test('offline for a long time over a blank area shows only the offline message; online again, the tiles get a fresh wait', async () => {
    const { r, fake } = await rendered();
    await ReactTestRenderer.act(async () => {
      fake.set('offline');
    });
    await frame(false);
    await wait(MAP_SLOW_LOAD_MS * 3);
    expect(has(r, 'capture-map-offline')).toBe(true);
    expect(has(r, 'capture-map-slow')).toBe(false);
    await ReactTestRenderer.act(async () => {
      fake.set('online');
    });
    clean(r);
    await wait(MAP_SLOW_LOAD_MS + 100);
    expect(has(r, 'capture-map-slow')).toBe(true); // still blank: say so
  });

  test('Retry while still offline keeps the map and the message; Retry once the connection is back reloads', async () => {
    const { r, fake } = await rendered();
    await ReactTestRenderer.act(async () => {
      fake.set('offline');
    });
    const maps = () => r.root.findAll(n => n.props.testID === 'maplibre-map' && typeof n.type === 'string');
    const before = maps()[0];
    await press(r, 'capture-map-retry');
    expect(fake.refreshCalls).toBe(1);
    expect(has(r, 'capture-map-offline')).toBe(true);
    expect(has(r, 'capture-map-loading')).toBe(false);
    expect(maps()[0]).toBe(before); // nothing was thrown away
    fake.refreshTo = 'online';
    await press(r, 'capture-map-retry');
    expect(has(r, 'capture-map-offline')).toBe(false);
    expect(has(r, 'capture-map-loading')).toBe(true);
  });

  test('the Capture-step map does not listen to frames', async () => {
    createFakeConnectivityPort('online').install();
    await t.render(
      <SafeAreaProvider>
        <LocationPreviewMap evidence={{ latitude: 5.5, longitude: 79.5, obtainedAt: 1, source: 'device' }} />
      </SafeAreaProvider>,
    );
    await flush();
    expect(mock.last('maps').onDidFinishRenderingFrame).toBeUndefined();
    expect(mock.last('maps').onDidFinishRenderingFrameFully).toBeUndefined();
  });
});

describe('the Capture-step map is unchanged', () => {
  const evidence = { latitude: 5.5, longitude: 79.5, obtainedAt: 1, source: 'device' as const };

  test('it is "loaded" when the style has loaded (no wait for the rendered event) and keeps its Notice when offline', async () => {
    const r = await t.render(
      <SafeAreaProvider>
        <LocationPreviewMap evidence={evidence} />
      </SafeAreaProvider>,
    );
    await flush();
    expect(has(r, 'capture-map-loading')).toBe(true);
    await mapEvent('onDidFinishLoadingMap');
    expect(has(r, 'capture-map-loading')).toBe(false);
    await t.unmountAll();
    createFakeConnectivityPort('offline').install();
    const offline = await t.render(
      <SafeAreaProvider>
        <LocationPreviewMap evidence={evidence} />
      </SafeAreaProvider>,
    );
    await flush();
    expect(has(offline, 'capture-map-offline')).toBe(true);
    expect(has(offline, 'capture-map-retry')).toBe(false); // the Capture step has no Retry in this state
    expect(texts(offline)).not.toContain(en.map.tab.offlineTitle);
  });
});

describe('strings', () => {
  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s has the two new Map tab messages, different from English', (language, bundle) => {
    expect(bundle.map.tab.offlineTitle).not.toBe(en.map.tab.offlineTitle);
    expect(bundle.map.tab.slowTitle).not.toBe(en.map.tab.slowTitle);
    expect(language.length).toBe(2);
  });
});
