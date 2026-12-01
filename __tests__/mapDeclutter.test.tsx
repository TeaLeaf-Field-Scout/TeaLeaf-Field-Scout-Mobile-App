/**
 * @format
 *
 * Map tab declutter (batch 1, commit 3). MapLibre is the Jest stand-in and the location port is a fake: nothing here reads a GPS,
 * requests a tile or touches a device. Positions are synthetic (a point in the sea south-west of Sri Lanka); the place name comes
 * from a fake place-name port. Jest has no layout engine, so the height rules are checked on the sizes the code computes from a
 * measured map area; the real fit at font scale 1.3 needs a device (see docs/MAP_PHASE2_3_DEVICE_CHECKLIST.md).
 */

import React from 'react';
import { Linking, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { MapScreen } from '../src/features/map/screens/MapScreen';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import type { LocationResult } from '../src/features/observations/capture/ports';
import { MAP_CARD_RESERVED_HEIGHT } from '../src/features/observations/screens/LocationPreviewMap';
import { setPlaceNamePort } from '../src/features/observations/place/placeName';
import { MAP_SLOW_LOAD_MS } from '../src/services/map/mapConfig';
import { createTestRenderer, hostElements } from '../test-utils/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true, addListener: () => () => {} }),
}));

// The first render in a file is slow on a loaded machine (the screen, i18n and the navigation stack load once).
jest.setTimeout(60000);
declare const __dirname: string;

type MockProps = Record<string, unknown>;
const maplibre = require('@maplibre/maplibre-react-native') as {
  __mock: { state: { maps: MockProps[]; road: { features: unknown[]; failQuery: boolean } }; last: (k: 'maps') => Record<string, () => void>; reset: () => void };
};
const mock = maplibre.__mock;

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
const LAT = 5.5;
const LON = 79.5;
const located = (accuracyMeters?: number): LocationResult => ({
  kind: 'located',
  evidence: { latitude: LAT, longitude: LON, obtainedAt: 1, source: 'device', ...(accuracyMeters === undefined ? {} : { accuracyMeters }) },
});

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
const node = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
const flat = (n: { props: { style?: unknown } }) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, unknown>;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
/** Document order of the host nodes that carry these testIDs (the order a screen reader reads them in). */
const orderOf = (r: Renderer, ids: string[]) => {
  const all = r.root.findAll(n => typeof n.type === 'string' && typeof n.props.testID === 'string');
  return ids.map(id => all.findIndex(n => n.props.testID === id));
};
const showPosition = async (accuracy?: number, extra: LocationResult[] = []) => {
  const queue = [located(accuracy), ...extra];
  setCapturePorts({ location: { requestLocation: jest.fn(() => Promise.resolve(queue.shift() ?? ({ kind: 'failed' } as LocationResult))) } });
  const r = await render();
  await press(r, 'map-locate');
  return r;
};

beforeEach(async () => {
  mock.reset();
  setPlaceNamePort({
    lookup: async () => ({
      kind: 'found',
      name: { status: 'inRequestedLanguage', text: 'Samplevillage' },
      area: { status: 'unavailable' },
    }),
  } as never);
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  await t.unmountAll();
  setCapturePorts(null);
  setPlaceNamePort(null);
});

