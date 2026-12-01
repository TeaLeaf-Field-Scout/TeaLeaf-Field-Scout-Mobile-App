/**
 * @format
 *
 * Dashboard D2: the Home data layer. View types, the HomeSource port, the
 * `unavailable` default, the labelled sample data, and the `useHomeSummary`
 * hook. None of it is wired to a screen, and none of it is a backend contract.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { getHomeSource, setHomeSource, unavailableHomeSource } from '../src/features/home/homeSource';
import type { HomeSource } from '../src/features/home/homeSource';
import {
  createEmptySampleHomeSummary,
  createSampleHomeSource,
  createSampleHomeSummary,
  installSampleHomeSource,
} from '../src/features/home/mock/sampleHome';
import type {
  HomeRecentRecord,
  HomeResult,
  HomeSourceResult,
  HomeSummary,
} from '../src/features/home/types';
import { useHomeSummary } from '../src/features/home/useHomeSummary';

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
declare function require(id: 'path'): { join(...parts: string[]): string; sep: string };
const nodeFs = require('fs');
const nodePath = require('path');

const SRC = nodePath.join(__dirname, '..', 'src');
const HOME = nodePath.join(SRC, 'features', 'home');
const read = (...parts: string[]) => nodeFs.readFileSync(nodePath.join(HOME, ...parts), 'utf8');
const walk = (dir: string): string[] =>
  nodeFs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = nodePath.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const devFlag = globalThis as unknown as { __DEV__: boolean };
const realDev = devFlag.__DEV__;
afterEach(() => {
  setHomeSource(null);
  devFlag.__DEV__ = realDev;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const SUMMARY: HomeSummary = {
  scope: { estate: 'E', division: 'D', lastVerified: 'V' },
  counters: { drafts: 0, pendingSync: 0, failed: 0 },
  recent: [],
};
const fixed = (result: HomeSourceResult | (() => Promise<HomeSourceResult>)): HomeSource => ({
  getHomeSummary: typeof result === 'function' ? result : async () => result,
});
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// ---------------------------------------------------------------------------
// types
// ---------------------------------------------------------------------------

describe('Home view types', () => {
  test('describe exactly what the Home design shows: scope, three counters, recent records', () => {
    const summary = createSampleHomeSummary();
    // `sample` marks the made-up data so every screen showing a count from it can say so (BUG-02).
    expect(Object.keys(summary).sort()).toEqual(['counters', 'recent', 'sample', 'scope']);
    expect(Object.keys(summary.scope).sort()).toEqual(['division', 'estate', 'lastVerified']);
    expect(Object.keys(summary.counters).sort()).toEqual(['drafts', 'failed', 'pendingSync']);
    for (const record of summary.recent) {
      expect(Object.keys(record).sort()).toEqual(['id', 'meta', 'statusLabel', 'title']);
    }
  });

  test('optional fields may be left out, and zero is a normal counter', () => {
    const minimal: HomeSummary = {
      scope: { estate: 'E', division: 'D' },
      counters: { drafts: 0, pendingSync: 0, failed: 0 },
      recent: [{ id: 'r', title: 'T' } as HomeRecentRecord],
    };
    expect(minimal.scope.lastVerified).toBeUndefined();
    expect(minimal.recent[0].meta).toBeUndefined();
    expect(minimal.recent[0].statusLabel).toBeUndefined();
    const states: HomeResult[] = [
      { kind: 'loading' },
      { kind: 'loaded', summary: minimal },
      { kind: 'cached', summary: minimal, lastRefreshed: 'x' },
      { kind: 'unavailable' },
      { kind: 'error' },
    ];
    expect(states.map(s => s.kind)).toEqual(['loading', 'loaded', 'cached', 'unavailable', 'error']);
  });

  test('they carry no worker identity, no backend field and no status vocabulary', () => {
    const code = read('types.ts')
      .split('\n')
      .filter(line => !/^\s*(\/\*\*|\*|\/\/)/.test(line))
      .join('\n');
    expect(code).not.toMatch(/workerId|workerRef|userId|worker:|token|endpoint|url\b|http/i);
    expect(code).not.toMatch(/\benum\b/);
    // The status is an opaque string, never a union of values.
    expect(code).toMatch(/statusLabel\?: string;/);
    expect(JSON.stringify(createSampleHomeSummary())).not.toMatch(/workerId|workerRef|userId|token/i);
  });
});

// ---------------------------------------------------------------------------
// HomeSource port and the unavailable default
// ---------------------------------------------------------------------------

describe('HomeSource and the unavailable default', () => {
  test('with nothing registered the active source is the unavailable default', async () => {
    expect(getHomeSource()).toBe(unavailableHomeSource);
    expect(await getHomeSource().getHomeSummary()).toEqual({ kind: 'unavailable' });
  });

  test('the default answers only "unavailable": no summary, no sample, no data of any kind', async () => {
    const result = await unavailableHomeSource.getHomeSummary();
    expect(Object.keys(result)).toEqual(['kind']);
    expect(JSON.stringify(result)).not.toMatch(/sample|summary|scope|counter|recent|estate|division/i);
    // It does so every time, in development and in release.
    devFlag.__DEV__ = false;
    expect(await unavailableHomeSource.getHomeSummary()).toEqual({ kind: 'unavailable' });
    devFlag.__DEV__ = true;
    expect(await unavailableHomeSource.getHomeSummary()).toEqual({ kind: 'unavailable' });
  });

  test('importing the sample module does not change the default: sample data is never silently used', async () => {
    // The sample module is imported at the top of this file; the default is still unavailable.
    expect(getHomeSource()).toBe(unavailableHomeSource);
    expect(await getHomeSource().getHomeSummary()).toEqual({ kind: 'unavailable' });
  });

  test('a registered source is used, and null restores the unavailable default', async () => {
    setHomeSource(fixed({ kind: 'loaded', summary: SUMMARY }));
    expect((await getHomeSource().getHomeSummary()).kind).toBe('loaded');
    setHomeSource(null);
    expect(getHomeSource()).toBe(unavailableHomeSource);
  });

  test('the port asks for nothing: no worker, scope or Division argument can be passed', () => {
    expect(unavailableHomeSource.getHomeSummary.length).toBe(0);
    expect(createSampleHomeSource().getHomeSummary.length).toBe(0);
    expect(read('homeSource.ts')).toMatch(/getHomeSummary\(\): Promise<HomeSourceResult>;/);
  });

  test('the port file does not import the sample data (or anything outside its own types)', () => {
    const imports = read('homeSource.ts').match(/^import .*$/gm) ?? [];
    expect(imports).toEqual(["import type { HomeSourceResult } from './types';"]);
  });
});

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------

describe('Sample Home data', () => {
  const strings = (value: unknown): string[] =>
    typeof value === 'string'
      ? [value]
      : value && typeof value === 'object'
        ? Object.values(value as Record<string, unknown>).flatMap(strings)
        : [];

  test('every string in the sample says "sample" and names nothing real', () => {
    for (const text of strings(createSampleHomeSummary())) {
      if (text.startsWith('sample-record-')) continue; // opaque ids
      expect(text).toMatch(/sample/i);
    }
    expect(JSON.stringify(createSampleHomeSummary())).not.toMatch(/EST-0|DIV-0|OBS-0|blight|Suspected/i);
  });

  test('the counts match the Figma Home Default frame (2 / 3 / 1) and there are three records', () => {
    const summary = createSampleHomeSummary();
    expect(summary.counters).toEqual({ drafts: 2, pendingSync: 3, failed: 1 });
    expect(summary.recent).toHaveLength(3);
    expect(new Set(summary.recent.map(r => r.id)).size).toBe(3);
  });

  test('the empty summary keeps the scope, has zero counters and no records', () => {
    const empty = createEmptySampleHomeSummary();
    expect(empty.counters).toEqual({ drafts: 0, pendingSync: 0, failed: 0 });
    expect(empty.recent).toEqual([]);
    expect(empty.scope).toEqual(createSampleHomeSummary().scope);
  });

  test('each call returns fresh data, so a caller cannot change what the next one sees', async () => {
    const source = createSampleHomeSource();
    const first = (await source.getHomeSummary()) as Extract<HomeSourceResult, { kind: 'loaded' }>;
    first.summary.counters.drafts = 99;
    first.summary.recent.pop();
    const second = (await source.getHomeSummary()) as Extract<HomeSourceResult, { kind: 'loaded' }>;
    expect(second.summary.counters.drafts).toBe(2);
    expect(second.summary.recent).toHaveLength(3);
  });

  test.each([
    ['loaded', 'loaded'],
    ['empty', 'loaded'],
    ['cached', 'cached'],
    ['error', 'error'],
    ['unavailable', 'unavailable'],
  ] as const)('the %s scenario answers kind "%s"', async (scenario, kind) => {
    const result = await createSampleHomeSource({ scenario }).getHomeSummary();
    expect(result.kind).toBe(kind);
    if (result.kind === 'cached') {
      expect(result.lastRefreshed).toMatch(/sample/i);
      expect(result.summary.recent).toHaveLength(3);
    }
    if (scenario === 'empty' && result.kind === 'loaded') {
      expect(result.summary.recent).toEqual([]);
    }
  });

  test('a delay makes the answer arrive later, so the loading state can be seen', async () => {
    jest.useFakeTimers();
    let answered = false;
    createSampleHomeSource({ delayMs: 500 })
      .getHomeSummary()
      .then(() => {
        answered = true;
      });
    await Promise.resolve();
    expect(answered).toBe(false);
    await jest.advanceTimersByTimeAsync(500);
    expect(answered).toBe(true);
  });

  test('outside development every sample source answers "unavailable" with no data', async () => {
    devFlag.__DEV__ = false;
    for (const scenario of ['loaded', 'empty', 'cached', 'error'] as const) {
      const result = await createSampleHomeSource({ scenario }).getHomeSummary();
      expect(result).toEqual({ kind: 'unavailable' });
    }
  });

  test('installing the sample is a no-op outside development, and works in development', async () => {
    devFlag.__DEV__ = false;
    installSampleHomeSource();
    expect(getHomeSource()).toBe(unavailableHomeSource);

    devFlag.__DEV__ = true;
    installSampleHomeSource({ scenario: 'empty' });
    expect(getHomeSource()).not.toBe(unavailableHomeSource);
    const result = await getHomeSource().getHomeSummary();
    expect(result.kind).toBe('loaded');
    setHomeSource(null);
    expect(getHomeSource()).toBe(unavailableHomeSource);
  });

  test('only the development-only installer imports the sample module: it cannot reach production by accident', () => {
    const sample = nodePath.join(HOME, 'mock', 'sampleHome.ts');
    const importers = walk(SRC)
      .filter(file => /\.tsx?$/.test(file) && file !== sample)
      .filter(file => /sampleHome/.test(nodeFs.readFileSync(file, 'utf8')))
      .map(file => file.split(nodePath.sep).slice(-3).join('/'));
    // D3: the one allowed importer is the dev installer, which HomeScreen loads only behind a __DEV__ check.
    expect(importers).toEqual(['dev/home/installHomeSample.ts']);
  });

  test('the sample sits under mock/ and is only reachable through homeSource, never the reverse', () => {
    expect(read('mock', 'sampleHome.ts')).toMatch(/from '\.\.\/homeSource'/);
    // Judged on code, not comments: neither file imports or requires anything under mock/.
    for (const file of ['homeSource.ts', 'useHomeSummary.ts']) {
      const code = read(file)
        .split('\n')
        .filter(line => /^\s*(import |export .* from |.*\brequire\()/.test(line))
        .join('\n');
      expect(code).not.toMatch(/sampleHome|mock\//);
    }
    expect(read('homeSource.ts')).not.toMatch(/\brequire\(/);
  });
});

// ---------------------------------------------------------------------------
// useHomeSummary
// ---------------------------------------------------------------------------

describe('useHomeSummary', () => {
  let latest!: ReturnType<typeof useHomeSummary>;
  const renders: ReactTestRenderer.ReactTestRenderer[] = [];

  function Probe() {
    latest = useHomeSummary();
    return null;
  }
  const flush = async () => {
    for (let i = 0; i < 6; i += 1) {
      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });
    }
  };
  const mount = async () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      r = ReactTestRenderer.create(<Probe />);
    });
    renders.push(r);
    return r;
  };
  afterEach(async () => {
    await ReactTestRenderer.act(() => {
      while (renders.length) renders.pop()!.unmount();
    });
  });

  test('starts in loading, then reports a loaded summary', async () => {
    const gate = deferred<HomeSourceResult>();
    setHomeSource(fixed(() => gate.promise));
    await mount();
    expect(latest.result).toEqual({ kind: 'loading' });
    await ReactTestRenderer.act(async () => gate.resolve({ kind: 'loaded', summary: SUMMARY }));
    await flush();
    expect(latest.result).toEqual({ kind: 'loaded', summary: SUMMARY });
  });

  test('reports a cached summary with when it was last refreshed', async () => {
    setHomeSource(fixed({ kind: 'cached', summary: SUMMARY, lastRefreshed: 'R' }));
    await mount();
    await flush();
    expect(latest.result).toEqual({ kind: 'cached', summary: SUMMARY, lastRefreshed: 'R' });
  });

  test('with no source registered it reports "unavailable" and never any data', async () => {
    await mount();
    await flush();
    expect(latest.result).toEqual({ kind: 'unavailable' });
    expect(JSON.stringify(latest.result)).not.toMatch(/sample|scope|counters|recent/i);
  });

  test('a source that answers "unavailable" or "error" is reported as such', async () => {
    setHomeSource(fixed({ kind: 'unavailable' }));
    await mount();
    await flush();
    expect(latest.result.kind).toBe('unavailable');
    await ReactTestRenderer.act(() => {
      renders.pop()!.unmount();
    });
    setHomeSource(fixed({ kind: 'error' }));
    await mount();
    await flush();
    expect(latest.result.kind).toBe('error');
  });

  test('a source that rejects, or throws synchronously, is reported as "error"', async () => {
    setHomeSource(fixed(() => Promise.reject(new Error('x'))));
    await mount();
    await flush();
    expect(latest.result).toEqual({ kind: 'error' });
    await ReactTestRenderer.act(() => {
      renders.pop()!.unmount();
    });
    setHomeSource({
      getHomeSummary: () => {
        throw new Error('sync');
      },
    });
    await mount();
    await flush();
    expect(latest.result).toEqual({ kind: 'error' });
  });

  test('a pending source stays in loading', async () => {
    setHomeSource(fixed(() => new Promise<HomeSourceResult>(() => {})));
    await mount();
    await flush();
    expect(latest.result).toEqual({ kind: 'loading' });
  });

  test('nothing retries by itself: after an error the source is asked exactly once', async () => {
    jest.useFakeTimers();
    const ask = jest.fn(async (): Promise<HomeSourceResult> => ({ kind: 'error' }));
    setHomeSource({ getHomeSummary: ask });
    await mount();
    await flush();
    await ReactTestRenderer.act(async () => {
      await jest.advanceTimersByTimeAsync(60_000);
    });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(latest.result.kind).toBe('error');
  });

  test('reload goes back to loading and asks the source again, and reads the source registered at that moment', async () => {
    setHomeSource(fixed({ kind: 'error' }));
    await mount();
    await flush();
    expect(latest.result.kind).toBe('error');

    const gate = deferred<HomeSourceResult>();
    setHomeSource(fixed(() => gate.promise));
    await ReactTestRenderer.act(() => latest.reload());
    expect(latest.result).toEqual({ kind: 'loading' });
    await ReactTestRenderer.act(async () => gate.resolve({ kind: 'loaded', summary: SUMMARY }));
    await flush();
    expect(latest.result.kind).toBe('loaded');
  });

  test('a late answer from a superseded request is ignored', async () => {
    const first = deferred<HomeSourceResult>();
    const second = deferred<HomeSourceResult>();
    const answers = [first, second];
    setHomeSource(fixed(() => answers.shift()!.promise));
    await mount();
    await ReactTestRenderer.act(() => latest.reload());
    // The newer request answers first; the older one arrives late with different data.
    await ReactTestRenderer.act(async () => second.resolve({ kind: 'loaded', summary: SUMMARY }));
    await flush();
    await ReactTestRenderer.act(async () => first.resolve({ kind: 'error' }));
    await flush();
    expect(latest.result).toEqual({ kind: 'loaded', summary: SUMMARY });
  });

  test('an answer that arrives after unmount changes nothing and logs no warning', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const gate = deferred<HomeSourceResult>();
    setHomeSource(fixed(() => gate.promise));
    const r = await mount();
    await ReactTestRenderer.act(() => {
      renders.splice(renders.indexOf(r), 1);
      r.unmount();
    });
    await ReactTestRenderer.act(async () => gate.resolve({ kind: 'loaded', summary: SUMMARY }));
    await flush();
    expect(error).not.toHaveBeenCalled();
    expect(latest.result).toEqual({ kind: 'loading' });
  });

  test('works with the sample source in development, and shows each design state', async () => {
    for (const [scenario, kind] of [
      ['loaded', 'loaded'],
      ['empty', 'loaded'],
      ['cached', 'cached'],
      ['error', 'error'],
    ] as const) {
      installSampleHomeSource({ scenario });
      await mount();
      await flush();
      expect(latest.result.kind).toBe(kind);
      await ReactTestRenderer.act(() => {
        renders.pop()!.unmount();
      });
    }
  });

  test('the hook and port hold no cache, storage, connectivity, sync or network code', () => {
    for (const file of ['useHomeSummary.ts', 'homeSource.ts', 'types.ts']) {
      expect(read(file)).not.toMatch(
        /fetch\(|axios|AsyncStorage|SecureStore|Keychain|sqlite|useQuery|queryClient|NetInfo|useConnectivity|setTimeout|setInterval|persist/,
      );
    }
    expect(read('useHomeSummary.ts')).not.toMatch(/features\/tasks|services\/|navigation|authStore|from '\.\.\/\.\.\/store/);
  });
});

// ---------------------------------------------------------------------------
// Scope of D2
// ---------------------------------------------------------------------------

describe('Home data layer boundaries', () => {
  test('only HomeScreen uses the hook; the navigators and the D1 components know nothing about the data layer', () => {
    const wiring = [
      ['components', 'HomeAppBar.tsx'],
      ['components', 'ScopeSummary.tsx'],
      ['components', 'StatTile.tsx'],
      ['components', 'ListRow.tsx'],
      ['components', 'SkeletonCard.tsx'],
    ];
    for (const parts of wiring) {
      expect(read(...parts)).not.toMatch(/useHomeSummary|homeSource|sampleHome|features\/home\/types|from '\.\.\/types'/);
    }
    for (const file of ['navigation/RootNavigator.tsx', 'navigation/MainTabNavigator.tsx']) {
      expect(nodeFs.readFileSync(nodePath.join(SRC, file), 'utf8')).not.toMatch(/useHomeSummary|homeSource|sampleHome/);
    }
  });
});
