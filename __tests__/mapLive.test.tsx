/**
 * @format
 *
 * Map tab, phase 2 and 3 (accuracy circle, marker updates, pan/zoom/re-centre, live location). MapLibre is the Jest stand-in and the
 * location port is a fake: nothing here reads a GPS, requests a tile or touches a device. Positions are synthetic (a point in the
 * sea south-west of Sri Lanka).
 */

import React from 'react';
import { AppState, Linking } from 'react-native';
import { Switch } from '../src/components/common/Switch';
import { colors } from '../src/theme';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { MapScreen } from '../src/features/map/screens/MapScreen';
import { useAuthStore } from '../src/features/auth/authStore';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import type { LocationResult, LocationWatchHandlers } from '../src/features/observations/capture/ports';
import { createTestRenderer, hostElements } from '../test-utils/render';

declare const __dirname: string;
const navigationListeners: Record<string, () => void> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    isFocused: () => true,
    addListener: (name: string, fn: () => void) => {
      navigationListeners[name] = fn;
      return () => {
        delete navigationListeners[name];
      };
    },
  }),
}));

type MockProps = Record<string, unknown> & { dragPan?: boolean; touchRotate?: boolean; touchPitch?: boolean; touchZoom?: boolean; doubleTapZoom?: boolean };
const maplibre = require('@maplibre/maplibre-react-native') as {
  __mock: { state: { maps: MockProps[]; markers: Array<{ lngLat: [number, number] }>; sources: Array<{ id: string; data: { geometry: { coordinates: number[][][] }; properties: { accuracyMeters: number } } }>; layers: Array<{ type: string }>; eased: unknown[] }; last: (k: string) => MockProps; reset: () => void };
};
const mock = maplibre.__mock;

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
const LAT = 5.5;
const LON = 79.5;
const located = (lat: number, lon: number, accuracyMeters?: number): LocationResult => ({
  kind: 'located',
  evidence: { latitude: lat, longitude: lon, obtainedAt: 1, source: 'device', ...(accuracyMeters === undefined ? {} : { accuracyMeters }) },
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
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};

/** A fake port. `results` are returned by requestLocation in order; `watch` records the handlers and stops. */
function fakePort(results: LocationResult[], withWatch = true) {
  const queue = [...results];
  const watch = { handlers: null as LocationWatchHandlers | null, started: 0, stopped: 0 };
  setCapturePorts({
    location: {
      requestLocation: jest.fn(() => Promise.resolve(queue.shift() ?? ({ kind: 'failed' } as LocationResult))),
      ...(withWatch
        ? {
            watchLocation: jest.fn((handlers: LocationWatchHandlers) => {
              watch.handlers = handlers;
              watch.started += 1;
              return () => {
                watch.stopped += 1;
              };
            }),
          }
        : null),
    },
  });
  return watch;
}

let appStateHandler: ((state: string) => void) | null = null;
beforeEach(async () => {
  mock.reset();
  await i18n.changeLanguage('en');
  appStateHandler = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (s: string) => void) => {
    appStateHandler = fn;
    return { remove: () => {} };
  }) as never);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await t.unmountAll();
  useAuthStore.getState().reset();
  for (const key of Object.keys(navigationListeners)) delete navigationListeners[key];
});