describe('the credit on the map', () => {
  test('a short "© OpenStreetMap" and a 48 dp ⓘ are on the map; nothing else of the credit is', async () => {
    const r = await showPosition(8);
    expect(texts(r)).toContain('© OpenStreetMap');
    const trigger = node(r, 'map-credit-sheet-trigger');
    expect(trigger.props.accessibilityLabel).toBe(en.map.creditInfoLabel);
    expect(flat(trigger).width).toBeGreaterThanOrEqual(48);
    expect(flat(trigger).height).toBeGreaterThanOrEqual(48);
    for (const id of ['capture-map-attribution', 'capture-map-attribution-links', 'capture-map-privacy-link', 'capture-map-caption']) {
      expect(has(r, id)).toBe(false);
    }
  });

  test('the credit sits under the card in the same corner container, so the card cannot hide it', async () => {
    const r = await showPosition(8);
    const [card, credit] = orderOf(r, ['map-details-card', 'map-credit']);
    expect(card).toBeGreaterThan(-1);
    expect(credit).toBeGreaterThan(card); // after the card in the same bottom container: drawn below it, never underneath it
    const row = flat(node(r, 'map-credit'));
    expect(row.minHeight).toBeGreaterThanOrEqual(48);
    expect(row.backgroundColor).toBeDefined(); // its own background: legible over any tile and in sun glare
  });

  test('the ⓘ sheet holds the approved sentence, the attribution line, BOTH credit links, the place credit and the Map privacy link', async () => {
    const r = await showPosition(8);
    await press(r, 'map-credit-sheet-trigger');
    expect(texts(r)).toContain('This map shows your current position. Nothing is recorded.');
    expect(texts(r)).toContain(en.capture.location.map.attribution.replace('{{credits}}', 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap'));
    expect(texts(r).join(' ')).toMatch(/OpenFreeMap/);
    expect(texts(r).join(' ')).toMatch(/OpenMapTiles/);
    expect(texts(r).join(' ')).toMatch(/OpenStreetMap/);
    expect(texts(r)).toContain(en.capture.location.place.attribution);
    expect(has(r, 'capture-map-attribution-link-0')).toBe(true);
    expect(has(r, 'capture-map-attribution-link-1')).toBe(true);
    expect(has(r, 'capture-map-privacy-link')).toBe(true);
    // the old sentence is gone
    expect(texts(r).join(' ')).not.toMatch(/never changes a recorded location/i);
    expect(en.map.readyBody).not.toMatch(/never changes a recorded location/i);
  });

  test('both credit links open an https page only when tapped', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    const r = await showPosition(8);
    await press(r, 'map-credit-sheet-trigger');
    expect(open).not.toHaveBeenCalled();
    await press(r, 'capture-map-attribution-link-0');
    await press(r, 'capture-map-attribution-link-1');
    expect(open).toHaveBeenCalledTimes(2);
    for (const call of open.mock.calls) expect(String(call[0])).toMatch(/^https:\/\//);
  });

  test('the Map privacy link in the sheet closes the sheet and opens the full privacy notice', async () => {
    const r = await showPosition(8);
    await press(r, 'map-credit-sheet-trigger');
    await press(r, 'capture-map-privacy-link');
    expect(texts(r)).toContain(en.capture.location.map.privacy.replace('{{provider}}', 'OpenFreeMap').replace('{{cdn}}', 'Cloudflare'));
  });

  test('the credit is still reachable while the map has failed', async () => {
    const r = await showPosition(8);
    await ReactTestRenderer.act(async () => {
      mock.last('maps').onDidFailLoadingMap();
    });
    await flush();
    expect(has(r, 'capture-map-error')).toBe(true);
    expect(has(r, 'map-credit-sheet-trigger')).toBe(true);
    await press(r, 'map-credit-sheet-trigger');
    expect(has(r, 'capture-map-privacy-link')).toBe(true);
  });
});

describe('accuracy as a word, with the existing provisional bands', () => {
  test.each([
    [8, 'excellent', false],
    [15, 'good', false],
    [30, 'fair', true],
    [80, 'poor', true],
    [150, 'veryPoor', true],
  ] as const)('%p m: the word is "%s" and the low-accuracy warning is %p', async (meters, word, warns) => {
    const r = await showPosition(meters);
    expect(node(r, 'map-summary').children.join('')).toBe(en.map.accuracyWords[word]);
    expect(has(r, 'map-low-accuracy')).toBe(warns);
    // the number is not on a collapsed card (it is in the details and read aloud with the word)
    expect(texts(r).join(' ')).not.toContain(`${meters} m`);
  });

  test('an unknown accuracy says "Not reported" and shows the not-reported notice instead of the low-accuracy warning', async () => {
    const r = await showPosition(undefined);
    expect(node(r, 'map-summary').children.join('')).toBe(en.map.accuracyWords.unknown);
    expect(has(r, 'map-no-accuracy')).toBe(true);
    expect(has(r, 'map-low-accuracy')).toBe(false);
  });

  test('the bands are the existing ones: the card defines no threshold of its own', () => {
    const fs = require('fs');
    const path = require('path');
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'map', 'MapDetailsCard.tsx'), 'utf8');
    expect(source).toMatch(/PROVISIONAL_ACCURACY_LIMITS_METERS/);
    expect(source).not.toMatch(/(<=|>=|<|>)\s*\d{2,3}\b/);
    expect(source).not.toMatch(/Device GPS/);
  });

  test('the exact number is in the expanded details', async () => {
    const r = await showPosition(8);
    await press(r, 'map-card-toggle');
    expect(texts(r)).toContain(en.map.accuracyValue.replace('{{meters}}', '8'));
  });
});

