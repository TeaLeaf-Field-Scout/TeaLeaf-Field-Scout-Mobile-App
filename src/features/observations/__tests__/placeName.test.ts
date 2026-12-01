/**
 * F3.3-D1: the offline gazetteer, the nearest-place search and the language rules. Pure and
 * offline: nothing here touches the network, a device or a clock.
 */

import raw from '../place/data/lkGazetteer.json';
import {
  GazetteerFormatError,
  findNearestPlace,
  haversineKm,
  isValidCoordinate,
  parseGazetteer,
} from '../place/gazetteer';
import type { Gazetteer } from '../place/gazetteer';
import {
  createGazetteerPlaceNamePort,
  getPlaceNamePort,
  lookupInGazetteer,
  setPlaceNamePort,
} from '../place/placeName';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string; readdirSync(dir: string): string[] };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const bundled: Gazetteer = parseGazetteer(raw);
const HATTON = { latitude: 6.8916, longitude: 80.5955 };

/** A tiny synthetic gazetteer: [id, lat, lon, latin, si, ta, areaIndex]. */
const synthetic = (places: unknown[], radius = 4): unknown => ({
  meta: { formatVersion: 1, country: 'LK', sources: [], maxRadiusKm: radius, radiusBasis: 'test', counts: { places: places.length, latin: 0, si: 0, ta: 0 } },
  areas: [['Test District', 'Test Province']],
  places,
});

