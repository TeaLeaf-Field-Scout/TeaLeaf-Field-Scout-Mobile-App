/**
 * @format
 *
 * Attribution links on the map preview card. The gate is switched on for these tests only, with MapLibre replaced by
 * the Jest stand-in, and `Linking.openURL` replaced by a spy: nothing is opened, no map, network or device is involved.
 */

import React from 'react';
import { Linking } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { LocationPreviewMap } from '../screens/LocationPreviewMap';
import { MAP_PREVIEW_ENABLED, MAP_PROVIDER } from '../../../services/map/mapConfig';
import type { LocationEvidence } from '../capture/ports';
import { useAppStore } from '../../../store';
import { createTestRenderer, hostElements } from '../../../../test-utils/render';

jest.setTimeout(30000);

// The gate is OFF in the product (see `mapGate.test.tsx`); it is on here for these tests only. The links are read
// from the real configuration, except where a test swaps the provider through the getter below.
let mockProvider: unknown;
jest.mock('../../../services/map/mapConfig', () => {
  const actual = jest.requireActual('../../../services/map/mapConfig');
  mockProvider = actual.MAP_PROVIDER;
  return {
    ...actual,
    MAP_PREVIEW_ENABLED: true,
    get MAP_PROVIDER() {
      return mockProvider;
    },
  };
});
jest.mock('../../../services/connectivity', () => ({ useConnectivity: () => 'unknown' }));

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const actualProvider = (jest.requireActual('../../../services/map/mapConfig') as { MAP_PROVIDER: typeof MAP_PROVIDER }).MAP_PROVIDER;

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
const DEVICE: LocationEvidence = { latitude: 7.2906, longitude: 80.6337, accuracyMeters: 8, obtainedAt: 5000, deviceFixTime: 4000, source: 'device' };

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const renderMap = async (evidence: LocationEvidence | null): Promise<Renderer> => {
  const r = await t.render(<LocationPreviewMap evidence={evidence} />);
  await flush();
  return r;
};
const byId = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const textOf = (r: Renderer, id: string) => byId(r, id)[0]?.children.join('');
const linkNodes = (r: Renderer) => r.root.findAll(n => /^capture-map-attribution-link-\d$/.test(String(n.props.testID)) && n.props.onPress);
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};

let openURL: jest.SpyInstance;
beforeEach(async () => {
  mockProvider = actualProvider;
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  openURL.mockRestore();
  mockProvider = actualProvider;
  await setLanguage('en');
});

