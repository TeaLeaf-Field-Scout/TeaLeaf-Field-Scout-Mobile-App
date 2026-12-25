import { getCorrectionsPort, isCorrectionsSampleActive, setCorrectionsPort, unavailableCorrectionsPort } from '../correctionsPort';
import { createFakeCorrections, SEED_CORRECTIONS } from '../mock/fakeCorrections';

const setDev = (value: boolean) => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = value;
};

afterEach(() => {
  setDev(true);
  setCorrectionsPort(null);
});

describe('the port defaults', () => {
  test('a release build gets the unavailable port: not an empty list, never sample data', async () => {
    setDev(false);
    setCorrectionsPort(null);
    expect(getCorrectionsPort()).toBe(unavailableCorrectionsPort);
    expect(isCorrectionsSampleActive()).toBe(false);
    expect(await getCorrectionsPort().list()).toEqual({ kind: 'unavailable' });
    expect(await getCorrectionsPort().get('COR-SYN-1')).toEqual({ kind: 'unavailable' });
  });

  test('a debug build gets the labelled fake', async () => {
    setCorrectionsPort(null);
    expect(isCorrectionsSampleActive()).toBe(true);
    const result = await getCorrectionsPort().list();
    expect(result.kind).toBe('loaded');
  });

  test('a port set by a test is not reported as the sample', () => {
    setCorrectionsPort(createFakeCorrections([]).port);
    expect(isCorrectionsSampleActive()).toBe(false);
  });
});

describe('the fake', () => {
  test('it lists synthetic corrections and gets one by id, copies only', async () => {
    const fake = createFakeCorrections();
    const list = await fake.port.list();
    expect(list.kind === 'loaded' && list.items.map(item => item.id)).toEqual(SEED_CORRECTIONS.map(item => item.id));
    const found = await fake.port.get('COR-SYN-1');
    expect(found.kind).toBe('found');
    if (found.kind === 'found') found.correction.message = 'changed by the caller';
    const again = await fake.port.get('COR-SYN-1');
    expect(again.kind === 'found' && again.correction.message).toBe(SEED_CORRECTIONS[0].message);
    expect(await fake.port.get('COR-NOPE')).toEqual({ kind: 'notFound' });
  });

  test('an empty fake says empty', async () => {
    expect(await createFakeCorrections([]).port.list()).toEqual({ kind: 'empty' });
  });

  test('withdraw, supersede and applyRevision change the request and tell the listeners', async () => {
    const fake = createFakeCorrections();
    const seen = jest.fn();
    const stop = fake.port.subscribe(seen);
    fake.withdraw('COR-SYN-1');
    expect((await fake.port.get('COR-SYN-1') as { correction: { status: string } }).correction.status).toBe('Withdrawn');
    fake.supersede('COR-SYN-2', 'New instruction.');
    const second = (await fake.port.get('COR-SYN-2')) as { correction: { correctionVersion: number; message: string } };
    expect(second.correction.correctionVersion).toBe(2);
    expect(second.correction.message).toBe('New instruction.');
    fake.applyRevision('COR-SYN-3');
    expect((await fake.port.get('COR-SYN-3') as { correction: { status: string } }).correction.status).toBe('Applied');
    expect(seen).toHaveBeenCalledTimes(3);
    stop();
    fake.reset();
    expect(seen).toHaveBeenCalledTimes(3);
    expect((await fake.port.get('COR-SYN-1') as { correction: { status: string } }).correction.status).toBe('Requested');
  });

  test('the seed is synthetic: fixed made-up ids, no coordinates', () => {
    for (const item of SEED_CORRECTIONS) {
      expect(item.id).toMatch(/^COR-SYN-\d+$/);
      expect(JSON.stringify(item)).not.toMatch(/\d+\.\d{4,}/);
    }
  });
});

declare const __dirname: string;
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
declare function require(id: 'fs'): { readdirSync(dir: string, options: { withFileTypes: true }): Dirent[]; readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string; relative(from: string, to: string): string };

describe('the fake can never reach a release bundle', () => {
  test('only the port (lazily, under __DEV__) and the debug panel load the fake corrections', () => {
    const nodeFs = require('fs');
    const nodePath = require('path');
    const src = nodePath.join(__dirname, '..', '..', '..');
    const users: string[] = [];
    const walk = (folder: string) => {
      for (const entry of nodeFs.readdirSync(folder, { withFileTypes: true })) {
        const full = nodePath.join(folder, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
        } else if (/\.tsx?$/.test(entry.name) && /mock\/fakeCorrections/.test(nodeFs.readFileSync(full, 'utf8'))) {
          users.push(nodePath.relative(src, full).split('\\').join('/'));
        }
      }
    };
    walk(src);
    expect(users.sort()).toEqual(['dev/corrections/CorrectionsDevEntry.tsx', 'features/corrections/correctionsPort.ts']);
    const port = nodeFs.readFileSync(nodePath.join(src, 'features', 'corrections', 'correctionsPort.ts'), 'utf8');
    expect(port).toMatch(/if \(__DEV__\) \{\s*const \{ getFakeCorrections \} = require\('\.\/mock\/fakeCorrections'\)/);
    const more = nodeFs.readFileSync(nodePath.join(src, 'features', 'more', 'screens', 'MoreScreen.tsx'), 'utf8');
    // U1: More no longer names the review requests check. It loads the ONE Developer tools row behind __DEV__, and that screen
    // (inside src/dev) is the only file that reaches CorrectionsDevEntry.
    expect(more).toMatch(/const DevToolsEntry = __DEV__\s*\?\s*\(require\('\.\.\/\.\.\/\.\.\/dev\/DevToolsEntry'\)/);
    expect(more).not.toMatch(/CorrectionsDevEntry/);
    const tools = nodeFs.readFileSync(nodePath.join(src, 'dev', 'DevToolsScreen.tsx'), 'utf8');
    expect(tools).toMatch(/from '\.\/corrections\/CorrectionsDevEntry'/);
  });
});
