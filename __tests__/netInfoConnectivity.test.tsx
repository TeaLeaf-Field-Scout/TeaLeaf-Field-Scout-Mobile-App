/**
 * @format
 *
 * Batch 2b: the real ConnectivityPort on NetInfo. The NetInfo module is a Jest mock (no real network). The last group runs the
 * library's REAL JavaScript with a mocked native module, to show that the app's configuration stops its reachability request.
 * Data is synthetic.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { LocationPreviewMap } from '../src/features/observations/screens/LocationPreviewMap';
import { TasksScreen } from '../src/features/tasks/screens/TasksScreen';
import { setTasksSource } from '../src/features/tasks/tasksSource';
import { getConnectivityState, recheckConnectivity, setConnectivityPort } from '../src/services/connectivity';
import {
  createNetInfoConnectivityPort,
  NETINFO_CONFIGURATION,
  registerNetInfoConnectivityPort,
} from '../src/services/connectivity/netInfoConnectivityPort';
import { resetAuthTestState } from '../test-utils/authScreens';
import { createTestRenderer } from '../test-utils/render';

jest.setTimeout(60000);

type Listener = (state: { isConnected: boolean | null }) => void;
const mockNet = {
  calls: [] as string[],
  listeners: [] as Listener[],
  refreshAnswer: true as boolean | null,
  configuration: undefined as unknown,
  emit(isConnected: boolean | null) {
    mockNet.listeners.forEach(listener => listener({ isConnected }));
  },
};

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    configure: (configuration: unknown) => {
      mockNet.calls.push('configure');
      mockNet.configuration = configuration;
    },
    addEventListener: (listener: Listener) => {
      mockNet.calls.push('addEventListener');
      mockNet.listeners.push(listener);
      return () => undefined;
    },
    refresh: async () => {
      mockNet.calls.push('refresh');
      return { isConnected: mockNet.refreshAnswer };
    },
  },
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), addListener: () => () => {} }),
}));

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 8; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const emit = async (isConnected: boolean | null) => {
  await ReactTestRenderer.act(async () => {
    mockNet.emit(isConnected);
  });
  await flush();
};

beforeEach(() => {
  mockNet.calls.length = 0;
  mockNet.listeners.length = 0;
  mockNet.refreshAnswer = true;
});

afterEach(async () => {
  await t.unmountAll();
  setConnectivityPort(null);
  setTasksSource(null);
  await resetAuthTestState();
});

describe('the NetInfo adapter', () => {
  test('configures the probe off BEFORE the first subscription, and subscribes once', () => {
    createNetInfoConnectivityPort();
    expect(mockNet.calls).toEqual(['configure', 'addEventListener']);
    expect(mockNet.configuration).toBe(NETINFO_CONFIGURATION);
    expect(NETINFO_CONFIGURATION.reachabilityShouldRun()).toBe(false);
    expect(NETINFO_CONFIGURATION.shouldFetchWiFiSSID).toBe(false);
    expect(Object.keys(NETINFO_CONFIGURATION).sort()).toEqual(['reachabilityShouldRun', 'shouldFetchWiFiSSID']); // no address of any kind
  });

  test('unknown until the first answer; then online/offline; a later "not resolved" keeps the last state', () => {
    registerNetInfoConnectivityPort();
    expect(getConnectivityState()).toBe('unknown');
    mockNet.emit(null);
    expect(getConnectivityState()).toBe('unknown');
    mockNet.emit(true);
    expect(getConnectivityState()).toBe('online');
    mockNet.emit(false);
    expect(getConnectivityState()).toBe('offline');
    mockNet.emit(null);
    expect(getConnectivityState()).toBe('offline');
  });

  test('listeners hear changes only, and stop after unsubscribing', () => {
    const port = createNetInfoConnectivityPort();
    const listener = jest.fn();
    const unsubscribe = port.subscribe(listener);
    mockNet.emit(true);
    mockNet.emit(true);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    mockNet.emit(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('refresh reads the network again (the Retry buttons)', async () => {
    registerNetInfoConnectivityPort();
    mockNet.emit(false);
    mockNet.refreshAnswer = true;
    expect(await recheckConnectivity()).toBe('online');
    expect(mockNet.calls).toContain('refresh');
  });
});

describe('online -> offline -> online through the real adapter reaches every consumer', () => {
  test('Login (button and banner), the Map tab message and the Tasks notice', async () => {
    setTasksSource({ listMyTasks: async () => ({ kind: 'empty' }), getMyTask: async () => ({ kind: 'notFound' }) });
    registerNetInfoConnectivityPort();
    const login = await render(<LoginScreen onForgotPassword={() => {}} />);
    const tasks = await render(<TasksScreen />);
    const map = await render(<LocationPreviewMap fullHeight evidence={{ latitude: 5.5, longitude: 79.5, obtainedAt: 1, source: 'device' }} />);
    const expectOffline = (offline: boolean) => {
      expect(has(login, 'login-unlock-offline')).toBe(offline);
      expect(has(login, 'login-offline-banner')).toBe(offline);
      expect(has(login, 'login-sign-in')).toBe(!offline);
      expect(has(tasks, 'tasks-offline')).toBe(offline);
      expect(has(map, 'capture-map-offline')).toBe(offline);
    };
    expectOffline(false); // unknown, before the first answer
    await emit(true);
    expectOffline(false);
    await emit(false);
    expectOffline(true);
    await emit(true);
    expectOffline(false);
  });
});

describe('the library itself, configured as the app does, makes no network request', () => {
  const GOOGLE_PROBE = /google|generate_204/;
  const nativeState = { type: 'wifi', isConnected: true, details: {} }; // no native "reachable" flag: the case that would start the probe

  /** Runs the REAL library code with a fake native module and returns the addresses it asked `fetch` for. */
  async function requestsMadeWith(configuration: object | undefined): Promise<string[]> {
    jest.useFakeTimers();
    const asked: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((url: string) => {
      asked.push(String(url));
      return Promise.resolve({ status: 204 });
    }) as unknown as typeof fetch;
    try {
      await jest.isolateModulesAsync(async () => {
        const { NativeModules } = require('react-native');
        const subscribers: ((state: object) => void)[] = [];
        NativeModules.RNCNetInfo = {
          addListener: () => {},
          removeListeners: () => {},
          configure: () => {},
          getCurrentState: async () => nativeState,
        };
        jest
          .spyOn(require('react-native').NativeEventEmitter.prototype, 'addListener')
          .mockImplementation(((_name: string, handler: (state: object) => void) => {
            subscribers.push(handler);
            return { remove: () => {} };
          }) as never);
        const NetInfo = (jest.requireActual('@react-native-community/netinfo') as { default?: never }) as unknown as {
          configure(c: object): void;
          addEventListener(listener: () => void): () => void;
          refresh(): Promise<unknown>;
        };
        if (configuration) {
          NetInfo.configure(configuration);
        }
        const unsubscribe = NetInfo.addEventListener(() => {});
        await NetInfo.refresh();
        subscribers.forEach(handler => handler({ ...nativeState, isConnected: false }));
        subscribers.forEach(handler => handler(nativeState));
        await jest.advanceTimersByTimeAsync(10 * 60 * 1000);
        unsubscribe();
      });
    } finally {
      globalThis.fetch = realFetch;
      jest.useRealTimers();
      jest.restoreAllMocks();
    }
    return asked;
  }

  test('control: without the configuration the library calls a Google address', async () => {
    const asked = await requestsMadeWith(undefined);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every(url => GOOGLE_PROBE.test(url))).toBe(true);
  });

  test('with the app configuration it calls nothing, over ten minutes of connect and disconnect', async () => {
    expect(await requestsMadeWith(NETINFO_CONFIGURATION)).toEqual([]);
  });
});
