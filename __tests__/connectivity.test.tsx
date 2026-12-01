/**
 * @format
 */

import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {
  getConnectivityState,
  setConnectivitySource,
  useConnectivity,
} from '../src/services/connectivity';
import {
  getDemoConnectivity,
  resetDemoConnectivity,
  setDemoConnectivity,
} from '../src/dev/auth/demoConnectivity';
import { createFakeConnectivityPort } from '../test-utils/fakeConnectivity';
import { byTestId, createTestRenderer } from '../test-utils/render';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

const t = createTestRenderer();

function Probe() {
  const state = useConnectivity();
  return <Text testID="probe">{state}</Text>;
}

const shown = (r: ReactTestRenderer.ReactTestRenderer) => byTestId(r, 'probe').props.children;

beforeEach(() => {
  setConnectivitySource(null);
  resetDemoConnectivity();
});

afterEach(async () => {
  await t.unmountAll();
  setConnectivitySource(null);
  resetDemoConnectivity();
});

describe('connectivity port: the default is "unknown"', () => {
  test('with nothing registered the state is unknown', () => {
    expect(getConnectivityState()).toBe('unknown');
  });

  test('the hook reports unknown by default', async () => {
    const r = await t.render(<Probe />);
    expect(shown(r)).toBe('unknown');
  });

  test('registering null restores unknown', () => {
    const fake = createFakeConnectivityPort('online');
    fake.install();
    expect(getConnectivityState()).toBe('online');
    setConnectivitySource(null);
    expect(getConnectivityState()).toBe('unknown');
  });
});

describe('development demo connectivity: an override, never a replacement', () => {
  const globals = globalThis as unknown as { __DEV__: boolean };

  test('by default it hides nothing: the registered port is what the app sees', () => {
    const real = createFakeConnectivityPort('offline');
    real.install();
    expect(getDemoConnectivity()).toBeNull();
    expect(getConnectivityState()).toBe('offline');
  });

  test('a chosen value hides the real state, the hook follows, and null goes back to the CURRENT real state', async () => {
    const real = createFakeConnectivityPort('online');
    real.install();
    const r = await t.render(<Probe />);
    await ReactTestRenderer.act(() => {
      setDemoConnectivity('offline');
    });
    expect(shown(r)).toBe('offline');
    await ReactTestRenderer.act(() => {
      real.set('unknown'); // the real port keeps changing underneath
    });
    expect(shown(r)).toBe('offline');
    await ReactTestRenderer.act(() => {
      setDemoConnectivity(null);
    });
    expect(shown(r)).toBe('unknown');
  });

  test('registering the real port AFTER an override keeps the override until it is cleared (order does not matter)', () => {
    setDemoConnectivity('offline');
    createFakeConnectivityPort('online').install();
    expect(getConnectivityState()).toBe('offline');
    resetDemoConnectivity();
    expect(getConnectivityState()).toBe('online');
  });

  test('in a release build the override does nothing: it cannot mask the real adapter', () => {
    const real = createFakeConnectivityPort('online');
    real.install();
    globals.__DEV__ = false;
    try {
      setDemoConnectivity('offline');
      expect(getDemoConnectivity()).toBeNull();
      expect(getConnectivityState()).toBe('online');
    } finally {
      globals.__DEV__ = true;
    }
  });
});

describe('one real adapter, no demo code in production files', () => {
  const SRC = path.join(__dirname, '..', 'src');
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  /** Source text without comments, so a comment naming a thing is not a use of it. */
  const code = (file: string) =>
    fs
      .readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  const files = walk(SRC).filter(f => /\.(ts|tsx)$/.test(f));
  const production = files.filter(f => !f.includes(path.join('src', 'dev')));

  test('NetInfo is pinned, and only the adapter file imports it', () => {
    const users = files.filter(f => /from '@react-native-community\/netinfo'/.test(code(f))).map(f => f.replace(/\\/g, '/'));
    expect(users).toHaveLength(1);
    expect(users[0]).toMatch(/services\/connectivity\/netInfoConnectivityPort\.ts$/);
    const pkg = fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8');
    expect(pkg).toContain('"@react-native-community/netinfo": "12.0.1"');
  });

  test('isInternetReachable (the probe result) is never read', () => {
    for (const file of files) {
      expect(code(file)).not.toMatch(/isInternetReachable/);
    }
  });

  test('production files do not import the demo connectivity source', () => {
    for (const file of production) {
      expect(code(file)).not.toMatch(/demoConnectivity/);
    }
  });

  test('only the real adapter registers a connectivity port, and no production file sets the override', () => {
    for (const file of production.filter(f => !/(ConnectivityPort|netInfoConnectivityPort)\.ts$/.test(f))) {
      expect(code(file)).not.toMatch(/setConnectivity(Source|Port|Override)\(/);
    }
  });

  test('the app registers the real adapter at start', () => {
    expect(code(path.join(__dirname, '..', 'index.js'))).toMatch(/^registerNetInfoConnectivityPort\(\);/m);
  });
});