describe('the expanded card: order and content', () => {
  test('collapsed: place name, accuracy word, refresh, chevron and Follow only (no coordinates)', async () => {
    const r = await showPosition(8);
    expect(has(r, 'map-place')).toBe(true);
    expect(texts(r)).toContain('Samplevillage');
    expect(has(r, 'map-summary')).toBe(true);
    expect(has(r, 'map-update')).toBe(true);
    expect(has(r, 'map-card-toggle')).toBe(true);
    expect(has(r, 'map-card-body')).toBe(false);
    expect(texts(r)).not.toContain('5.50000');
  });

  test('expanded, in order: place, nearby road, latitude, longitude, accuracy in metres, low-accuracy warning, settings shortcut', async () => {
    mock.state.road.features = [
      { properties: { name: 'Sample Road' }, geometry: { type: 'LineString', coordinates: [[79.5001, 5.5], [79.5002, 5.5]] } },
    ];
    const r = await showPosition(150, [{ kind: 'permissionDenied' }]);
    await ReactTestRenderer.act(async () => {
      mock.last('maps').onDidFinishLoadingMap();
      mock.last('maps').onDidFinishRenderingMapFully();
    });
    await flush();
    await press(r, 'map-update'); // a permission problem on a retry: the settings shortcut appears
    await press(r, 'map-card-toggle');
    const ids = ['map-place', 'capture-map-nearby-road', 'map-latitude', 'map-longitude', 'map-accuracy', 'map-low-accuracy', 'map-open-settings'];
    const order = orderOf(r, ids);
    for (const index of order) expect(index).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order); // document order equals the required visual order
    expect(texts(r)).toContain('Nearby road (from map): Sample Road');
  });

  test('the low-accuracy warning and the settings shortcut are not repeated: one copy collapsed, one copy expanded', async () => {
    const r = await showPosition(150, [{ kind: 'permissionDenied' }]);
    await press(r, 'map-update');
    for (const expanded of [false, true]) {
      if (expanded) await press(r, 'map-card-toggle');
      expect(r.root.findAll(n => n.props.testID === 'map-low-accuracy' && typeof n.type === 'string')).toHaveLength(1);
      expect(r.root.findAll(n => n.props.testID === 'map-open-settings' && typeof n.type === 'string')).toHaveLength(1);
    }
  });

  test('the "last known position" message stays on a failed retry', async () => {
    const r = await showPosition(8, [{ kind: 'noFix' }]);
    await press(r, 'map-update');
    expect(has(r, 'map-refresh-failed')).toBe(true);
    expect(texts(r)).toContain(en.map.refreshFailedTitle);
    expect(has(r, 'maplibre-map')).toBe(true);
  });

  test('expanding and collapsing is announced and the toggle reports its state', async () => {
    const { AccessibilityInfo } = require('react-native');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const r = await showPosition(8);
    await press(r, 'map-card-toggle');
    expect(announce).toHaveBeenLastCalledWith(en.map.expandedAnnouncement);
    expect(node(r, 'map-card-toggle').props.accessibilityState).toEqual({ expanded: true });
    await press(r, 'map-card-toggle');
    expect(announce).toHaveBeenLastCalledWith(en.map.collapsedAnnouncement);
  });

  test('the re-centre button is always visible (not only after a pan)', async () => {
    const r = await showPosition(8);
    expect(has(r, 'map-recenter')).toBe(true);
    await press(r, 'map-card-toggle');
    expect(has(r, 'map-recenter')).toBe(true);
  });
});

