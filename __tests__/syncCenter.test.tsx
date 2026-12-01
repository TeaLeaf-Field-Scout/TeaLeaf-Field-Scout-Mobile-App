/**
 * @format
 *
 * Sync Center over the read-only SyncQueueRepository (Figma Sync Center: Queue, Empty queue, Loading, Couldn't Load, Offline).
 * The "unavailable" default is covered in completedScreens.test.tsx. Nothing here may offer retry, progress or a sync action.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { SyncCenterScreen } from '../src/features/sync/screens/SyncCenterScreen';
import { setObservationRepositories } from '../src/features/observations/repositories';
import type { SyncQueueRepository } from '../src/features/observations/repositories';
import { setConnectivitySource } from '../src/services/connectivity';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), popTo: jest.fn(), addListener: () => () => {} }),
}));

const t = createDisclosedRenderer('sync-caption-info', 'sync-offline-info');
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
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
const queue = (over: Partial<SyncQueueRepository>): void =>
  setObservationRepositories({
    syncQueue: {
      listQueue: () => Promise.resolve({ kind: 'loaded', items: [{ id: 'q1', title: 'OBS-006', meta: 'Waiting since 08:12', stateLabel: 'Queued', message: 'Server asked to wait', photoCount: 2 }] }),
      getQueueItem: () => Promise.resolve({ kind: 'notFound' }),
      ...over,
    },
  });

beforeEach(async () => {
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setObservationRepositories(null);
  setConnectivitySource(null);
});

describe('Sync Center queue', () => {
  test('lists each record with the supplied state text in a neutral chip, and offers no retry or sync action', async () => {
    queue({});
    const r = await render(<SyncCenterScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining(['OBS-006', 'Waiting since 08:12', 'Queued', 'Server asked to wait', en.sync.caption]));
    // Back and the information buttons are not queue actions.
    const actions = r.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        typeof n.props.onPress === 'function' &&
        n.props.testID !== 'app-bar-back' &&
        !/-info(-|$)/.test(String(n.props.testID)),
    );
    expect(actions).toHaveLength(0);
  });

  test('shows loading, the real empty state, and a retryable error', async () => {
    queue({ listQueue: () => new Promise(() => {}) });
    expect(has(await render(<SyncCenterScreen />), 'sync-loading')).toBe(true);
    await t.unmountAll();

    queue({ listQueue: () => Promise.resolve({ kind: 'loaded', items: [] }) });
    const empty = await render(<SyncCenterScreen />);
    expect(has(empty, 'sync-empty')).toBe(true);
    expect(has(empty, 'sync-unavailable')).toBe(false);
    await t.unmountAll();

    let calls = 0;
    queue({ listQueue: () => (++calls === 1 ? Promise.reject(new Error('x')) : Promise.resolve({ kind: 'loaded', items: [] })) });
    const r = await render(<SyncCenterScreen />);
    expect(has(r, 'sync-error')).toBe(true);
    await press(r, 'sync-try-again');
    expect(has(r, 'sync-empty')).toBe(true);
  });

  test('says saved data is saved, and says so when the device is offline', async () => {
    queue({ listQueue: () => Promise.resolve({ kind: 'cached', items: [{ id: 'q1', title: 'OBS-006' }], lastRefreshed: 'today 08:00' }) });
    setConnectivitySource({ getState: () => 'offline', subscribe: () => () => {} });
    const r = await render(<SyncCenterScreen />);
    expect(has(r, 'sync-offline')).toBe(true);
    expect(texts(r)).toContain(en.sync.cachedBody.replace('{{when}}', 'today 08:00'));
  });

  test('does not claim offline when the connection is unknown', async () => {
    queue({});
    expect(has(await render(<SyncCenterScreen />), 'sync-offline')).toBe(false);
  });
});
