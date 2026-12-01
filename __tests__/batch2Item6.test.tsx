/**
 * @format
 *
 * Batch 2, item 6: Open settings on the Capture Location step (shared with the Map tab), the Tasks tab offline notice and the Profile
 * loading state. Fakes only: no GPS, network or device. Data is synthetic.
 */

import React from 'react';
import { Linking } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import type { LocationResult } from '../src/features/observations/capture/ports';
import { resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { CaptureLocationScreen } from '../src/features/observations/screens/CaptureStepScreens';
import { setHomeSource } from '../src/features/home/homeSource';
import type { HomeSource } from '../src/features/home/homeSource';
import type { HomeSourceResult } from '../src/features/home/types';
import { ProfileScreen } from '../src/features/profile/screens/ProfileScreen';
import { TasksScreen } from '../src/features/tasks/screens/TasksScreen';
import { setTasksSource } from '../src/features/tasks/tasksSource';
import type { TasksSource } from '../src/features/tasks/tasksSource';
import { setConnectivityPort } from '../src/services/connectivity';
import { useAuthStore } from '../src/features/auth/authStore';
import { useAppStore } from '../src/store';
import { createFakeConnectivityPort } from '../test-utils/fakeConnectivity';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

declare const __dirname: string;
jest.setTimeout(60000);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), addListener: () => () => {} }),
}));

const t = createDisclosedRenderer('home-sample-banner-info', 'profile-sample-banner-info', 'home-scope-info', 'home-disclaimer-info', 'profile-device-details');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 8; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
  await t.openAll();
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  await ReactTestRenderer.act(async () => {
    await found[found.length - 1].props.onPress({});
  });
  await flush();
};
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};

afterEach(async () => {
  jest.restoreAllMocks();
  setConnectivityPort(null);
  setHomeSource(null);
  setTasksSource(null);
  setCapturePorts(null);
  resetCaptureSession();
  await t.unmountAll();
  useAuthStore.setState({ signedIn: false });
  await setLanguage('en');
});

describe('Capture Location step: Open settings on a permission problem', () => {
  const locate = async (result: LocationResult) => {
    setCapturePorts({ location: { requestLocation: jest.fn(() => Promise.resolve(result)) } });
    startCaptureSession();
    const r = await render(<CaptureLocationScreen />);
    expect(has(r, 'capture-location-open-settings')).toBe(false); // nothing asked yet: no settings button
    await press(r, 'capture-location-action');
    return r;
  };

  test.each(['permissionDenied', 'permissionBlocked'] as const)('%s shows the permission message and the Open settings button, which opens the phone settings', async kind => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined as never);
    open.mockClear(); // Linking is already a jest mock in the React Native preset, so counts carry over between tests
    const r = await locate({ kind });
    expect(has(r, 'capture-location-open-settings')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.attempt[kind].title);
    expect(texts(r)).toContain(en.map.openSettings);
    expect(open).not.toHaveBeenCalled(); // only when tapped
    await press(r, 'capture-location-open-settings');
    expect(open).toHaveBeenCalledTimes(1);
  });

  test.each(['gpsDisabled', 'noFix', 'timeout', 'deviceUnavailable', 'failed'] as const)('%s does not offer Open settings (it is not a permission problem)', async kind => {
    const r = await locate({ kind });
    expect(has(r, 'capture-location-open-settings')).toBe(false);
  });

  test('a located position offers no settings button', async () => {
    const r = await locate({ kind: 'located', evidence: { latitude: 5.5, longitude: 79.5, obtainedAt: 1, source: 'device', accuracyMeters: 8 } });
    expect(has(r, 'capture-location-open-settings')).toBe(false);
  });

  test('a failing system call never breaks the step', async () => {
    jest.spyOn(Linking, 'openSettings').mockRejectedValue(new Error('no settings app'));
    const r = await locate({ kind: 'permissionBlocked' });
    await press(r, 'capture-location-open-settings');
    expect(has(r, 'capture-location-open-settings')).toBe(true);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the permission message and the button label are translated', async (language, bundle) => {
    await setLanguage(language);
    const r = await locate({ kind: 'permissionDenied' });
    expect(texts(r)).toContain(bundle.capture.location.attempt.permissionDenied.title);
    expect(texts(r)).toContain(bundle.map.openSettings);
    expect(bundle.map.openSettings).not.toBe(en.map.openSettings);
  });

  test('the Location step and the Map tab use the same Open settings component', () => {
    const fs = require('fs');
    const path = require('path');
    const read = (...p: string[]) => fs.readFileSync(path.join(__dirname, '..', 'src', ...p), 'utf8');
    expect(read('features', 'observations', 'screens', 'LocationStep.tsx')).toMatch(/OpenSettingsButton/);
    expect(read('features', 'map', 'MapDetailsCard.tsx')).toMatch(/OpenSettingsButton/);
    expect(read('features', 'map', 'MapLocationPanel.tsx')).toMatch(/OpenSettingsButton/);
    expect(read('features', 'observations', 'screens', 'LocationStep.tsx')).not.toMatch(/Linking/);
  });
});