describe('configured links', () => {
  test('the real configuration has the gate on only with the pilot sign-off (checked in mapGate.test)', () => {
    const actual = jest.requireActual('../../../services/map/mapConfig') as { MAP_PREVIEW_ENABLED: boolean; MAP_PILOT_SIGNOFF: { scope: string } };
    expect(actual.MAP_PREVIEW_ENABLED).toBe(true);
    expect(actual.MAP_PILOT_SIGNOFF.scope).toBe('development and pilot only');
    expect(MAP_PREVIEW_ENABLED).toBe(true); // the suite's own override, as in the other map suites
  });

  test('OpenStreetMap and OpenMapTiles each have an https link and the credit text is unchanged', () => {
    expect(actualProvider.attribution.text).toBe('OpenFreeMap © OpenMapTiles Data from OpenStreetMap');
    expect(actualProvider.attribution.links).toEqual([
      { label: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
      { label: '© OpenMapTiles', url: 'https://openmaptiles.org/' },
    ]);
    for (const link of actualProvider.attribution.links ?? []) expect(link.url).toMatch(/^https:\/\//);
  });

  test('the links are frozen with the provider', () => {
    expect(Object.isFrozen(actualProvider.attribution.links)).toBe(true);
    for (const link of actualProvider.attribution.links ?? []) expect(Object.isFrozen(link)).toBe(true);
  });
});

describe('rendering', () => {
  test('the credit text stays visible and two links appear under it with link semantics', async () => {
    const r = await renderMap(DEVICE);
    expect(textOf(r, 'capture-map-attribution')).toBe('Map: OpenFreeMap © OpenMapTiles Data from OpenStreetMap');
    const links = linkNodes(r);
    expect(links).toHaveLength(2);
    expect(links.map(n => n.props.accessibilityRole)).toEqual(['link', 'link']);
    expect(links.map(n => n.props.accessibilityLabel)).toEqual(['© OpenStreetMap contributors', '© OpenMapTiles']);
    for (const n of links) expect(n.props.accessibilityHint).toBe('Opens in your browser');
  });

  test('each link is a full-size touch target', async () => {
    const r = await renderMap(DEVICE);
    const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(5).filter(Boolean));
    for (const n of linkNodes(r)) expect(flat(n.props.style).minHeight).toBeGreaterThanOrEqual(44);
  });

  test('nothing is opened by rendering', async () => {
    await renderMap(DEVICE);
    expect(openURL).not.toHaveBeenCalled();
  });

  test.each([
    ['en', en.capture.location.map.attributionLinkHint],
    ['si', si.capture.location.map.attributionLinkHint],
    ['ta', ta.capture.location.map.attributionLinkHint],
  ] as const)('%s: the hint is translated', async (language, hint) => {
    await setLanguage(language);
    const r = await renderMap(DEVICE);
    expect(hint).toBeTruthy();
    expect(linkNodes(r)[0].props.accessibilityHint).toBe(hint);
  });

  test('the hint exists in all three languages and differs from English in Sinhala and Tamil', () => {
    expect(si.capture.location.map.attributionLinkHint).not.toBe(en.capture.location.map.attributionLinkHint);
    expect(ta.capture.location.map.attributionLinkHint).not.toBe(en.capture.location.map.attributionLinkHint);
  });

  test('there are no links and no credit when no map is shown', async () => {
    const r = await renderMap(null);
    expect(byId(r, 'capture-map-attribution-links')).toHaveLength(0);
    expect(byId(r, 'capture-map-attribution')).toHaveLength(0);
  });
});

describe('opening a link', () => {
  test('a tap opens exactly that address, once', async () => {
    const r = await renderMap(DEVICE);
    await ReactTestRenderer.act(async () => {
      linkNodes(r)[0].props.onPress();
    });
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith('https://www.openstreetmap.org/copyright');
    await ReactTestRenderer.act(async () => {
      linkNodes(r)[1].props.onPress();
    });
    expect(openURL).toHaveBeenLastCalledWith('https://openmaptiles.org/');
  });

  test('a rejected open is swallowed and the card stays', async () => {
    openURL.mockRejectedValue(new Error('no browser'));
    const r = await renderMap(DEVICE);
    await ReactTestRenderer.act(async () => {
      linkNodes(r)[0].props.onPress();
    });
    await flush();
    expect(byId(r, 'capture-map-attribution')).toHaveLength(1);
  });

  test('a synchronous throw is swallowed too', async () => {
    openURL.mockImplementation(() => {
      throw new Error('boom');
    });
    const r = await renderMap(DEVICE);
    await ReactTestRenderer.act(async () => {
      linkNodes(r)[0].props.onPress();
    });
    expect(byId(r, 'capture-map-attribution')).toHaveLength(1);
  });

  test('a non-https address is never opened', async () => {
    mockProvider = Object.freeze({
      ...actualProvider,
      attribution: Object.freeze({ text: 'Test credit', links: Object.freeze([{ label: 'Plain', url: 'http://example.test/' }, { label: 'Other', url: 'ftp://example.test/file' }]) }),
    });
    const r = await renderMap(DEVICE);
    expect(linkNodes(r)).toHaveLength(2);
    await ReactTestRenderer.act(async () => {
      linkNodes(r).forEach(n => n.props.onPress());
    });
    expect(openURL).not.toHaveBeenCalled();
  });
});

describe('providers and structure', () => {
  test('a provider without links shows the credit text alone', async () => {
    mockProvider = Object.freeze({ ...actualProvider, attribution: Object.freeze({ text: 'Replacement Test Credit' }) });
    const r = await renderMap(DEVICE);
    expect(textOf(r, 'capture-map-attribution')).toBe('Map: Replacement Test Credit');
    expect(linkNodes(r)).toHaveLength(0);
    expect(byId(r, 'capture-map-attribution-links')).toHaveLength(0);
  });

  test('the visible link labels come from the configuration, not from the screen', () => {
    const screen = fs.readFileSync(path.join(__dirname, '..', 'screens', 'LocationPreviewMap.tsx'), 'utf8');
    const code = screen.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    expect(code).not.toMatch(/https?:\/\//);
    expect(code).not.toMatch(/OpenStreetMap|OpenMapTiles|openfreemap/i);
    expect(code).toMatch(/MAP_PROVIDER\.attribution\.links/);
  });

  test('the visible texts include the credit and both link labels', async () => {
    const r = await renderMap(DEVICE);
    const all = hostElements(r, 'Text').map(n => n.children.join(''));
    expect(all).toEqual(expect.arrayContaining(['© OpenStreetMap contributors', '© OpenMapTiles']));
  });
});
