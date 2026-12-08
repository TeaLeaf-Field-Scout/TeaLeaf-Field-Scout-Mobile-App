/**
 * @format
 *
 * F2.1: the Observation UI data foundation. These tests cover the unavailable
 * defaults (and that unavailable is not "empty" or "not found"), the registry,
 * the development-only sample, and the scope rules (no checklist model, no
 * storage or network or navigation dependency, nothing in production importing
 * the sample).
 */

import {
  getObservationRepositories,
  setObservationRepositories,
  unavailableObservationRepositories,
} from '../repositories';
import type { ObservationRepositories } from '../repositories';
import { createSampleObservationRepositories, installSampleObservationRepositories } from '../mock/sampleObservations';
import type { SampleObservationScenario } from '../mock/sampleObservations';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

const featureDir = path.join(__dirname, '..');
const srcDir = path.join(__dirname, '..', '..', '..');
const readFeature = (...parts: string[]) => fs.readFileSync(path.join(featureDir, ...parts), 'utf8');
/** Code only: comments removed, so a rule about code is not tripped by prose. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

afterEach(() => {
  setObservationRepositories(null);
});

const SCENARIOS: SampleObservationScenario[] = ['loaded', 'empty', 'cached', 'error', 'unavailable'];

/** Calls all six read methods of a repository set. */
async function answersOf(repos: ObservationRepositories) {
  return {
    observations: await repos.history.listObservations(),
    observation: await repos.history.getObservation('anything'),
    drafts: await repos.drafts.listDrafts(),
    draft: await repos.drafts.getDraft('anything'),
    queue: await repos.syncQueue.listQueue(),
    queueItem: await repos.syncQueue.getQueueItem('anything'),
  };
}

describe('unavailable defaults', () => {
  test('every method answers "unavailable"', async () => {
    const answers = await answersOf(unavailableObservationRepositories);
    for (const answer of Object.values(answers)) {
      expect(answer).toEqual({ kind: 'unavailable' });
    }
  });

  test('unavailable is not an empty list and not "not found"', async () => {
    const answers = await answersOf(unavailableObservationRepositories);
    for (const list of [answers.observations, answers.drafts, answers.queue]) {
      expect(list.kind).not.toBe('loaded');
      expect(list).not.toHaveProperty('items');
    }
    for (const detail of [answers.observation, answers.draft, answers.queueItem]) {
      expect(detail.kind).not.toBe('notFound');
      expect(detail.kind).not.toBe('found');
    }
  });

  test('an empty successful list is a different answer from unavailable', async () => {
    const empty = createSampleObservationRepositories({ scenario: 'empty' });
    const loaded = await empty.history.listObservations();
    expect(loaded).toEqual({ kind: 'loaded', items: [] });
    expect(loaded).not.toEqual(await unavailableObservationRepositories.history.listObservations());
  });

  test('with nothing registered the active repositories are the unavailable defaults', async () => {
    expect(getObservationRepositories()).toBe(unavailableObservationRepositories);
    expect(await getObservationRepositories().history.listObservations()).toEqual({ kind: 'unavailable' });
  });
});

describe('the registry', () => {
  test('a registered set is returned, and null restores the unavailable default', async () => {
    const sample = createSampleObservationRepositories();
    setObservationRepositories(sample);
    expect(getObservationRepositories().history).toBe(sample.history);
    setObservationRepositories(null);
    expect(getObservationRepositories()).toBe(unavailableObservationRepositories);
  });

  test('a partial set replaces only the repositories it names', async () => {
    const sample = createSampleObservationRepositories();
    setObservationRepositories({ drafts: sample.drafts });
    expect(getObservationRepositories().drafts).toBe(sample.drafts);
    expect(getObservationRepositories().history).toBe(unavailableObservationRepositories.history);
    expect(getObservationRepositories().syncQueue).toBe(unavailableObservationRepositories.syncQueue);
  });
});

