/**
 * @format
 *
 * F2.2: the Observation data-access hooks. Each hook is mounted through a small
 * probe component (the project's existing pattern, see `homeData.test.tsx`) with
 * repositories the test controls, so nothing touches a network, storage, a device
 * or the sample data.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {
  useObservationDetails,
  useObservationDraftDetails,
  useObservationDrafts,
  useObservationHistory,
  useObservationSyncQueue,
  useObservationSyncQueueItem,
} from '../hooks';
import type { ObservationQuery } from '../hooks';
import { setObservationRepositories, unavailableObservationRepositories } from '../repositories';
import type { ObservationRepositories } from '../repositories';
import type {
  DraftDisplay,
  ObservationDetailResult,
  ObservationDetails,
  ObservationListResult,
  ObservationSummary,
  SyncQueueDisplay,
} from '../types';
import { createTestRenderer } from '../../../../test-utils/render';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createTestRenderer();

afterEach(async () => {
  await t.unmountAll();
  setObservationRepositories(null);
});

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};

const SUMMARY: ObservationSummary = { id: 'o-1', title: 'Obs 1', statusLabel: 'S', reviewLabel: 'R' };
const DETAILS: ObservationDetails = { id: 'o-1', title: 'Obs 1', statusLabel: 'S', reviewLabel: 'R', photos: [] };
const DRAFT: DraftDisplay = { id: 'd-1', title: 'Draft 1' };
const QUEUED: SyncQueueDisplay = { id: 'q-1', title: 'Queued 1', stateLabel: 'L' };

/** Mounts a hook and exposes its latest return value. */
async function mount<S>(useIt: () => ObservationQuery<S>) {
  const box: { current: ObservationQuery<S> | undefined } = { current: undefined };
  function Probe() {
    box.current = useIt();
    return null;
  }
  await t.render(<Probe />);
  await flush();
  return box as { current: ObservationQuery<S> };
}