describe('Accuracy circle', () => {
  test('a reported accuracy draws a GeoJSON circle (fill + outline) of that radius around the position', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    const source = mock.state.sources[mock.state.sources.length - 1];
    expect(source.id).toBe('accuracy-circle');
    expect(source.data.properties.accuracyMeters).toBe(30);
    const ring = source.data.geometry.coordinates[0];
    expect(ring).toHaveLength(65);
    expect(ring[0]).toEqual(ring[64]);
    expect(ring[0][0]).toBeGreaterThan(70); // longitude first
    expect(mock.state.layers.map(l => l.type).slice(-2)).toEqual(['fill', 'line']);
  });

  test.each([undefined, 0])('accuracy %p: there is no circle at all (nothing is invented)', async accuracy => {
    fakePort([located(LAT, LON, accuracy as number | undefined)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(mock.state.sources).toHaveLength(0);
    expect(mock.state.layers).toHaveLength(0);
    expect(has(r, 'maplibre-map')).toBe(true);
  });

  test('the accuracy is also in words (not by the circle alone), and a low accuracy has a warning that the circle is not certainty', async () => {
    fakePort([located(LAT, LON, 250)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(texts(r)).toContain(en.map.accuracyWords.veryPoor); // 250 m is above the last band
    expect(node(r, 'map-summary').props.accessibilityLabel).toContain('250'); // the number is still read aloud with the word
    expect(texts(r).join(' ')).not.toMatch(/Device GPS/); // the provenance wording left the Map tab
    expect(has(r, 'map-low-accuracy')).toBe(true); // visible while the card is collapsed
    expect(en.map.lowAccuracyBody).toMatch(/anywhere inside it or beyond/);
  });

  test('a good accuracy has no warning', async () => {
    fakePort([located(LAT, LON, 8)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-low-accuracy')).toBe(false);
    expect(has(r, 'map-no-accuracy')).toBe(false);
  });

  test('an unknown accuracy says so in words instead of a circle', async () => {
    fakePort([located(LAT, LON)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-no-accuracy')).toBe(true);
    expect(texts(r)).toContain(en.map.accuracyWords.unknown);
  });
});

describe('Marker and circle follow a new GPS result; a failed retry keeps the evidence', () => {
  test('Update my location moves the marker and the circle and eases the camera, without leaving the screen', async () => {
    fakePort([located(LAT, LON, 30), located(LAT + 0.01, LON + 0.01, 12)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(mock.state.markers[mock.state.markers.length - 1].lngLat).toEqual([LON, LAT]);
    const easedBefore = mock.state.eased.length;
    await press(r, 'map-update');
    expect(mock.state.markers[mock.state.markers.length - 1].lngLat).toEqual([LON + 0.01, LAT + 0.01]);
    expect(mock.state.sources[mock.state.sources.length - 1].data.properties.accuracyMeters).toBe(12);
    expect(mock.state.eased.length).toBeGreaterThan(easedBefore);
    expect(has(r, 'maplibre-map')).toBe(true);
  });

  test.each(['noFix', 'gpsDisabled', 'permissionDenied', 'timeout'] as const)('a failed retry (%s) keeps the valid position, the map and the circle', async kind => {
    fakePort([located(LAT, LON, 30), { kind }]);
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-update');
    expect(has(r, 'maplibre-map')).toBe(true);
    expect(mock.state.markers[mock.state.markers.length - 1].lngLat).toEqual([LON, LAT]);
    expect(has(r, 'map-refresh-failed')).toBe(true);
    expect(texts(r)).toContain(en.map.refreshFailedTitle);
  });

  test('a later good result clears the failure message', async () => {
    fakePort([located(LAT, LON, 30), { kind: 'noFix' }, located(LAT, LON, 10)]);
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-update');
    expect(has(r, 'map-refresh-failed')).toBe(true);
    await press(r, 'map-update');
    expect(has(r, 'map-refresh-failed')).toBe(false);
  });

  test('a permission problem on a retry offers the settings shortcut', async () => {
    fakePort([located(LAT, LON, 30), { kind: 'permissionBlocked' }]);
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-update');
    await press(r, 'map-open-settings');
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('Pan, zoom and re-centre', () => {
  test('on the Map tab panning and zoom are on; rotation and tilt stay off; the page does not scroll', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    const map = mock.last('maps');
    expect(map).toMatchObject({ dragPan: true, touchZoom: true, doubleTapZoom: true, touchRotate: false, touchPitch: false });
    // The Map tab is a bare (non-scrolling) screen: no scroll view around the map.
    expect(r.root.findAll(n => n.props.testID === 'maplibre-map')[0]).toBeTruthy();
    expect(r.root.findAllByProps({ testID: 'screen-scroll' })).toHaveLength(0);
  });

  test('the camera is not controlled by props while panning (they would fight the gesture)', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    const camera = mock.last('cameras') as Record<string, unknown>;
    expect(camera.center).toBeUndefined();
    expect(camera.initialViewState).toBeDefined();
  });

  test('the re-centre control is at least 48 dp, labelled, and eases the camera back to the marker', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    const button = node(r, 'map-recenter');
    const style = Object.assign({}, ...[button.props.style].flat(3).filter(Boolean));
    expect(style.width).toBeGreaterThanOrEqual(48);
    expect(style.height).toBeGreaterThanOrEqual(48);
    expect(button.props.accessibilityLabel).toBe(en.map.recenter);
    const before = mock.state.eased.length;
    await press(r, 'map-recenter');
    expect(mock.state.eased.length).toBe(before + 1);
    expect(mock.state.eased[mock.state.eased.length - 1]).toMatchObject({ center: [LON, LAT] });
  });

  test('the Capture preview stays non-draggable', () => {
    const fs = require('fs') as { readFileSync(p: string, e: 'utf8'): string };
    const path = require('path') as { join(...p: string[]): string };
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'observations', 'screens', 'LocationPreviewMap.tsx'), 'utf8');
    expect(source).toMatch(/interactive=\{fullHeight\}/);
    const step = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'observations', 'screens', 'LocationStep.tsx'), 'utf8');
    expect(step).not.toMatch(/fullHeight/);
  });

  test('panning or zooming cannot change a position: the map has no press, long-press or region handler', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    const map = mock.last('maps');
    for (const key of ['onPress', 'onLongPress', 'onRegionDidChange', 'onRegionIsChanging', 'onRegionWillChange']) {
      expect(map[key]).toBeUndefined();
    }
  });
});

describe('Collapsible details card', () => {
  test('collapsed by default; the toggle is >= 48 dp, labelled and announces expanded/collapsed', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-card-body')).toBe(false);
    const toggle = () => node(r, 'map-card-toggle');
    const style = Object.assign({}, ...[toggle().props.style].flat(3).filter(Boolean));
    expect(style.width).toBeGreaterThanOrEqual(48);
    expect(style.height).toBeGreaterThanOrEqual(48);
    expect(toggle().props.accessibilityLabel).toBe(en.map.expand);
    expect(toggle().props.accessibilityState).toEqual({ expanded: false });
    await press(r, 'map-card-toggle');
    expect(has(r, 'map-card-body')).toBe(true);
    expect(toggle().props.accessibilityLabel).toBe(en.map.collapse);
    expect(toggle().props.accessibilityState).toEqual({ expanded: true });
  });

  test('the expanded body scrolls inside the card and the card is capped at about half the screen', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-card-toggle');
    const card = node(r, 'map-details-card');
    const style = Object.assign({}, ...[card.props.style].flat(3).filter(Boolean));
    expect(style.maxHeight).toBeGreaterThan(0);
    const { height } = require('react-native').Dimensions.get('window');
    // Before the map area has been measured the card falls back to half the window; once measured it is capped by the area.
    expect(style.maxHeight).toBeLessThanOrEqual(Math.round(height * 0.5));
    expect(has(r, 'map-card-body')).toBe(true);
    // Everything under the header scrolls INSIDE the card (it gives height back when the card hits its cap).
    const scroll = Object.assign({}, ...[node(r, 'map-card-scroll').props.style].flat(3).filter(Boolean));
    expect(scroll.flexShrink).toBe(1);
    expect(style.overflow).toBe('hidden');
  });

  test('the short credit is visible collapsed and expanded, and the full attribution, both links and the Map privacy link are one tap away in both', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    const ids = ['capture-map-attribution', 'capture-map-attribution-link-0', 'capture-map-attribution-link-1', 'capture-map-privacy-link'];
    for (const expanded of [false, true]) {
      if (expanded) await press(r, 'map-card-toggle');
      expect(texts(r)).toContain(en.map.creditShort);
      for (const id of ids) expect(has(r, id)).toBe(false); // closed: only the short credit and the ⓘ are on the map
      await press(r, 'map-credit-sheet-trigger');
      for (const id of ids) expect(has(r, id)).toBe(true);
      await press(r, 'map-credit-sheet-close');
    }
  });

  test('the low-accuracy warning stays visible when the card is collapsed', async () => {
    fakePort([located(LAT, LON, 400)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-card-body')).toBe(false);
    expect(has(r, 'map-low-accuracy')).toBe(true);
  });
});

describe('Live location: Follow my location', () => {
  test('default OFF: nothing is watched until the worker turns it on', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(watch.started).toBe(0);
    expect(r.root.findByType(Switch).props.value).toBe(false);
    expect(node(r, 'map-follow').props.accessibilityState).toEqual({ checked: false, disabled: false });
    expect(node(r, 'map-follow').props.accessibilityRole).toBe('switch');
    expect(node(r, 'map-follow').props.accessibilityLabel).toBe(en.map.follow);
  });

  test('turning it on starts one watch; positions move the marker and the circle; turning it off stops it', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    await ReactTestRenderer.act(async () => {
      r.root.findByType(Switch).props.onValueChange(true);
    });
    expect(watch.started).toBe(1);
    await ReactTestRenderer.act(async () => {
      watch.handlers!.onPosition(located(LAT + 0.002, LON + 0.002, 9) as never);
    });
    expect(mock.state.markers[mock.state.markers.length - 1].lngLat).toEqual([LON + 0.002, LAT + 0.002]);
    expect(mock.state.sources[mock.state.sources.length - 1].data.properties.accuracyMeters).toBe(9);
    await ReactTestRenderer.act(async () => {
      r.root.findByType(Switch).props.onValueChange(false);
    });
    expect(watch.stopped).toBe(1);
  });

  test('Update my location is hidden while following', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-update')).toBe(true);
    await ReactTestRenderer.act(async () => {
      r.root.findByType(Switch).props.onValueChange(true);
    });
    expect(has(r, 'map-update')).toBe(false);
  });

  const follow = async (r: Renderer) => {
    await press(r, 'map-locate');
    await ReactTestRenderer.act(async () => {
      r.root.findByType(Switch).props.onValueChange(true);
    });
  };

  test('leaving the tab (blur) stops the watch and turns Follow off', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await follow(r);
    await ReactTestRenderer.act(async () => {
      navigationListeners.blur();
    });
    expect(watch.stopped).toBe(1);
    expect(r.root.findByType(Switch).props.value).toBe(false);
  });

  test('the app going to the background stops the watch', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await follow(r);
    await ReactTestRenderer.act(async () => {
      appStateHandler!('background');
    });
    expect(watch.stopped).toBe(1);
    expect(r.root.findByType(Switch).props.value).toBe(false);
  });

  test('signing out stops the watch', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    await ReactTestRenderer.act(async () => {
      useAuthStore.setState({ signedIn: true });
    });
    const r = await render();
    await follow(r);
    await ReactTestRenderer.act(async () => {
      useAuthStore.setState({ signedIn: false });
    });
    expect(watch.stopped).toBe(1);
  });

  test('unmounting the screen stops the watch', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await follow(r);
    await t.unmountAll();
    expect(watch.stopped).toBe(1);
  });

  test('a problem while following (permission lost, GPS off) stops following, keeps the position and offers Retry', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await follow(r);
    await ReactTestRenderer.act(async () => {
      watch.handlers!.onProblem({ kind: 'gpsDisabled' });
    });
    expect(r.root.findByType(Switch).props.value).toBe(false);
    expect(has(r, 'map-refresh-failed')).toBe(true);
    expect(has(r, 'map-update')).toBe(true); // Retry is back
    expect(has(r, 'maplibre-map')).toBe(true); // the last valid position is kept
    expect(watch.stopped).toBe(1);
  });

  test('a port with no watch has no Follow switch', async () => {
    fakePort([located(LAT, LON, 30)], false);
    const r = await render();
    await press(r, 'map-locate');
    expect(has(r, 'map-follow')).toBe(false);
  });

  test('positions are in memory only: no logging and no storage in the follow code', async () => {
    const fs = require('fs') as { readFileSync(p: string, e: 'utf8'): string };
    const path = require('path') as { join(...p: string[]): string };
    for (const file of ['useFollowMyLocation.ts', 'MapLocationPanel.tsx', 'MapDetailsCard.tsx']) {
      const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'map', file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(code).not.toMatch(/console\.|AsyncStorage|MMKV|SQLite|fetch\(|XMLHttpRequest|persist|setItem/);
    }
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(k => jest.spyOn(console, k).mockImplementation(() => {}));
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await follow(r);
    await ReactTestRenderer.act(async () => {
      watch.handlers!.onPosition(located(LAT + 0.001, LON, 9) as never);
    });
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toMatch(/79\.5|5\.5/);
    }
  });
});