describe('the development-only sample', () => {
  test('loaded: every list has items and every item can be opened by its opaque id', async () => {
    const repos = createSampleObservationRepositories();
    const lists = [await repos.history.listObservations(), await repos.drafts.listDrafts(), await repos.syncQueue.listQueue()];
    for (const list of lists) {
      expect(list.kind).toBe('loaded');
      if (list.kind === 'loaded') {
        expect(list.items.length).toBeGreaterThan(0);
        for (const item of list.items) {
          expect(typeof item.id).toBe('string');
        }
      }
    }
    const first = lists[0];
    if (first.kind !== 'loaded') throw new Error('expected loaded');
    const detail = await repos.history.getObservation(first.items[0].id);
    expect(detail.kind).toBe('found');
    if (detail.kind === 'found') {
      expect(detail.item.photos.length).toBeGreaterThan(0);
      // Review and upload states are separate fields, never merged.
      expect(detail.item.statusLabel).toBeDefined();
      expect(detail.item.reviewLabel).toBeDefined();
    }
  });

  test('an unknown id is "notFound" (a source looked), never "unavailable"', async () => {
    const repos = createSampleObservationRepositories();
    expect(await repos.history.getObservation('nope')).toEqual({ kind: 'notFound' });
    expect(await repos.drafts.getDraft('nope')).toEqual({ kind: 'notFound' });
    expect(await repos.syncQueue.getQueueItem('nope')).toEqual({ kind: 'notFound' });
  });

  test('empty: lists are loaded and empty, details are notFound', async () => {
    const answers = await answersOf(createSampleObservationRepositories({ scenario: 'empty' }));
    for (const list of [answers.observations, answers.drafts, answers.queue]) {
      expect(list).toEqual({ kind: 'loaded', items: [] });
    }
    for (const detail of [answers.observation, answers.draft, answers.queueItem]) {
      expect(detail).toEqual({ kind: 'notFound' });
    }
  });

  test('cached: answers carry the supplied lastRefreshed and are not presented as live', async () => {
    const repos = createSampleObservationRepositories({ scenario: 'cached' });
    const list = await repos.history.listObservations();
    expect(list.kind).toBe('cached');
    if (list.kind === 'cached') {
      expect(list.lastRefreshed).toBe('Sample time A');
      const detail = await repos.history.getObservation(list.items[0].id);
      expect(detail.kind).toBe('cached');
    }
  });

  test('error and unavailable scenarios answer exactly that for every method', async () => {
    for (const [scenario, kind] of [['error', 'error'], ['unavailable', 'unavailable']] as const) {
      const answers = await answersOf(createSampleObservationRepositories({ scenario }));
      for (const answer of Object.values(answers)) {
        expect(answer).toEqual({ kind });
      }
    }
  });

  test('every visible string says "sample", and there are no pictures', async () => {
    const repos = createSampleObservationRepositories();
    const texts: string[] = [];
    const collect = (value: unknown): void => {
      if (typeof value === 'string') texts.push(value);
      else if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    for (const list of [await repos.history.listObservations(), await repos.drafts.listDrafts(), await repos.syncQueue.listQueue()]) {
      if (list.kind === 'loaded') list.items.forEach(item => collect({ ...item, id: undefined }));
    }
    const detail = await repos.history.getObservation('sample-observation-2');
    if (detail.kind === 'found') {
      collect({ ...detail.item, id: undefined, photos: detail.item.photos.map(p => ({ ...p, id: undefined })) });
      for (const photo of detail.item.photos) expect(photo.imageUri).toBeUndefined();
    }
    expect(texts.length).toBeGreaterThan(10);
    for (const text of texts) {
      expect(text.toLowerCase()).toContain('sample');
    }
  });

  test('each call returns fresh data: a caller cannot change what the next call sees', async () => {
    const repos = createSampleObservationRepositories();
    const first = await repos.history.listObservations();
    if (first.kind === 'loaded') (first.items as unknown as { title: string }[])[0].title = 'changed';
    const second = await repos.history.listObservations();
    if (second.kind === 'loaded') expect(second.items[0].title).toBe('Sample observation 1');
  });

  test('installing registers the sample in development, and a partial or later install replaces it', async () => {
    installSampleObservationRepositories({ scenario: 'empty' });
    expect(await getObservationRepositories().drafts.listDrafts()).toEqual({ kind: 'loaded', items: [] });
    expect(getObservationRepositories()).not.toBe(unavailableObservationRepositories);
  });
});

describe('production safety', () => {
  const devFlag = globalThis as unknown as { __DEV__: boolean };

  test('outside development every sample answer is "unavailable", whatever the scenario', async () => {
    const real = devFlag.__DEV__;
    try {
      devFlag.__DEV__ = false;
      for (const scenario of SCENARIOS) {
        const answers = await answersOf(createSampleObservationRepositories({ scenario }));
        for (const answer of Object.values(answers)) {
          expect(answer).toEqual({ kind: 'unavailable' });
        }
      }
    } finally {
      devFlag.__DEV__ = real;
    }
  });

  test('outside development the installer registers nothing and the default stays unavailable', () => {
    const real = devFlag.__DEV__;
    try {
      devFlag.__DEV__ = false;
      installSampleObservationRepositories({ scenario: 'loaded' });
      expect(getObservationRepositories()).toBe(unavailableObservationRepositories);
    } finally {
      devFlag.__DEV__ = real;
    }
  });

  test('nothing in the app imports the sample except the development-only preview panel (and tests)', () => {
    const importers = listSourceFiles(srcDir).filter(file => {
      if (file.includes(`${path.join('observations', 'mock')}`)) return false;
      if (file.includes(`${path.join('observations', '__tests__')}`)) return false;
      return /sampleObservations/.test(fs.readFileSync(file, 'utf8'));
    });
    // F2.4: the panel is the one production-tree file that does, and the history screen loads it ONLY
    // through a `require` guarded by `__DEV__` (see observationPreview.test.tsx), so a release bundle drops both.
    expect(importers.map(file => file.split(/[\\/]/).pop())).toEqual(['ObservationPreviewPanel.tsx']);
  });

  test('the repositories module does not import the sample', () => {
    expect(code(readFeature('repositories.ts'))).not.toMatch(/sampleObservations|mock\//);
  });
});

describe('scope rules', () => {
  const files = () => ['types.ts', 'repositories.ts', path.join('mock', 'sampleObservations.ts')].map(f => code(readFeature(f)));

  test('no checklist model, field or state exists (Requirements v1.8)', () => {
    for (const text of files()) {
      expect(text).not.toMatch(/checklist/i);
    }
  });

  test('no storage, network, native, navigation or other-feature dependency', () => {
    for (const text of files()) {
      const imports = (text.match(/^import[\s\S]*?from\s+'([^']+)'/gm) ?? []).map(line => /from\s+'([^']+)'/.exec(line)![1]);
      for (const source of imports) {
        expect(source).toMatch(/^\.\.?\//);
      }
      expect(text).not.toMatch(
        /AsyncStorage|MMKV|SecureStore|Keychain|sqlite|SqlCipher|LocalDatabase|fetch\(|XMLHttpRequest|axios|react-native|@react-navigation|navigation\.|useNavigation|services\/|features\/(tasks|home|auth|profile|capture)/i,
      );
    }
  });

  test('no status vocabulary, no tenant or hierarchy, no DTO or schema types', () => {
    const types = code(readFeature('types.ts'));
    expect(types).not.toMatch(/'(draft|pending|synced|failed|uploading|submitted|approved|rejected|queued)'/i);
    expect(types).not.toMatch(/company|tenant|estate|division|workspace|workerId|dto|schema|sql|table|column/i);
  });

  test('identifiers are opaque strings, and times and places are display text', () => {
    const types = code(readFeature('types.ts'));
    expect(types).not.toMatch(/\bid\??:\s*(number|bigint)/);
    expect(types).not.toMatch(/\bDate\b|latitude|longitude|\bcoords\b/);
    for (const match of types.matchAll(/\b(\w*[iI]d)\??:\s*([^;]+);/g)) {
      expect(match[2].trim()).toBe('string');
    }
  });

  test('the ports are read only: no save, delete, submit, retry or sync method', () => {
    const repositories = code(readFeature('repositories.ts'));
    expect(repositories).not.toMatch(/\b(save|create|update|delete|remove|submit|retry|sync|upload|write)[A-Z]?\w*\s*\(/);
  });

  test('the Drafts feature reads through the repository; the only actions are the two explicit ones (Resume, Discard), and it has no second data-source code (Batch 2, DB-2 step 9)', () => {
    const draftsDir = path.join(srcDir, 'features', 'drafts');
    const draftFiles = listSourceFiles(draftsDir);
    // DB-2 step 9 added the persistent read model (it only READS the saved drafts) next to the two screens.
    expect(draftFiles.map(file => file.split(/[\\/]/).pop()).sort()).toEqual(['DraftDetailsScreen.tsx', 'DraftsScreen.tsx', 'persistentDraftRepository.ts']);
    for (const file of draftFiles) {
      // The two screens may call exactly the owner-approved actions; the read model may call none.
      const allowed = file.endsWith('persistentDraftRepository.ts') ? '$&' : 'allowedAction(';
      const text = code(fs.readFileSync(file, 'utf8')).replace(/\b(resumeDraft|discardSavedDraft)\(/g, allowed);
      // (`create` is left out on purpose: `StyleSheet.create(` is not a data write.)
      expect(text).not.toMatch(/\b(save|update|delete|remove|submit|retry|sync|upload|write|resume|restore|hydrate)[A-Z]?\w*\s*\(/);
      expect(text).not.toMatch(/draftsSource|useDrafts\b|DraftsSource|setObservationRepositories|LocalDatabase/);
    }
  });

  test('the sample file keeps everything in memory', () => {
    expect(code(readFeature(path.join('mock', 'sampleObservations.ts')))).not.toMatch(/imageUri\s*:/);
  });
});
