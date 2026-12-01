/**
 * @format
 *
 * Batch 2, item 4: the ConnectivityPort. A fake port drives online -> offline -> online in every existing consumer: the Offline Login
 * button and the offline banner (PDF: the button is visible ONLY while offline), Forgot password, Home, Sync Center and the
 * Capture-step map. `unknown` is never treated as offline. The real NetInfo adapter has its own test (netInfoConnectivity.test.tsx).
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import { ForgotWorkerIdScreen } from '../src/features/auth/screens/ForgotWorkerIdScreen';
import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { setHomeSource } from '../src/features/home/homeSource';
import { HomeScreen } from '../src/features/home/screens/HomeScreen';
import type { HomeSummary } from '../src/features/home/types';
import { LocationPreviewMap } from '../src/features/observations/screens/LocationPreviewMap';
import { SyncCenterScreen } from '../src/features/sync/screens/SyncCenterScreen';
import { getConnectivityState, recheckConnectivity, setConnectivityPort, setConnectivitySource, useConnectivity } from '../src/services/connectivity';
import { useAppStore } from '../src/store';
import { createFakeConnectivityPort } from '../test-utils/fakeConnectivity';
import { createTestRenderer } from '../test-utils/render';
import { resetAuthTestState } from '../test-utils/authScreens';

jest.setTimeout(60000);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {} }),
}));

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const SUMMARY: HomeSummary = {
  scope: { estate: 'E-1', division: 'D-1', lastVerified: 'T-1' },
  counters: { drafts: 1, pendingSync: 2, failed: 3 },
  recent: [{ id: 'rec-a', title: 'Rec A', meta: 'Meta A', statusLabel: 'Label A' }],
};

const flush = async () => {
  for (let i = 0; i < 8; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const set = async (fake: ReturnType<typeof createFakeConnectivityPort>, state: 'online' | 'offline' | 'unknown') => {
  await ReactTestRenderer.act(async () => {
    fake.set(state);
  });
  await flush();
};

afterEach(async () => {
  setConnectivityPort(null);
  setHomeSource(null);
  await t.unmountAll();
  await resetAuthTestState();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});

describe('the port itself', () => {
  test('the default is unknown: nothing is claimed', () => {
    expect(getConnectivityState()).toBe('unknown');
  });

  test('a registered port supplies the state and every change reaches a hook', async () => {
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const seen: string[] = [];
    function Probe() {
      seen.push(useConnectivity());
      return null;
    }
    await t.render(<Probe />);
    await set(fake, 'offline');
    await set(fake, 'online');
    await set(fake, 'unknown');
    expect(seen).toEqual(expect.arrayContaining(['online', 'offline', 'unknown']));
    expect(seen[seen.length - 1]).toBe('unknown');
    expect(getConnectivityState()).toBe('unknown');
  });

  test('replacing the port stops listening to the old one; null restores unknown; the old name still works', async () => {
    const first = createFakeConnectivityPort('offline');
    first.install();
    expect(getConnectivityState()).toBe('offline');
    const second = createFakeConnectivityPort('online');
    setConnectivitySource(second.port);
    first.set('unknown'); // the replaced port no longer drives the app
    expect(getConnectivityState()).toBe('online');
    setConnectivityPort(null);
    expect(getConnectivityState()).toBe('unknown');
  });

  test('recheck asks the port to read the network again, returns the new state, and survives a failing or missing refresh', async () => {
    const fake = createFakeConnectivityPort('offline');
    fake.install();
    fake.refreshTo = 'online';
    expect(await recheckConnectivity()).toBe('online');
    expect(fake.refreshCalls).toBe(1);
    fake.refreshFails = true;
    expect(await recheckConnectivity()).toBe('online'); // no new information
    setConnectivityPort({ getState: () => 'offline', subscribe: () => () => undefined }); // a port with no refresh
    expect(await recheckConnectivity()).toBe('offline');
  });
});

describe('Login: the Offline Login button is visible ONLY while offline', () => {
  const login = () => render(<LoginScreen onForgotPassword={() => {}} />);

  test('online -> offline -> online: Log In and the offline button never show together, and the banner follows', async () => {
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const r = await login();
    expect(has(r, 'login-sign-in')).toBe(true);
    expect(has(r, 'login-unlock-offline')).toBe(false);
    expect(has(r, 'login-offline-banner')).toBe(false);
    await set(fake, 'offline');
    expect(has(r, 'login-unlock-offline')).toBe(true);
    expect(has(r, 'login-sign-in')).toBe(false);
    expect(has(r, 'login-offline-banner')).toBe(true);
    await set(fake, 'online');
    expect(has(r, 'login-sign-in')).toBe(true);
    expect(has(r, 'login-unlock-offline')).toBe(false);
    expect(has(r, 'login-offline-banner')).toBe(false);
  });

  test('unknown (before the first network answer) shows Log In and NEVER the offline button or banner', async () => {
    const r = await login();
    expect(getConnectivityState()).toBe('unknown');
    expect(has(r, 'login-sign-in')).toBe(true);
    expect(has(r, 'login-unlock-offline')).toBe(false);
    expect(has(r, 'login-offline-banner')).toBe(false);
  });
});

describe('Forgot password: recovery needs a connection', () => {
  test('the offline notice follows the connection and unknown is not offline', async () => {
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const r = await render(<ForgotWorkerIdScreen onBack={() => {}} onBackToSignIn={() => {}} onSend={() => {}} />);
    expect(has(r, 'forgot-offline-banner')).toBe(false);
    await set(fake, 'offline');
    expect(has(r, 'forgot-offline-banner')).toBe(true);
    await set(fake, 'online');
    expect(has(r, 'forgot-offline-banner')).toBe(false);
    await set(fake, 'unknown');
    expect(has(r, 'forgot-offline-banner')).toBe(false);
  });
});

describe('Home and Sync Center: offline notices', () => {
  test('Home shows its offline banner only while offline (loaded data stays)', async () => {
    setHomeSource({ getHomeSummary: async () => ({ kind: 'loaded', summary: SUMMARY }) });
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const r = await render(<HomeScreen />);
    expect(has(r, 'home-offline-banner')).toBe(false);
    await set(fake, 'offline');
    expect(has(r, 'home-offline-banner')).toBe(true);
    expect(has(r, 'home-recent-title')).toBe(true); // the loaded list is not hidden
    await set(fake, 'online');
    expect(has(r, 'home-offline-banner')).toBe(false);
  });

  test('Sync Center shows its offline notice only while offline', async () => {
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const r = await render(<SyncCenterScreen />);
    expect(has(r, 'sync-offline')).toBe(false);
    await set(fake, 'offline');
    expect(has(r, 'sync-offline')).toBe(true);
    await set(fake, 'online');
    expect(has(r, 'sync-offline')).toBe(false);
  });
});

describe('Capture-step map: offline message instead of a map request', () => {
  const evidence = { latitude: 5.5, longitude: 79.5, obtainedAt: 1, source: 'device' as const };

  test('offline shows the offline message and no map; back online mounts the map', async () => {
    const fake = createFakeConnectivityPort('offline');
    fake.install();
    const r = await render(<LocationPreviewMap evidence={evidence} />);
    expect(has(r, 'capture-map-offline')).toBe(true);
    expect(has(r, 'maplibre-map')).toBe(false);
    await set(fake, 'online');
    expect(has(r, 'capture-map-offline')).toBe(false);
    expect(has(r, 'maplibre-map')).toBe(true);
    await set(fake, 'offline'); // a map that is not yet loaded is replaced by the message again
    expect(has(r, 'capture-map-offline')).toBe(true);
  });
});