describe('no page scroll', () => {
  test('with a position the Map tab has no page scroll: only the card scrolls, inside itself', async () => {
    const r = await showPosition(8);
    expect(r.root.findAllByProps({ testID: 'screen-scroll' })).toHaveLength(0);
    expect(has(r, 'map-card-scroll')).toBe(true);
    const map = node(r, 'capture-map');
    expect(flat(map).flex).toBe(1); // the map fills the height it is given
    expect(r.root.findAll(n => n.props.testID === 'map-ready')).toHaveLength(0);
  });
});

describe('loading and failure', () => {
  test('a visible "Loading map…" state shows while the tiles load, with the 10-20 s hint, and goes away when the map has loaded', async () => {
    const r = await showPosition(8);
    expect(has(r, 'capture-map-loading')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.map.loading);
    expect(texts(r)).toContain(en.map.loadingHint);
    expect(node(r, 'capture-map-loading').parent).toBeTruthy();
    await ReactTestRenderer.act(async () => {
      mock.last('maps').onDidFinishLoadingMap(); // the style has loaded, but the tiles are not drawn yet
    });
    await flush();
    expect(has(r, 'capture-map-loading')).toBe(true); // batch 2: the Map tab waits for the RENDERED event
    await ReactTestRenderer.act(async () => {
      mock.last('maps').onDidFinishRenderingMapFully();
    });
    await flush();
    expect(has(r, 'capture-map-loading')).toBe(false);
  });

  test('a map that is slow says so in a short message and offers Retry; Retry starts a fresh load', async () => {
    jest.useFakeTimers();
    const r = await showPosition(8);
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(MAP_SLOW_LOAD_MS + 10);
    });
    expect(has(r, 'capture-map-slow')).toBe(true);
    expect(has(r, 'capture-map-retry')).toBe(true);
    expect(has(r, 'capture-map-loading')).toBe(false);
    await press(r, 'capture-map-retry');
    expect(has(r, 'capture-map-slow')).toBe(false);
    expect(has(r, 'capture-map-loading')).toBe(true);
  });

  test('when no map can load, a short message and Retry replace the map; the position and the card stay', async () => {
    const r = await showPosition(8);
    await ReactTestRenderer.act(async () => {
      mock.last('maps').onDidFailLoadingMap();
    });
    await flush();
    expect(has(r, 'capture-map-error')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.location.map.failedTitle, en.map.tab.failedBody]));
    expect(has(r, 'maplibre-map')).toBe(false);
    expect(has(r, 'map-details-card')).toBe(true);
    expect(texts(r)).toContain('Samplevillage');
    await press(r, 'capture-map-retry');
    expect(has(r, 'capture-map-error')).toBe(false);
    expect(has(r, 'maplibre-map')).toBe(true);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('the loading and failure strings exist in %s', (_language, bundle) => {
    for (const key of ['loadingHint'] as const) expect(typeof bundle.map[key]).toBe('string');
    expect(typeof bundle.capture.location.map.loading).toBe('string');
    expect(typeof bundle.capture.location.map.failedTitle).toBe('string');
    expect(typeof bundle.map.tab.failedBody).toBe('string');
  });
});