describe('Map tab wording (nothing is recorded there)', () => {
  test('the credit sentence, the ready message and the map label say "current position", never "recorded location"', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-credit-sheet-trigger');
    expect(texts(r)).toContain(en.map.creditSentence);
    expect(en.map.creditSentence).toBe('This map shows your current position. Nothing is recorded.');
    expect(texts(r).join(' ')).not.toMatch(/recorded (location|coordinates)/i);
    expect(node(r, 'maplibre-map').parent).toBeTruthy();
    for (const text of [...Object.values(en.map.tab), en.map.readyBody, en.map.creditSentence]) {
      expect(text).not.toMatch(/recorded (location|coordinates)/i);
    }
    expect(en.capture.location.map.markerCaption).toMatch(/recorded location/); // the Capture step still says it
  });

  test('the same strings exist in si and ta', () => {
    const si = require('../src/i18n/locales/si.json');
    const ta = require('../src/i18n/locales/ta.json');
    for (const key of Object.keys(en.map.tab)) {
      expect(typeof si.map.tab[key]).toBe('string');
      expect(typeof ta.map.tab[key]).toBe('string');
    }
  });
});

describe('Follow my location: slide switch with a state word (2026-11-25)', () => {
  const word = (r: Renderer) => hostElements(r, 'Text').find(n => n.props.testID === 'map-follow-state')!.children.join('');

  test('OFF by default shows the word "Off" and a neutral track; turning it on shows "On" and a green track, and off again returns', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    const track = () => Object.assign({}, ...[node(r, 'map-follow-track').props.style].flat(3).filter(Boolean));
    expect(word(r)).toBe(en.switch.off);
    expect(track().backgroundColor).toBe(colors.border.strong);
    expect(node(r, 'map-follow').props.accessibilityState.checked).toBe(false);
    await press(r, 'map-follow');
    expect(word(r)).toBe(en.switch.on);
    expect(track().backgroundColor).toBe(colors.action.primary);
    expect(node(r, 'map-follow').props.accessibilityState.checked).toBe(true);
    expect(watch.started).toBe(1);
    await press(r, 'map-follow');
    expect(word(r)).toBe(en.switch.off);
    expect(watch.stopped).toBe(1);
  });

  test('the Follow target is at least 48 dp, keeps its name and hint, and the label is still beside it', async () => {
    fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    const style = Object.assign({}, ...[node(r, 'map-follow').props.style].flat(3).filter(Boolean));
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
    expect(style.minWidth).toBeGreaterThanOrEqual(48);
    expect(node(r, 'map-follow').props.accessibilityLabel).toBe(en.map.follow);
    expect(node(r, 'map-follow').props.accessibilityHint).toBe(en.map.followHint);
    expect(texts(r)).toContain(en.map.follow);
  });

  test('leaving the tab still turns it off and the word goes back to "Off" on return', async () => {
    const watch = fakePort([located(LAT, LON, 30)]);
    const r = await render();
    await press(r, 'map-locate');
    await press(r, 'map-follow');
    expect(word(r)).toBe(en.switch.on);
    await ReactTestRenderer.act(async () => {
      navigationListeners.blur?.();
    });
    expect(watch.stopped).toBe(1);
    expect(word(r)).toBe(en.switch.off);
  });
});