/** A promise the test settles by hand, so a request can be left pending. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const reposWith = (parts: Partial<ObservationRepositories>) => setObservationRepositories(parts);

describe('lists: every repository answer is passed through unchanged', () => {
  type ListCase = {
    name: string;
    use: () => ObservationQuery<{ kind: string }>;
    install: (answer: ObservationListResult<never> | ObservationListResult<unknown>) => void;
    item: unknown;
  };
  const cases: ListCase[] = [
    {
      name: 'useObservationHistory',
      use: useObservationHistory,
      install: answer => reposWith({ history: { listObservations: async () => answer as ObservationListResult<ObservationSummary>, getObservation: async () => ({ kind: 'unavailable' }) } }),
      item: SUMMARY,
    },
    {
      name: 'useObservationDrafts',
      use: useObservationDrafts,
      install: answer => reposWith({ drafts: { listDrafts: async () => answer as ObservationListResult<DraftDisplay>, getDraft: async () => ({ kind: 'unavailable' }) } }),
      item: DRAFT,
    },
    {
      name: 'useObservationSyncQueue',
      use: useObservationSyncQueue,
      install: answer => reposWith({ syncQueue: { listQueue: async () => answer as ObservationListResult<SyncQueueDisplay>, getQueueItem: async () => ({ kind: 'unavailable' }) } }),
      item: QUEUED,
    },
  ];

  describe.each(cases)('$name', ({ use, install, item }) => {
    test('starts as loading, before the repository has answered', async () => {
      const pending = deferred<ObservationListResult<unknown>>();
      // Install repositories whose answer the test controls.
      const call = jest.fn(() => pending.promise);
      reposWith({
        history: { listObservations: call as never, getObservation: async () => ({ kind: 'unavailable' }) },
        drafts: { listDrafts: call as never, getDraft: async () => ({ kind: 'unavailable' }) },
        syncQueue: { listQueue: call as never, getQueueItem: async () => ({ kind: 'unavailable' }) },
      });
      const q = await mount(use);
      expect(q.current.result).toEqual({ kind: 'loading' });
      expect(call).toHaveBeenCalledTimes(1);
    });

    test('loaded with items', async () => {
      install({ kind: 'loaded', items: [item] });
      const q = await mount(use);
      expect(q.current.result).toEqual({ kind: 'loaded', items: [item] });
    });

    test('loaded with no items stays an empty loaded list (not unavailable)', async () => {
      install({ kind: 'loaded', items: [] });
      const q = await mount(use);
      expect(q.current.result).toEqual({ kind: 'loaded', items: [] });
    });

    test('cached keeps its lastRefreshed and is not reported as loaded', async () => {
      install({ kind: 'cached', items: [item], lastRefreshed: 'R-1' });
      const q = await mount(use);
      expect(q.current.result).toEqual({ kind: 'cached', items: [item], lastRefreshed: 'R-1' });
    });

    test('unavailable is not turned into an empty list', async () => {
      install({ kind: 'unavailable' });
      const q = await mount(use);
      expect(q.current.result).toEqual({ kind: 'unavailable' });
      expect(q.current.result).not.toHaveProperty('items');
    });

    test('error is passed through', async () => {
      install({ kind: 'error' });
      const q = await mount(use);
      expect(q.current.result).toEqual({ kind: 'error' });
    });
  });

  test('with nothing registered every list hook reports unavailable (the production default)', async () => {
    for (const use of [useObservationHistory, useObservationDrafts, useObservationSyncQueue]) {
      const q = await mount(use);
      expect(q.current.result).toEqual({ kind: 'unavailable' });
    }
    await t.unmountAll();
  });
});

describe('details: every repository answer is passed through unchanged', () => {
  type DetailCase = {
    name: string;
    use: (id: string) => ObservationQuery<{ kind: string }>;
    install: (answer: (id: string) => Promise<ObservationDetailResult<unknown>>) => void;
    item: unknown;
  };
  const cases: DetailCase[] = [
    {
      name: 'useObservationDetails',
      use: useObservationDetails,
      install: answer => reposWith({ history: { listObservations: async () => ({ kind: 'unavailable' }), getObservation: answer as never } }),
      item: DETAILS,
    },
    {
      name: 'useObservationDraftDetails',
      use: useObservationDraftDetails,
      install: answer => reposWith({ drafts: { listDrafts: async () => ({ kind: 'unavailable' }), getDraft: answer as never } }),
      item: DRAFT,
    },
    {
      name: 'useObservationSyncQueueItem',
      use: useObservationSyncQueueItem,
      install: answer => reposWith({ syncQueue: { listQueue: async () => ({ kind: 'unavailable' }), getQueueItem: answer as never } }),
      item: QUEUED,
    },
  ];

  describe.each(cases)('$name', ({ use, install, item }) => {
    test('starts as loading, and the repository receives the opaque id', async () => {
      const pending = deferred<ObservationDetailResult<unknown>>();
      const ask = jest.fn((_id: string) => pending.promise);
      install(ask);
      const q = await mount(() => use('the-id'));
      expect(q.current.result).toEqual({ kind: 'loading' });
      expect(ask).toHaveBeenCalledWith('the-id');
    });

    test.each([
      ['found', { kind: 'found' as const }],
      ['cached', { kind: 'cached' as const, lastRefreshed: 'R-1' }],
    ])('%s keeps the item', async (_name, shape) => {
      install(async () => ({ ...shape, item }) as ObservationDetailResult<unknown>);
      const q = await mount(() => use('x'));
      expect(q.current.result).toEqual({ ...shape, item });
    });

    test.each([['notFound'], ['unavailable'], ['error']] as const)('%s is passed through and never converted', async kind => {
      install(async () => ({ kind }));
      const q = await mount(() => use('x'));
      expect(q.current.result).toEqual({ kind });
    });
  });

  test('with nothing registered every detail hook reports unavailable, NOT notFound', async () => {
    const uses: ((id: string) => ObservationQuery<{ kind: string }>)[] = [useObservationDetails, useObservationDraftDetails, useObservationSyncQueueItem];
    for (const use of uses) {
      const q = await mount(() => use('anything'));
      expect(q.current.result).toEqual({ kind: 'unavailable' });
    }
  });
});

describe('failures', () => {
  test('a repository that rejects becomes error', async () => {
    reposWith({ history: { listObservations: () => Promise.reject(new Error('boom')), getObservation: async () => ({ kind: 'unavailable' }) } });
    const q = await mount(useObservationHistory);
    expect(q.current.result).toEqual({ kind: 'error' });
  });

  test('a repository that throws synchronously becomes error', async () => {
    reposWith({
      drafts: {
        listDrafts: () => {
          throw new Error('boom');
        },
        getDraft: async () => ({ kind: 'unavailable' }),
      },
    });
    const q = await mount(useObservationDrafts);
    expect(q.current.result).toEqual({ kind: 'error' });
  });

  test('an error does not retry by itself, and reload asks again exactly once per call', async () => {
    jest.useFakeTimers();
    try {
      const list = jest.fn<Promise<ObservationListResult<ObservationSummary>>, []>().mockResolvedValueOnce({ kind: 'error' }).mockResolvedValue({ kind: 'loaded', items: [SUMMARY] });
      reposWith({ history: { listObservations: list, getObservation: async () => ({ kind: 'unavailable' }) } });
      const q = await mount(useObservationHistory);
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(120000);
      });
      expect(list).toHaveBeenCalledTimes(1);
      expect(q.current.result).toEqual({ kind: 'error' });
      await ReactTestRenderer.act(async () => {
        q.current.reload();
      });
      await flush();
      expect(list).toHaveBeenCalledTimes(2);
      expect(q.current.result).toEqual({ kind: 'loaded', items: [SUMMARY] });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('stale results and unmounting', () => {
  test('a superseded request cannot overwrite a newer one (reload while the first is pending)', async () => {
    const first = deferred<ObservationListResult<ObservationSummary>>();
    const second = deferred<ObservationListResult<ObservationSummary>>();
    const list = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    reposWith({ history: { listObservations: list, getObservation: async () => ({ kind: 'unavailable' }) } });
    const q = await mount(useObservationHistory);
    await ReactTestRenderer.act(async () => {
      q.current.reload();
    });
    expect(list).toHaveBeenCalledTimes(2);
    // The NEWER request answers first, then the older one answers late.
    await ReactTestRenderer.act(async () => {
      second.resolve({ kind: 'loaded', items: [SUMMARY] });
    });
    await flush();
    await ReactTestRenderer.act(async () => {
      first.resolve({ kind: 'cached', items: [], lastRefreshed: 'OLD' });
    });
    await flush();
    expect(q.current.result).toEqual({ kind: 'loaded', items: [SUMMARY] });
  });

  test('changing the id shows loading again and ignores the old id\'s late answer', async () => {
    const pendingA = deferred<ObservationDetailResult<ObservationDetails>>();
    const pendingB = deferred<ObservationDetailResult<ObservationDetails>>();
    const get = jest.fn((id: string) => (id === 'a' ? pendingA.promise : pendingB.promise));
    reposWith({ history: { listObservations: async () => ({ kind: 'unavailable' }), getObservation: get } });

    let setId!: (id: string) => void;
    const box: { current: ObservationQuery<unknown> | undefined } = { current: undefined };
    function Probe() {
      const [id, set] = React.useState('a');
      setId = set;
      box.current = useObservationDetails(id);
      return null;
    }
    await t.render(<Probe />);
    await flush();
    await ReactTestRenderer.act(async () => {
      pendingA.resolve({ kind: 'found', item: { ...DETAILS, id: 'a', title: 'A' } });
    });
    await flush();
    expect(box.current!.result).toEqual({ kind: 'found', item: { ...DETAILS, id: 'a', title: 'A' } });

    await ReactTestRenderer.act(async () => {
      setId('b');
    });
    // The old record is not shown for the new id while it loads.
    expect(box.current!.result).toEqual({ kind: 'loading' });
    expect(get).toHaveBeenLastCalledWith('b');

    await ReactTestRenderer.act(async () => {
      pendingB.resolve({ kind: 'notFound' });
    });
    await flush();
    expect(box.current!.result).toEqual({ kind: 'notFound' });
  });

  test('a late answer for an id that was already replaced is ignored', async () => {
    const pendingA = deferred<ObservationDetailResult<DraftDisplay>>();
    const pendingB = deferred<ObservationDetailResult<DraftDisplay>>();
    const get = jest.fn((id: string) => (id === 'a' ? pendingA.promise : pendingB.promise));
    reposWith({ drafts: { listDrafts: async () => ({ kind: 'unavailable' }), getDraft: get } });
    let setId!: (id: string) => void;
    const box: { current: ObservationQuery<unknown> | undefined } = { current: undefined };
    function Probe() {
      const [id, set] = React.useState('a');
      setId = set;
      box.current = useObservationDraftDetails(id);
      return null;
    }
    await t.render(<Probe />);
    await flush();
    await ReactTestRenderer.act(async () => {
      setId('b');
    });
    await ReactTestRenderer.act(async () => {
      pendingB.resolve({ kind: 'found', item: { id: 'b', title: 'B' } });
    });
    await flush();
    await ReactTestRenderer.act(async () => {
      pendingA.resolve({ kind: 'found', item: { id: 'a', title: 'A' } });
    });
    await flush();
    expect(box.current!.result).toEqual({ kind: 'found', item: { id: 'b', title: 'B' } });
  });

  test('unmounting during a request: the late answer updates nothing and raises no warning', async () => {
    const errors: unknown[][] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
    try {
      const pending = deferred<ObservationListResult<DraftDisplay>>();
      reposWith({ drafts: { listDrafts: () => pending.promise, getDraft: async () => ({ kind: 'unavailable' }) } });
      const q = await mount(useObservationDrafts);
      expect(q.current.result).toEqual({ kind: 'loading' });
      await t.unmountAll();
      await ReactTestRenderer.act(async () => {
        pending.resolve({ kind: 'loaded', items: [DRAFT] });
      });
      await flush();
      expect(q.current.result).toEqual({ kind: 'loading' });
      expect(errors.map(args => String(args[0]))).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('request stability and repository replacement', () => {
  test('re-rendering does not refetch: one request per mount for a stable id', async () => {
    const list = jest.fn(async (): Promise<ObservationListResult<SyncQueueDisplay>> => ({ kind: 'loaded', items: [QUEUED] }));
    reposWith({ syncQueue: { listQueue: list, getQueueItem: async () => ({ kind: 'unavailable' }) } });
    let rerender!: () => void;
    function Probe() {
      const [, force] = React.useState(0);
      rerender = () => force(n => n + 1);
      useObservationSyncQueue();
      return null;
    }
    await t.render(<Probe />);
    await flush();
    for (let i = 0; i < 3; i += 1) {
      await ReactTestRenderer.act(async () => {
        rerender();
      });
    }
    await flush();
    expect(list).toHaveBeenCalledTimes(1);
  });

  test('an unchanged id does not refetch either', async () => {
    const get = jest.fn(async (): Promise<ObservationDetailResult<ObservationDetails>> => ({ kind: 'found', item: DETAILS }));
    reposWith({ history: { listObservations: async () => ({ kind: 'unavailable' }), getObservation: get } });
    let rerender!: () => void;
    function Probe() {
      const [, force] = React.useState(0);
      rerender = () => force(n => n + 1);
      useObservationDetails('same');
      return null;
    }
    await t.render(<Probe />);
    await flush();
    await ReactTestRenderer.act(async () => {
      rerender();
    });
    await flush();
    expect(get).toHaveBeenCalledTimes(1);
  });

  test('a repository registered later is used by the next request (reload), not by one already answered', async () => {
    const q = await mount(useObservationHistory);
    expect(q.current.result).toEqual({ kind: 'unavailable' });
    reposWith({
      history: {
        listObservations: async () => ({ kind: 'loaded', items: [SUMMARY] }),
        getObservation: async () => ({ kind: 'unavailable' }),
      },
    });
    // Nothing changes until a new request is made.
    expect(q.current.result).toEqual({ kind: 'unavailable' });
    await ReactTestRenderer.act(async () => {
      q.current.reload();
    });
    await flush();
    expect(q.current.result).toEqual({ kind: 'loaded', items: [SUMMARY] });
  });

  test('restoring the default makes the next request unavailable again', async () => {
    reposWith({ drafts: { listDrafts: async () => ({ kind: 'loaded', items: [DRAFT] }), getDraft: async () => ({ kind: 'unavailable' }) } });
    const q = await mount(useObservationDrafts);
    expect(q.current.result).toEqual({ kind: 'loaded', items: [DRAFT] });
    setObservationRepositories(null);
    await ReactTestRenderer.act(async () => {
      q.current.reload();
    });
    await flush();
    expect(q.current.result).toEqual({ kind: 'unavailable' });
    expect(unavailableObservationRepositories.drafts).toBeDefined();
  });

  test('a request already running keeps the repository it started with', async () => {
    const pending = deferred<ObservationListResult<ObservationSummary>>();
    reposWith({ history: { listObservations: () => pending.promise, getObservation: async () => ({ kind: 'unavailable' }) } });
    const q = await mount(useObservationHistory);
    setObservationRepositories(null);
    await ReactTestRenderer.act(async () => {
      pending.resolve({ kind: 'loaded', items: [SUMMARY] });
    });
    await flush();
    expect(q.current.result).toEqual({ kind: 'loaded', items: [SUMMARY] });
  });
});

describe('scope rules', () => {
  const hooksCode = () => code(fs.readFileSync(path.join(__dirname, '..', 'hooks.ts'), 'utf8'));

  test('hooks read only the registry: no sample import, no installer call, no source module', () => {
    const text = hooksCode();
    expect(text).toMatch(/getObservationRepositories/);
    expect(text).not.toMatch(/sampleObservations|installSample|createSample|mock\//);
    const imports = (text.match(/^import[\s\S]*?from\s+'([^']+)'/gm) ?? []).map(line => /from\s+'([^']+)'/.exec(line)![1]);
    expect(imports.sort()).toEqual(['./repositories', './types', 'react']);
  });

  test('no storage, network, navigation, store or other-feature code', () => {
    expect(hooksCode()).not.toMatch(
      /AsyncStorage|MMKV|SecureStore|Keychain|sqlite|SqlCipher|fetch\(|XMLHttpRequest|axios|react-native|@react-navigation|useNavigation|services\/|\.\.\/\.\.\/store|zustand|features\/(tasks|home|auth|profile|capture)/i,
    );
  });

  test('no checklist, no write operation, no status vocabulary', () => {
    const text = hooksCode();
    expect(text).not.toMatch(/checklist/i);
    expect(text).not.toMatch(/\b(save|create|update|delete|remove|submit|retry|upload|write)[A-Z]?\w*\s*\(/);
    expect(text).not.toMatch(/'(draft|pending|synced|failed|uploading|submitted|approved|rejected|queued)'/i);
  });

  test('no worker, company or scope argument on any hook', () => {
    expect(hooksCode()).not.toMatch(/\b(workerId|companyId|tenant|scope|estate|division)\b/i);
  });

  test('hooks never install sample repositories on their own', async () => {
    const q = await mount(useObservationHistory);
    expect(q.current.result).toEqual({ kind: 'unavailable' });
  });
});