describe('the card never leaves the map (layout, en / si / ta)', () => {
  const mapArea = (r: Renderer) => {
    const candidates = r.root.findAll(
      n =>
        typeof n.type === 'string' &&
        typeof n.props.onLayout === 'function' &&
        n.findAll(d => d.props.testID === 'maplibre-map').length > 0,
    );
    return candidates[candidates.length - 1]; // the innermost view around the map
  };
  const measure = async (r: Renderer, height: number) => {
    await ReactTestRenderer.act(async () => {
      mapArea(r).props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } });
    });
    await flush();
  };

  test.each(['en', 'si', 'ta'] as const)('%s: the expanded card is capped below the top of the map area, so it cannot cover the header, the title or the status bar', async language => {
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage(language);
    });
    for (const areaHeight of [320, 480, 640, 760]) {
      const r = await showPosition(150, [{ kind: 'noFix' }]);
      await measure(r, areaHeight);
      await press(r, 'map-update'); // a failed update adds the longest content (message + warning)
      await press(r, 'map-card-toggle');
      const card = node(r, 'map-details-card');
      const { maxHeight, overflow } = flat(card) as { maxHeight: number; overflow: string };
      expect(maxHeight).toBeGreaterThan(0);
      // The cap leaves the whole reserved strip (credit row under the card, margins, re-centre strip) free inside the area ...
      expect(maxHeight + MAP_CARD_RESERVED_HEIGHT).toBeLessThanOrEqual(Math.max(areaHeight, 120 + MAP_CARD_RESERVED_HEIGHT));
      // ... and the card sits at the bottom of that area, so its top is at least the re-centre strip below the area top (>= 0).
      const cardTop = areaHeight - 8 /* bottom margin */ - 48 /* credit row */ - 4 /* gap */ - maxHeight;
      if (areaHeight >= 120 + MAP_CARD_RESERVED_HEIGHT) expect(cardTop).toBeGreaterThanOrEqual(0);
      expect(overflow).toBe('hidden'); // nothing inside can spill out of the card
      expect(flat(node(r, 'map-card-scroll')).flexShrink).toBe(1); // the content scrolls INSIDE the card
      await t.unmountAll();
      mock.reset();
    }
  });

  test.each(['si', 'ta'] as const)('%s: the card text has no letter spacing and no case transform, and rows wrap instead of being cut', async language => {
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage(language);
    });
    const r = await showPosition(150);
    await press(r, 'map-card-toggle');
    const card = node(r, 'map-details-card');
    const cardTexts = hostElements({ root: card } as unknown as Renderer, 'Text');
    expect(cardTexts.length).toBeGreaterThan(3);
    for (const text of cardTexts) {
      const style = flat(text);
      expect(style.letterSpacing ?? 0).toBe(0);
      expect(style.textTransform ?? 'none').toBe('none');
      expect(text.props.numberOfLines).toBeUndefined();
    }
    // the label and the accuracy word share a line that wraps when the font is large
    let row: ReactTestRenderer.ReactTestInstance | null = node(r, 'map-summary').parent;
    while (row && flat(row).flexWrap === undefined) row = row.parent;
    expect(row && flat(row).flexWrap).toBe('wrap');
  });

  test('the map area is measured, and until it is measured the card falls back to half the window (never more)', async () => {
    const r = await showPosition(8);
    const { height } = require('react-native').Dimensions.get('window');
    expect(flat(node(r, 'map-details-card')).maxHeight).toBeLessThanOrEqual(Math.round(height * 0.5));
    await measure(r, 500);
    expect(flat(node(r, 'map-details-card')).maxHeight).toBe(500 - MAP_CARD_RESERVED_HEIGHT);
  });
});

describe('strings', () => {
  test('en, si and ta have the same new map keys', () => {
    const keys = ['creditShort', 'creditInfoLabel', 'creditInfoTitle', 'creditInfoClose', 'creditInfoOpened', 'creditInfoClosed', 'creditSentence', 'accuracyLabel', 'expandedAnnouncement', 'collapsedAnnouncement', 'loadingHint'] as const;
    for (const bundle of [en, si, ta]) {
      for (const key of keys) expect(typeof bundle.map[key]).toBe('string');
      for (const key of ['excellent', 'good', 'fair', 'poor', 'veryPoor', 'unknown'] as const) expect(typeof bundle.map.accuracyWords[key]).toBe('string');
    }
    expect(si.map.creditSentence).not.toBe(en.map.creditSentence);
    expect(ta.map.creditSentence).not.toBe(en.map.creditSentence);
  });

  test('the new Sinhala and Tamil strings are on the native-review list as provisional', () => {
    const fs = require('fs');
    const path = require('path');
    const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'i18n', 'NATIVE_REVIEW_MAP_STRINGS.md'), 'utf8');
    for (const key of ['map.creditInfoLabel', 'map.creditInfoTitle', 'map.creditSentence', 'map.accuracyWords.excellent', 'map.accuracyWords.veryPoor', 'map.accuracyWords.unknown', 'map.readyBody', 'map.loadingHint', 'map.expandedAnnouncement']) {
      expect(doc).toContain('`' + key + '`');
    }
  });
});
