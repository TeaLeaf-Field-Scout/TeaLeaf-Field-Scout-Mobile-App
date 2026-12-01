/**
 * @format
 *
 * Map preview, pilot phase 1 (sign-off in docs/MAP_SIGNOFF.md): the request policy (https only, allowed host only), the
 * bundled style, the opt-in "Show map" on the Capture step and the automatic load on the Map tab, the worker-facing privacy
 * notice in every language, the Figma markers, a read-only map, and no console or coordinate logging.
 *
 * MapLibre and the network are the Jest stand-in: no map request, GPS or device is involved. The request policy is therefore
 * checked with regular expressions and mocks only; it has not run against the real MapLibre on a device (needs D-G).
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { BUNDLED_STYLES } from '../src/services/map/bundledStyles';
import { MAP_PROVIDER, MAP_PREVIEW_ENABLED } from '../src/services/map/mapConfig';
import {
  BLOCKED_PATH,
  MAP_HOST_POLICY_ID,
  buildHostPolicyTransform,
  isAllowedMapUrl,
  isPlainHost,
} from '../src/services/map/mapHostPolicy';
import { findNearbyRoad, roadName, roadRef } from '../src/services/map/nearbyRoad';
import { LocationPreviewMap } from '../src/features/observations/screens/LocationPreviewMap';
import type { LocationEvidence } from '../src/features/observations/capture/ports';
import { useAppStore } from '../src/store';
import { hostElements } from '../test-utils/render';
import { LOCATION_DISCLOSURES, createDisclosedRenderer } from '../test-utils/openDisclosures';

declare const __dirname: string;
declare function require(id: 'fs'): {
  readFileSync(file: string, encoding: 'utf8'): string;
  readdirSync(dir: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
};
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const srcDir = path.join(__dirname, '..', 'src');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const sourcesIn = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : sourcesIn(full);
    }
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });

let mockConnectivity: 'online' | 'offline' | 'unknown' = 'unknown';
jest.mock('../src/services/connectivity', () => ({ useConnectivity: () => mockConnectivity }));

const maplibre = require('@maplibre/maplibre-react-native') as {
  __mock: {
    state: {
      maps: { mapStyle?: unknown }[];
      markers: { anchor?: string; lngLat?: number[] }[];
      transforms: Record<string, string>[];
      road: {
        point: number[];
        features: unknown[];
        failProject: boolean;
        failQuery: boolean;
        projectCalls: unknown[];
        queryCalls: { bounds: unknown; options: unknown }[];
      };
    };
    last: (key: 'maps' | 'markers') => { mapStyle?: unknown; anchor?: string; lngLat?: number[] };
    transformManager: { fail: boolean };
    reset: () => void;
  };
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
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(element);
  await flush();
  return r;
};
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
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

const DEVICE: LocationEvidence = { latitude: 6.8916, longitude: 80.5955, accuracyMeters: 8, obtainedAt: 5000, deviceFixTime: 4000, source: 'device' };
const MANUAL: LocationEvidence = { latitude: 7.2906, longitude: 80.6337, obtainedAt: 6000, source: 'manual' };
const privacy = (locale: typeof en) =>
  locale.capture.location.map.privacy.replace('{{provider}}', MAP_PROVIDER.name).replace('{{cdn}}', MAP_PROVIDER.cdn);

beforeEach(async () => {
  mock.reset();
  mockConnectivity = 'unknown';
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  await setLanguage('en');
});

describe('the request policy (host only, https only)', () => {
  const HOSTS = ['tiles.openfreemap.org'];

  test('only https addresses on the allowed host are allowed', () => {
    for (const url of [
      'https://tiles.openfreemap.org/styles/liberty',
      'https://tiles.openfreemap.org/planet/20261115_080022_pt/14/11700/7600.pbf',
      'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf',
    ]) {
      expect(isAllowedMapUrl(url, HOSTS)).toBe(true);
    }
    for (const url of [
      'http://tiles.openfreemap.org/styles/liberty', // not https
      'https://tiles.openfreemap.org.evil.example/x', // host only prefix-matches
      'https://evil.example/tiles.openfreemap.org/x',
      'https://tiles.openfreemap.org@evil.example/x', // user-info trick
      'https://tiles.openfreemap.org:8443/x', // other port
      'https://sub.tiles.openfreemap.org/x',
      'https://maps.example.test/style.json',
      'file:///data/style.json',
      '//tiles.openfreemap.org/x',
      '',
    ]) {
      expect(isAllowedMapUrl(url, HOSTS)).toBe(false);
    }
  });

  test('the transform refuses everything else and matches by host, never by path', () => {
    const tr = buildHostPolicyTransform(HOSTS);
    expect(tr.id).toBe(MAP_HOST_POLICY_ID);
    const applies = (url: string) => new RegExp(tr.match).test(url);
    // allowed: the rotating tile path is not a reason to block
    expect(applies('https://tiles.openfreemap.org/planet/20261115_080022_pt/3/1/2.pbf')).toBe(false);
    expect(applies('https://tiles.openfreemap.org/planet/99990101_000000_pt/3/1/2.pbf')).toBe(false);
    expect(applies('https://tiles.openfreemap.org/__blocked__')).toBe(false); // the safe target is itself allowed: no loop
    // refused
    for (const url of ['http://tiles.openfreemap.org/planet', 'https://tiles.openfreemap.org.evil.example/x', 'https://tiles.openfreemap.org@evil.example/x', 'https://other.example/a.pbf', 'ftp://tiles.openfreemap.org/x']) {
      expect(applies(url)).toBe(true);
      expect(url.replace(new RegExp(tr.find), tr.replace)).toBe(`https://tiles.openfreemap.org${BLOCKED_PATH}`);
    }
    // a refused request becomes a path on the allowed host: no other host is contacted, and it is not re-matched
    expect(isAllowedMapUrl(tr.replace, HOSTS)).toBe(true);
  });

  test('an empty or invalid allow-list throws, so the policy can never mean "allow everything"', () => {
    expect(() => buildHostPolicyTransform([])).toThrow();
    for (const bad of ['', 'localhost', 'https://tiles.openfreemap.org', 'tiles.openfreemap.org/path', '*.openfreemap.org', 'a b.example', 'tiles.openfreemap.org:443']) {
      expect(isPlainHost(bad)).toBe(false);
      expect(() => buildHostPolicyTransform([bad])).toThrow();
    }
    expect(buildHostPolicyTransform(['a.example', 'b.example']).match).toContain('a\\.example|b\\.example');
  });

  test('the provider allows exactly one host, and the policy is installed when the map module loads (once, in place)', () => {
    expect([...MAP_PROVIDER.allowedHosts]).toEqual(['tiles.openfreemap.org']);
    jest.isolateModules(() => {
      // a fresh module registry has its own MapLibre stand-in, so read the transforms from that one
      const isolated = (require('@maplibre/maplibre-react-native') as typeof maplibre).__mock;
      require('../src/services/map/MapPreview');
      expect(isolated.state.transforms).toHaveLength(1);
      expect(isolated.state.transforms[0]).toEqual(buildHostPolicyTransform(MAP_PROVIDER.allowedHosts));
    });
  });

  test('if the policy cannot be installed the map module does not load: the map fails closed', () => {
    jest.isolateModules(() => {
      (require('@maplibre/maplibre-react-native') as typeof maplibre).__mock.transformManager.fail = true;
      expect(() => require('../src/services/map/MapPreview')).toThrow();
    });
  });
});

describe('the bundled style', () => {
  const strings = (value: unknown): string[] =>
    typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];

  test('the provider has a bundled style, and the map uses it instead of loading a remote style', async () => {
    expect(BUNDLED_STYLES[MAP_PROVIDER.id]).toBeDefined();
    await render(<LocationPreviewMap evidence={DEVICE} />);
    expect(mock.last('maps').mapStyle).toBe(BUNDLED_STYLES[MAP_PROVIDER.id]);
    expect(typeof mock.last('maps').mapStyle).toBe('object');
  });

  test('every address inside it is https on the allowed host, and it names no other host, key or token', () => {
    const style = BUNDLED_STYLES[MAP_PROVIDER.id] as { sources: Record<string, { url?: string; tiles?: string[] }>; sprite: string; glyphs: string };
    // an address has a scheme and "//" (or starts with "//"); other strings such as "name:latin" are field names
    const urls = strings(style).filter(s => /^([a-z][a-z0-9+.-]*:)?\/\//i.test(s));
    expect(urls.length).toBeGreaterThanOrEqual(4);
    for (const url of urls) {
      expect(isAllowedMapUrl(url, MAP_PROVIDER.allowedHosts)).toBe(true);
    }
    expect(JSON.stringify(style)).not.toMatch(/api[_-]?key|access[_-]?token|apikey/i);
    expect(isAllowedMapUrl(style.glyphs, MAP_PROVIDER.allowedHosts)).toBe(true);
    expect(isAllowedMapUrl(style.sprite, MAP_PROVIDER.allowedHosts)).toBe(true);
    expect(Object.keys(style.sources).sort()).toEqual(['ne2_shaded', 'openmaptiles']);
  });
});

const fire = async (name: 'onDidFinishLoadingMap' | 'onDidFinishRenderingMapFully' | 'onDidFailLoadingMap') => {
  await ReactTestRenderer.act(async () => {
    (mock.last('maps') as unknown as Record<string, (() => void) | undefined>)[name]?.();
  });
  await flush();
};

describe('the map loads by itself when a recorded location exists', () => {
  test('with a recorded location the map is requested at once: no "Show map" step, no inline notice paragraph', async () => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(mock.state.maps).toHaveLength(1);
    expect(has(r, 'capture-map-show')).toBe(false);
    expect(texts(r)).not.toContain(privacy(en)); // the long paragraph is not on the screen
  });

  test('with no location, an invalid location or while offline there is no map and no request', async () => {
    const none = await render(<LocationPreviewMap evidence={null} />);
    expect(has(none, 'maplibre-map')).toBe(false);
    expect(has(none, 'capture-map-empty')).toBe(true);
    expect(has(none, 'capture-map-privacy-link')).toBe(false);
    await t.unmountAll();
    const bad = await render(<LocationPreviewMap evidence={{ ...DEVICE, latitude: 123 }} />);
    expect(has(bad, 'maplibre-map')).toBe(false);
    await t.unmountAll();
    mockConnectivity = 'offline';
    const off = await render(<LocationPreviewMap evidence={DEVICE} />);
    expect(has(off, 'capture-map-offline')).toBe(true);
    expect(has(off, 'maplibre-map')).toBe(false);
    expect(mock.state.maps).toHaveLength(0);
  });

  test('a new recorded location moves the map (still no extra step)', async () => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    await ReactTestRenderer.act(async () => {
      r.update(<LocationPreviewMap evidence={{ ...DEVICE, latitude: 7.0, longitude: 80.0 }} />);
    });
    await flush();
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(mock.last('markers').lngLat).toEqual([80.0, 7.0]);
  });
});

describe('the compact "Map privacy" link and sheet', () => {
  test('the link sits under the map: a button with an accessibility label, at least 48 dp high, with the info icon', async () => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    const link = r.root.find(n => n.props.testID === 'capture-map-privacy-link' && typeof n.type === 'string');
    expect(link.props.accessibilityRole).toBe('button');
    expect(link.props.accessibilityLabel).toBe(en.capture.location.map.privacyLink);
    expect(StyleSheet.flatten(link.props.style).minHeight).toBeGreaterThanOrEqual(48);
    expect(link.findAll(n => n.props.name === 'info').length).toBeGreaterThan(0);
    expect(texts(r)).toContain(en.capture.location.map.privacyLink);
  });

  test('closed: only the link is on screen. Open: the sheet shows the full notice (provider, CDN, IP address, viewed area, what is not sent)', async () => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    expect(has(r, 'capture-map-privacy')).toBe(false);
    await press(r, 'capture-map-privacy-link');
    expect(has(r, 'capture-map-privacy-sheet')).toBe(true);
    expect(texts(r)).toContain(privacy(en));
    expect(texts(r)).toContain(en.capture.location.map.privacyLink); // the sheet title
    const text = privacy(en);
    for (const part of [/OpenFreeMap/, /Cloudflare/, /IP address/, /area you are viewing/, /name, Worker ID and photos are not sent/, /GPS coordinates/]) {
      expect(text).toMatch(part);
    }
  });

  test('the Close button and the dimmed area close the sheet', async () => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    await press(r, 'capture-map-privacy-link');
    await press(r, 'capture-map-privacy-close');
    expect(has(r, 'capture-map-privacy')).toBe(false);
    await press(r, 'capture-map-privacy-link');
    expect(has(r, 'capture-map-privacy')).toBe(true);
    await press(r, 'capture-map-privacy-sheet-scrim');
    expect(has(r, 'capture-map-privacy')).toBe(false);
  });

  test('the attribution text, both attribution links and the marker caption are still there, unchanged', async () => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    await fire('onDidFinishLoadingMap');
    expect(has(r, 'capture-map-attribution')).toBe(true);
    expect(texts(r)).toContain('Map: OpenFreeMap © OpenMapTiles Data from OpenStreetMap');
    expect(has(r, 'capture-map-attribution-link-0')).toBe(true);
    expect(has(r, 'capture-map-attribution-link-1')).toBe(true);
    expect(texts(r)).toContain('The marker shows the recorded location (Device GPS).');
  });

  test('the link is still offered while the map fails to load (a request was attempted)', async () => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    await fire('onDidFailLoadingMap');
    expect(has(r, 'capture-map-error')).toBe(true);
    expect(has(r, 'capture-map-privacy-link')).toBe(true);
  });

  test('it exists in English, Sinhala and Tamil, takes the provider and CDN from the configuration, and is translated', () => {
    for (const locale of [en, si, ta]) {
      expect(locale.capture.location.map.privacy).toContain('{{provider}}');
      expect(locale.capture.location.map.privacy).toContain('{{cdn}}');
      expect(locale.capture.location.map.privacyLink.length).toBeGreaterThan(0);
      expect(locale.capture.location.map.privacyClose.length).toBeGreaterThan(0);
    }
    expect(si.capture.location.map.privacyLink).not.toBe(en.capture.location.map.privacyLink);
    expect(ta.capture.location.map.privacyLink).not.toBe(en.capture.location.map.privacyLink);
    expect(si.capture.location.map.privacy).not.toBe(en.capture.location.map.privacy);
    expect(ta.capture.location.map.privacy).not.toBe(en.capture.location.map.privacy);
    expect(MAP_PROVIDER.name).toBe('OpenFreeMap');
    expect(MAP_PROVIDER.cdn).toBe('Cloudflare');
  });

  test.each(['si', 'ta'] as const)('%s: the link and the sheet are in the worker\'s language', async language => {
    await setLanguage(language);
    const locale = language === 'si' ? si : ta;
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    expect(texts(r)).toContain(locale.capture.location.map.privacyLink);
    await press(r, 'capture-map-privacy-link');
    expect(texts(r)).toContain(privacy(locale));
    expect(texts(r)).toContain(locale.capture.location.map.privacyClose);
  });
});

describe('"Nearby road (from map)" (Map tab only): a local read of the tiles already on screen', () => {
  const near = { properties: { name: 'Near Road' }, geometry: { type: 'LineString', coordinates: [[80.5956, 6.8916], [80.5957, 6.8916]] } };
  const far = { properties: { name: 'Far Road' }, geometry: { type: 'LineString', coordinates: [[80.6, 6.8916], [80.601, 6.8916]] } };
  const layers = [...(MAP_PROVIDER.roadLayers?.names ?? []), ...(MAP_PROVIDER.roadLayers?.refs ?? [])];
  const loadMap = async (showNearbyRoad: boolean) => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} showNearbyRoad={showNearbyRoad} />);
    await fire('onDidFinishLoadingMap');
    await fire('onDidFinishRenderingMapFully');
    return r;
  };
  const line = (r: Renderer) => r.root.findAll(n => n.props.testID === 'capture-map-nearby-road' && typeof n.type === 'string')[0]?.children.join('');

  test('shows the nearest road name, labelled as coming from the map', async () => {
    mock.state.road.features = [far, near];
    const r = await loadMap(true);
    expect(line(r)).toBe('Nearby road (from map): Near Road');
  });

  test('it asks MapLibre locally: the layer ids of the style, a box of 48 px around the projected marker, no other input', async () => {
    mock.state.road.features = [near];
    await loadMap(true);
    expect(mock.state.road.projectCalls).toEqual([[DEVICE.longitude, DEVICE.latitude]]);
    expect(mock.state.road.queryCalls).toHaveLength(1);
    expect(mock.state.road.queryCalls[0]).toEqual({ bounds: [[152, 52], [248, 148]], options: { layers } });
    expect(layers.length).toBeGreaterThan(0);
  });

  test('a road with a name beats a nearer road number; a number is used only when nothing has a name', async () => {
    const nearRef = { properties: { ref: 'ZZ99' }, geometry: near.geometry };
    mock.state.road.features = [nearRef, far];
    expect(line(await loadMap(true))).toBe('Nearby road (from map): Far Road');
    await t.unmountAll();
    mock.reset();
    mock.state.road.features = [nearRef];
    expect(line(await loadMap(true))).toBe('Nearby road (from map): ZZ99');
  });

  test('a Latin and non-Latin name are shown together, as the style labels them', async () => {
    mock.state.road.features = [{ properties: { 'name:latin': 'Sample Road', 'name:nonlatin': 'නියැදි පාර' }, geometry: near.geometry }];
    expect(line(await loadMap(true))).toBe('Nearby road (from map): Sample Road නියැදි පාර');
  });

  test.each([
    ['no road label is drawn near the marker', () => { mock.state.road.features = []; }],
    ['a feature has no usable name or number', () => { mock.state.road.features = [{ properties: { class: 'primary' }, geometry: near.geometry }]; }],
    ['MapLibre cannot project the marker', () => { mock.state.road.failProject = true; mock.state.road.features = [near]; }],
    ['the rendered-feature query fails', () => { mock.state.road.failQuery = true; mock.state.road.features = [near]; }],
  ])('shows nothing when %s', async (_name, setup) => {
    setup();
    const r = await loadMap(true);
    expect(line(r)).toBeUndefined();
    expect(has(r, 'maplibre-map')).toBe(true); // the map itself is unaffected
  });

  test('shows nothing until the map has loaded, then appears (it is a label of the map)', async () => {
    mock.state.road.features = [near];
    const r = await render(<LocationPreviewMap evidence={DEVICE} showNearbyRoad />);
    await fire('onDidFinishRenderingMapFully');
    expect(line(r)).toBeUndefined();
    await fire('onDidFinishLoadingMap');
    expect(line(r)).toBe('Nearby road (from map): Near Road');
  });

  test('without showNearbyRoad (the Capture step) the map is never queried and no line exists', async () => {
    mock.state.road.features = [near];
    const r = await loadMap(false);
    expect(mock.state.road.projectCalls).toHaveLength(0);
    expect(mock.state.road.queryCalls).toHaveLength(0);
    expect(line(r)).toBeUndefined();
  });

  test('it asks once per map, however often the map reports "drawn"', async () => {
    mock.state.road.features = [near];
    await loadMap(true);
    await fire('onDidFinishRenderingMapFully');
    await fire('onDidFinishRenderingMapFully');
    expect(mock.state.road.queryCalls).toHaveLength(1);
  });

  test('no network request and no console output: the lookup is local and nothing logs the coordinates', async () => {
    const fetchSpy = jest.fn(() => Promise.reject(new Error('no network')));
    const net = globalThis as unknown as { fetch?: unknown };
    const original = net.fetch;
    net.fetch = fetchSpy;
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => jest.spyOn(console, m).mockImplementation(() => undefined));
    mock.state.road.features = [near];
    await loadMap(true);
    net.fetch = original;
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toMatch(/80\.5955|6\.8916/);
      spy.mockRestore();
    }
  });

  test('the style names the road label layers the configuration uses, and they are label layers of the road names', () => {
    const style = BUNDLED_STYLES[MAP_PROVIDER.id] as { layers: { id: string; type: string; 'source-layer'?: string }[] };
    for (const id of layers) {
      const layer = style.layers.find(l => l.id === id);
      expect(layer?.type).toBe('symbol');
      expect(layer?.['source-layer']).toBe('transportation_name');
    }
  });
});

describe('the nearby-road helper', () => {
  test('roadName follows the style rule and roadRef reads only the number', () => {
    expect(roadName({ name: 'Main Street' })).toBe('Main Street');
    expect(roadName({ name: 'Local', name_en: 'English Name' })).toBe('English Name');
    expect(roadName({ 'name:nonlatin': 'නියැදිය', 'name:latin': 'Sample' })).toBe('Sample නියැදිය');
    expect(roadName({ 'name:nonlatin': 'නියැදිය' })).toBe('නියැදිය');
    expect(roadName({ name: '   ' })).toBeNull();
    expect(roadName(null)).toBeNull();
    expect(roadRef({ ref: 'QQ77' })).toBe('QQ77');
    expect(roadRef({ ref: 235 })).toBeNull();
  });

  test('with no layer ids it returns null and does not touch the map', async () => {
    const project = jest.fn();
    const query = jest.fn();
    expect(await findNearbyRoad({ project, queryRenderedFeatures: query }, [80, 7], undefined)).toBeNull();
    expect(await findNearbyRoad({ project, queryRenderedFeatures: query }, [80, 7], { names: [], refs: [] })).toBeNull();
    expect(project).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
});

describe('markers (Figma) and a read-only map', () => {
  test('device GPS evidence gets the device-position ring and dot, centred', async () => {
    const r = await render(<LocationPreviewMap evidence={DEVICE} />);
    expect(has(r, 'map-preview-marker-device')).toBe(true);
    expect(mock.last('markers').anchor).toBe('center');
  });

  test('manual-selection evidence keeps the green pin, anchored at its tip', async () => {
    const r = await render(<LocationPreviewMap evidence={MANUAL} />);
    expect(has(r, 'map-preview-marker-device')).toBe(false);
    expect(mock.last('markers').anchor).toBe('bottom');
  });

  test('the map has no press, long-press or region handler, so it cannot change a recorded location', () => {
    for (const file of ['MapPreview.tsx']) {
      const source = code(fs.readFileSync(path.join(srcDir, 'services', 'map', file), 'utf8'));
      expect(source).not.toMatch(/onPress|onLongPress|onRegionDid|onRegionWill|onRegionIsChanging|onMapPress/);
      expect(source).not.toMatch(/capture|session|dispatch|setCapturePorts|useCaptureSession|evidence/i);
    }
  });
});

describe('no console output and no coordinate logging', () => {
  test('the map, location and capture code never writes to the console or a logger', () => {
    const files = [
      ...sourcesIn(path.join(srcDir, 'services', 'map')),
      ...sourcesIn(path.join(srcDir, 'services', 'location')),
      ...sourcesIn(path.join(srcDir, 'features', 'map')),
      ...sourcesIn(path.join(srcDir, 'features', 'observations', 'capture')),
      path.join(srcDir, 'features', 'observations', 'screens', 'LocationPreviewMap.tsx'),
      path.join(srcDir, 'features', 'observations', 'screens', 'MapPrivacySheet.tsx'),
      path.join(srcDir, 'features', 'observations', 'screens', 'LocationStep.tsx'),
      path.join(srcDir, 'features', 'observations', 'screens', 'ApproximateLocation.tsx'),
    ];
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const source = code(fs.readFileSync(file, 'utf8'));
      expect(`${file}: ${source.match(/console\s*\.\s*\w+|LogManager|\blogger\b/)?.[0] ?? ''}`).toBe(`${file}: `);
    }
  });
});

describe('the sign-off is recorded where it can be checked', () => {
  test('the shipped gate is on, and the documents state the open items and that the request policy is mock-tested only', () => {
    expect(MAP_PREVIEW_ENABLED).toBe(true);
    const hosts = fs.readFileSync(path.join(__dirname, '..', 'docs', 'MAP_HOSTS.md'), 'utf8');
    const signoff = fs.readFileSync(path.join(__dirname, '..', 'docs', 'MAP_SIGNOFF.md'), 'utf8');
    for (const doc of [hosts, signoff]) {
      expect(doc).toMatch(/OPEN ITEM/);
      expect(doc).toMatch(/usesCleartextTraffic/);
      expect(doc).toMatch(/mocks/);
      expect(doc).toMatch(/D-G/);
    }
    expect(signoff).toMatch(/debug\W+build/i);
    expect(signoff).toMatch(/release/i);
  });
});