describe('Tasks tab: offline state', () => {
  const loadedSource = (): TasksSource => ({
    async listMyTasks() {
      return { kind: 'loaded', tasks: [{ task: { id: 'x1', title: 'Synthetic task X' }, assignment: { taskId: 'x1' } }] };
    },
    async getMyTask() {
      return { kind: 'notFound' };
    },
  });

  test('online -> offline -> online: a short notice shows while offline and a loaded list stays visible', async () => {
    setTasksSource(loadedSource());
    const fake = createFakeConnectivityPort('online');
    fake.install();
    const r = await render(<TasksScreen />);
    expect(has(r, 'tasks-offline')).toBe(false);
    expect(has(r, 'task-row-x1')).toBe(true);
    await ReactTestRenderer.act(async () => {
      fake.set('offline');
    });
    await flush();
    expect(has(r, 'tasks-offline')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.tasks.offlineTitle, en.tasks.offlineBody]));
    expect(has(r, 'task-row-x1')).toBe(true); // the list is not hidden
    await ReactTestRenderer.act(async () => {
      fake.set('online');
    });
    await flush();
    expect(has(r, 'tasks-offline')).toBe(false);
    expect(has(r, 'task-row-x1')).toBe(true);
  });

  test('unknown is not offline (no notice)', async () => {
    setTasksSource(loadedSource());
    const r = await render(<TasksScreen />);
    expect(has(r, 'tasks-offline')).toBe(false);
  });

  test('the notice also shows beside the empty and unavailable states', async () => {
    setTasksSource({ listMyTasks: async () => ({ kind: 'empty' }), getMyTask: async () => ({ kind: 'notFound' }) });
    createFakeConnectivityPort('offline').install();
    const r = await render(<TasksScreen />);
    expect(has(r, 'tasks-offline')).toBe(true);
    expect(has(r, 'tasks-empty')).toBe(true);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the notice is translated', async (language, bundle) => {
    await setLanguage(language);
    setTasksSource(loadedSource());
    createFakeConnectivityPort('offline').install();
    const r = await render(<TasksScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([bundle.tasks.offlineTitle, bundle.tasks.offlineBody]));
    expect(bundle.tasks.offlineBody).not.toBe(en.tasks.offlineBody);
  });
});

describe('Profile: loading state', () => {
  const SUMMARY = { scope: { estate: 'E-1', division: 'D-1' }, counters: { drafts: 1, pendingSync: 2, failed: 3 }, recent: [] };
  const rowValue = (r: Renderer, id: string) => {
    const found = r.root.findAll(n => n.props.testID === `${id}-value` && typeof n.type === 'string');
    return found.length ? found[0].children.join('') : undefined;
  };

  test('while the data loads: an indicator, and Scope and Unsent records say "Loading…" (not "Not available")', async () => {
    const never: HomeSource = { getHomeSummary: () => new Promise<HomeSourceResult>(() => {}) };
    setHomeSource(never);
    const r = await render(<ProfileScreen />);
    expect(has(r, 'profile-loading')).toBe(true);
    expect(texts(r)).toContain(en.profile.loading);
    expect(rowValue(r, 'profile-scope')).toBe(en.profile.loading);
    expect(rowValue(r, 'profile-unsent')).toBe(en.profile.loading);
    expect(texts(r)).not.toContain('E-1');
  });

  test('when the data arrives the indicator goes and the real values show', async () => {
    let resolve!: (value: HomeSourceResult) => void;
    setHomeSource({ getHomeSummary: () => new Promise<HomeSourceResult>(done => (resolve = done)) });
    const r = await render(<ProfileScreen />);
    expect(has(r, 'profile-loading')).toBe(true);
    await ReactTestRenderer.act(async () => {
      resolve({ kind: 'loaded', summary: SUMMARY });
    });
    await flush();
    expect(has(r, 'profile-loading')).toBe(false);
    expect(rowValue(r, 'profile-scope')).toBe(en.home.scopeSummary.replace('{{estate}}', 'E-1').replace('{{division}}', 'D-1'));
    expect(rowValue(r, 'profile-unsent')).not.toBe(en.profile.loading);
  });

  test('with no source (unavailable) there is no loading state: it says "Not available"', async () => {
    setHomeSource({ getHomeSummary: async () => ({ kind: 'unavailable' }) });
    const r = await render(<ProfileScreen />);
    expect(has(r, 'profile-loading')).toBe(false);
    expect(rowValue(r, 'profile-scope')).toBe(en.profile.notAvailable);
  });

  test('the read-only banner, the Sign out button and the rest stay on screen while loading', async () => {
    setHomeSource({ getHomeSummary: () => new Promise<HomeSourceResult>(() => {}) });
    const r = await render(<ProfileScreen />);
    for (const id of ['profile-readonly-banner', 'profile-account', 'profile-device', 'profile-sign-out']) {
      expect(has(r, id)).toBe(true);
    }
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the loading text is translated', async (language, bundle) => {
    await setLanguage(language);
    setHomeSource({ getHomeSummary: () => new Promise<HomeSourceResult>(() => {}) });
    const r = await render(<ProfileScreen />);
    expect(texts(r)).toContain(bundle.profile.loading);
    expect(bundle.profile.loading).not.toBe(en.profile.loading);
  });
});