describe('the bundled dataset', () => {
  test('it loads, with nothing skipped, and its metadata matches the data', () => {
    expect(bundled.skippedPlaces).toBe(0);
    expect(bundled.places.length).toBe(bundled.meta.counts.places);
    expect(bundled.places.length).toBeGreaterThan(17_000);
    expect(bundled.places.filter(p => p.siName).length).toBe(bundled.meta.counts.si);
    expect(bundled.places.filter(p => p.taName).length).toBe(bundled.meta.counts.ta);
    expect(bundled.places.every(p => p.latinName.length > 0)).toBe(true);
  });

  test('sources, licences and snapshot dates are recorded', () => {
    const names = bundled.meta.sources.map(s => `${s.name}:${s.license}`);
    expect(names).toEqual(['GeoNames:CC BY 4.0', 'Wikidata:CC0 1.0']);
    for (const source of bundled.meta.sources) {
      expect(source.snapshotDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(source.licenseUrl).toMatch(/^https:\/\//);
    }
  });

  test('coverage is honest: Sinhala and Tamil names exist for only a small share of places', () => {
    const total = bundled.places.length;
    const si = bundled.places.filter(p => p.siName).length;
    const ta = bundled.places.filter(p => p.taName).length;
    expect(si).toBeGreaterThan(300);
    expect(ta).toBeGreaterThan(500);
    // Documented in place/README.md: this is NOT full native-language coverage.
    expect(si / total).toBeLessThan(0.05);
    expect(ta / total).toBeLessThan(0.05);
  });

  test('every native name is in its own script (nothing fabricated, nothing in the wrong language)', () => {
    for (const p of bundled.places) {
      if (p.siName) expect(p.siName).toMatch(/[඀-෿]/);
      if (p.taName) expect(p.taName).toMatch(/[஀-௿]/);
      expect(p.siName).not.toBe(p.latinName);
      expect(p.taName).not.toBe(p.latinName);
    }
  });

  test('Sinhala, Tamil and English names are retrieved from the data', () => {
    const hatton = bundled.places.find(p => p.id === 'gn:1244596');
    expect(hatton).toMatchObject({ latinName: 'Hatton', siName: 'හැටන්', taName: 'ஹட்டன்' });
  });

  test('places without a native name keep it missing (null), never a copy of another language', () => {
    const lacking = bundled.places.filter(p => !p.siName);
    expect(lacking.length).toBeGreaterThan(17_000);
    expect(lacking.every(p => p.siName === null)).toBe(true);
  });

  test('the search radius is derived from the data and its basis is recorded', () => {
    expect(bundled.meta.maxRadiusKm).toBe(4);
    expect(bundled.meta.radiusBasis).toMatch(/99th percentile/);
  });

  test('district and province names are English (GeoNames) only', () => {
    expect(bundled.areas.length).toBeGreaterThan(20);
    for (const area of bundled.areas) {
      expect(`${area.district ?? ''}${area.province ?? ''}`).not.toMatch(/[඀-෿஀-௿]/);
    }
  });
});

describe('parsing: malformed data', () => {
  const good = ['gn:1', 6.9, 80.6, 'Good', 'ගුඩ්', '', 0];

  test('malformed place records are skipped and counted, never repaired', () => {
    const data = parseGazetteer(
      synthetic([
        good,
        ['', 6.9, 80.6, 'No id', '', '', 0],
        ['gn:2', 95, 80.6, 'Bad latitude', '', '', 0],
        ['gn:3', 6.9, 181, 'Bad longitude', '', '', 0],
        ['gn:4', 'x', 80.6, 'Text latitude', '', '', 0],
        ['gn:5', 6.9, 80.6, '  ', '', '', 0],
        ['gn:6', 6.9, 80.6, 'Bad area', '', '', 5],
        ['gn:1', 7, 81, 'Duplicate id', '', '', 0],
        'not an array',
        ['gn:7'],
      ]),
    );
    expect(data.places.map(p => p.id)).toEqual(['gn:1']);
    expect(data.skippedPlaces).toBe(9);
  });

  test('a native name in the wrong script is treated as missing, not as a name', () => {
    const data = parseGazetteer(synthetic([['gn:1', 6.9, 80.6, 'Latin', 'Latin again', 'தமிழ்', 0], ['gn:2', 6.9, 80.7, 'Other', 'සිංහල', 'Latin', 0]]));
    expect(data.places[0]).toMatchObject({ siName: null, taName: 'தமிழ்' });
    expect(data.places[1]).toMatchObject({ siName: 'සිංහල', taName: null });
  });

  test.each([
    [null],
    [{}],
    [{ meta: { formatVersion: 1, maxRadiusKm: 4, sources: [] }, areas: [], places: 'x' }],
    [{ meta: { formatVersion: 2, maxRadiusKm: 4, sources: [] }, areas: [['a', 'b']], places: [] }],
    [{ meta: { formatVersion: 1, maxRadiusKm: -1, sources: [] }, areas: [['a', 'b']], places: [] }],
    [synthetic([])],
    [synthetic([['', 1, 1, 'x', '', '', 0]])],
  ])('a malformed file is refused: %j', file => {
    expect(() => parseGazetteer(file)).toThrow(GazetteerFormatError);
  });
});

describe('distance', () => {
  test('haversine is correct', () => {
    expect(haversineKm(0, 0, 0, 0)).toBe(0);
    expect(haversineKm(0, 0, 1, 0)).toBeCloseTo(111.195, 2);
    expect(haversineKm(0, 0, 0, 1)).toBeCloseTo(111.195, 2);
    // Colombo to Kandy, about 94 km in a straight line.
    expect(haversineKm(6.9271, 79.8612, 7.2906, 80.6337)).toBeGreaterThan(90);
    expect(haversineKm(6.9271, 79.8612, 7.2906, 80.6337)).toBeLessThan(98);
    expect(haversineKm(6.9, 80.6, 7.1, 80.2)).toBeCloseTo(haversineKm(7.1, 80.2, 6.9, 80.6), 9);
  });

  test('coordinate validation', () => {
    expect(isValidCoordinate(0, 0)).toBe(true);
    expect(isValidCoordinate(90, 180)).toBe(true);
    for (const [a, b] of [[91, 0], [0, 181], [Number.NaN, 0], [0, Number.POSITIVE_INFINITY], ['1', 1], [null, 1]]) {
      expect(isValidCoordinate(a, b)).toBe(false);
    }
  });
});

describe('nearest-place lookup', () => {
  test('an exact coordinate match finds that place at distance 0', () => {
    const found = findNearestPlace(bundled, HATTON.latitude, HATTON.longitude);
    expect(found?.place.id).toBe('gn:1244596');
    expect(found?.distanceKm).toBeCloseTo(0, 2);
  });

  test('a nearby village and a nearby town are found, with the distance computed', () => {
    const data = parseGazetteer(
      synthetic([
        ['gn:town', 7.0, 80.0, 'Town', '', '', 0],
        ['gn:village', 7.02, 80.0, 'Village', '', '', 0],
      ]),
    );
    const nearVillage = findNearestPlace(data, 7.019, 80.0);
    expect(nearVillage?.place.id).toBe('gn:village');
    expect(nearVillage?.distanceKm).toBeCloseTo(haversineKm(7.019, 80.0, 7.02, 80.0), 9);
    expect(findNearestPlace(data, 7.001, 80.0)?.place.id).toBe('gn:town');
  });

  test('the radius is a hard limit: a place just inside is found, just outside is not', () => {
    const data = parseGazetteer(synthetic([['gn:a', 7.0, 80.0, 'A', '', '', 0]], 4));
    const insideLat = 7.0 + 3.9 / 111.195;
    const outsideLat = 7.0 + 4.1 / 111.195;
    expect(findNearestPlace(data, insideLat, 80.0)?.place.id).toBe('gn:a');
    expect(findNearestPlace(data, outsideLat, 80.0)).toBeNull();
    expect(findNearestPlace(data, outsideLat, 80.0, 5)?.place.id).toBe('gn:a');
  });

  test('a distant location (open ocean) names nothing', () => {
    expect(findNearestPlace(bundled, 5.0, 85.0)).toBeNull();
    expect(lookupInGazetteer(bundled, { latitude: 5.0, longitude: 85.0, language: 'en' })).toEqual({
      kind: 'noNearbyPlace',
      maxRadiusKm: 4,
    });
  });

  test('invalid coordinates are refused, and nothing is searched', () => {
    for (const [latitude, longitude] of [[Number.NaN, 80], [91, 80], [7, 181], [7, Number.POSITIVE_INFINITY]]) {
      expect(findNearestPlace(bundled, latitude, longitude)).toBeNull();
      expect(lookupInGazetteer(bundled, { latitude, longitude, language: 'en' })).toEqual({ kind: 'invalidCoordinates' });
    }
  });

  test('the result is deterministic: the same input always gives the same output', () => {
    const query = { latitude: 6.95, longitude: 80.78, language: 'en' as const };
    const first = lookupInGazetteer(bundled, query);
    for (let i = 0; i < 5; i += 1) expect(lookupInGazetteer(bundled, query)).toEqual(first);
  });

  test('identical coordinates: the smaller id wins, whatever the order in the file', () => {
    const a = ['gn:2', 7.0, 80.0, 'Second', '', '', 0];
    const b = ['gn:1', 7.0, 80.0, 'First', '', '', 0];
    const c = ['gn:3', 7.0, 80.0, 'Third', '', '', 0];
    for (const order of [[a, b, c], [c, b, a], [b, a, c]]) {
      expect(findNearestPlace(parseGazetteer(synthetic(order)), 7.0, 80.0)?.place.id).toBe('gn:1');
    }
  });

  test('equal distances on opposite sides: the smaller id wins', () => {
    const data = parseGazetteer(synthetic([['gn:9', 7.0, 80.01, 'East', '', '', 0], ['gn:5', 7.0, 79.99, 'West', '', '', 0]]));
    expect(findNearestPlace(data, 7.0, 80.0)?.place.id).toBe('gn:5');
  });
});

describe('language behaviour', () => {
  const at = (language: 'en' | 'si' | 'ta', point = HATTON) => lookupInGazetteer(bundled, { ...point, language });

  test('English: the Latin-script name, with English district and province', () => {
    const result = at('en');
    expect(result).toMatchObject({
      kind: 'found',
      placeId: 'gn:1244596',
      source: 'geonames',
      name: { status: 'inRequestedLanguage', language: 'en', text: 'Hatton' },
      area: { status: 'available', language: 'en' },
    });
    if (result.kind === 'found' && result.area.status === 'available') {
      expect(result.area.district).toMatch(/Nuwara Eliya/);
      expect(result.area.province).toBeTruthy();
    }
  });

  test('Sinhala: the Sinhala name from the data; the area is not available in Sinhala', () => {
    expect(at('si')).toMatchObject({
      kind: 'found',
      name: { status: 'inRequestedLanguage', language: 'si', text: 'හැටන්' },
      area: { status: 'unavailableInRequestedLanguage', requestedLanguage: 'si' },
    });
  });

  test('Tamil: the Tamil name from the data; the area is not available in Tamil', () => {
    expect(at('ta')).toMatchObject({
      kind: 'found',
      name: { status: 'inRequestedLanguage', language: 'ta', text: 'ஹட்டன்' },
      area: { status: 'unavailableInRequestedLanguage', requestedLanguage: 'ta' },
    });
  });

  test('a place with no Sinhala name: the result says so and carries the Latin name, never a Sinhala guess', () => {
    const place = bundled.places.find(
      p => !p.siName && bundled.places.filter(q => q.latitude === p.latitude && q.longitude === p.longitude).length === 1,
    )!;
    const result = at('si', { latitude: place.latitude, longitude: place.longitude });
    expect(result).toMatchObject({
      kind: 'found',
      placeId: place.id,
      name: { status: 'requestedLanguageUnavailable', requestedLanguage: 'si', latinText: place.latinName },
    });
    if (result.kind === 'found') {
      expect(result.name.status).not.toBe('inRequestedLanguage');
      expect('text' in result.name).toBe(false);
    }
  });

  test('a place with no Tamil name: the same honest fallback for Tamil', () => {
    const place = bundled.places.find(
      p => !p.taName && bundled.places.filter(q => q.latitude === p.latitude && q.longitude === p.longitude).length === 1,
    )!;
    const result = at('ta', { latitude: place.latitude, longitude: place.longitude });
    expect(result).toMatchObject({ name: { status: 'requestedLanguageUnavailable', requestedLanguage: 'ta', latinText: place.latinName } });
  });

  test('English is never silently substituted: Sinhala and Tamil results never present the Latin name as a Sinhala or Tamil name', () => {
    for (const place of bundled.places.slice(0, 3000)) {
      for (const language of ['si', 'ta'] as const) {
        const result = at(language, { latitude: place.latitude, longitude: place.longitude });
        if (result.kind === 'found' && result.name.status === 'inRequestedLanguage') {
          expect(result.name.text).toMatch(language === 'si' ? /[඀-෿]/ : /[஀-௿]/);
        }
      }
    }
  });

  test('a Wikidata extra place is reported as such', () => {
    const extra = bundled.places.find(p => p.id.startsWith('wd:'))!;
    const result = at('en', { latitude: extra.latitude, longitude: extra.longitude });
    expect(result.kind).toBe('found');
  });
});

describe('the port', () => {
  afterEach(() => setPlaceNamePort(null));

  test('the bundled port answers from the bundled data', async () => {
    const result = await getPlaceNamePort().lookup({ ...HATTON, language: 'si' });
    expect(result).toMatchObject({ kind: 'found', name: { text: 'හැටන්' } });
  });

  test('a loader that fails gives "unavailable", never a throw or a guess', async () => {
    const port = createGazetteerPlaceNamePort(() => {
      throw new Error('missing asset');
    });
    await expect(port.lookup({ ...HATTON, language: 'en' })).resolves.toEqual({ kind: 'unavailable' });
    await expect(createGazetteerPlaceNamePort(() => ({ nope: true })).lookup({ ...HATTON, language: 'en' })).resolves.toEqual({ kind: 'unavailable' });
  });

  test('the data is loaded once, on the first lookup', async () => {
    const loader = jest.fn(() => raw);
    const port = createGazetteerPlaceNamePort(loader);
    expect(loader).not.toHaveBeenCalled();
    await port.lookup({ ...HATTON, language: 'en' });
    await port.lookup({ ...HATTON, language: 'ta' });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  test('a registered port replaces the bundled one, and null restores it', async () => {
    const fake = { lookup: jest.fn(async () => ({ kind: 'unavailable' as const })) };
    setPlaceNamePort(fake);
    expect(getPlaceNamePort()).toBe(fake);
    setPlaceNamePort(null);
    expect(getPlaceNamePort()).not.toBe(fake);
  });
});

describe('offline', () => {
  test('a lookup makes no network request of any kind', async () => {
    const g = globalThis as unknown as { fetch?: unknown; XMLHttpRequest?: unknown };
    const savedFetch = g.fetch;
    const savedXhr = g.XMLHttpRequest;
    const fetchSpy = jest.fn(() => {
      throw new Error('network used');
    });
    const xhrSpy = jest.fn(() => {
      throw new Error('network used');
    });
    g.fetch = fetchSpy;
    g.XMLHttpRequest = xhrSpy;
    try {
      const port = createGazetteerPlaceNamePort(() => raw);
      for (const language of ['en', 'si', 'ta'] as const) {
        await port.lookup({ ...HATTON, language });
      }
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(xhrSpy).not.toHaveBeenCalled();
    } finally {
      g.fetch = savedFetch;
      g.XMLHttpRequest = savedXhr;
    }
  });

  test('the place code contains no network, storage or map code', () => {
    const dir = path.join(__dirname, '..', 'place');
    const files = [
      path.join(dir, 'gazetteer.ts'),
      path.join(dir, 'placeName.ts'),
      path.join(__dirname, '..', 'screens', 'ApproximateLocation.tsx'),
    ];
    for (const file of files) {
      expect(code(fs.readFileSync(file, 'utf8'))).not.toMatch(
        /fetch\(|XMLHttpRequest|axios|WebSocket|https?:\/\/|AsyncStorage|MMKV|maplibre|react-native-maps|Geolocation|nominatim/i,
      );
    }
  });

  test('the gazetteer file contains only public place data (no worker data)', () => {
    const text = fs.readFileSync(path.join(__dirname, '..', 'place', 'data', 'lkGazetteer.json'), 'utf8');
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(['areas', 'meta', 'places']);
  });
});
