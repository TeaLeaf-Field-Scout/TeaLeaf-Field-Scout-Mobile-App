// Native modules replaced by fakes: the real engine and Keychain are device-only.
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn(), isSQLCipher: () => true }));

import * as actions from '../src/dev/db/dbDevActions';
import { createDebugRuntime, DEBUG_MIGRATION_REFS, DEBUG_REFS, DebugOfflineAccessGate, SYNTHETIC_MIGRATIONS } from '../src/dev/db/debugRuntime';
import { assertMigrationList, PRODUCTION_MIGRATIONS } from '../src/services/storage/migrations';
import type { KeyValueStore } from '../src/services/workspace/PersistentWorkspaceRegistry';
import { getWorkspaceManager, persistenceEnabled } from '../src/services/workspaceRuntime/persistence';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { createKit } from '../test-utils/workspaceTestKit';

// Minimal local typings for Node built-ins (`@types/node` is not a dependency).
declare const __dirname: string;
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string; relative(from: string, to: string): string };
const fs = require('fs');
const path = require('path');

const setDev = (value: boolean) => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = value;
};

beforeEach(() => {
  fakeKeychain.reset();
});
afterEach(() => {
  setDev(true);
  jest.restoreAllMocks();
});

class MemoryStore implements KeyValueStore {
  items = new Map<string, string>();
  async getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

describe('the debug gate and synthetic references', () => {
  const gate = new DebugOfflineAccessGate();
  test('allows only the two synthetic reference pairs', async () => {
    expect(await gate.check({ ...DEBUG_REFS, workspaceId: null, purpose: 'create' })).toEqual({ allowed: true });
    expect(await gate.check({ ...DEBUG_MIGRATION_REFS, workspaceId: null, purpose: 'unlock' })).toEqual({ allowed: true });
    for (const refs of [
      { accountRef: 'debug-account-1', companyRef: 'some-real-looking-company' },
      { accountRef: 'someone', companyRef: 'debug-company-1' },
      { accountRef: '', companyRef: '' },
    ]) {
      expect(await gate.check({ ...refs, workspaceId: null, purpose: 'unlock' })).toEqual({ allowed: false, reason: 'NO_POLICY' });
    }
  });

  test('the references are obviously made up', () => {
    expect(JSON.stringify([DEBUG_REFS, DEBUG_MIGRATION_REFS])).toMatch(/^\[\{"accountRef":"debug-account-1","companyRef":"debug-company-1"\},\{"accountRef":"debug-account-1","companyRef":"debug-company-migration"\}\]$/);
  });
});

describe('release builds contain no fake and persist nothing', () => {
  test('persistence is on in debug and off in release; release gets no manager and never loads the debug module', () => {
    setDev(true);
    expect(persistenceEnabled()).toBe(true);
    setDev(false);
    expect(persistenceEnabled()).toBe(false);
    let loaded = false;
    jest.isolateModules(() => {
      jest.doMock('../src/dev/db/debugRuntime', () => {
        loaded = true;
        return {};
      });
      const release = jest.requireActual('../src/services/workspaceRuntime/persistence') as typeof import('../src/services/workspaceRuntime/persistence');
      expect(release.getWorkspaceManager()).toBeNull();
    });
    jest.dontMock('../src/dev/db/debugRuntime');
    expect(loaded).toBe(false);
    setDev(true);
    expect(getWorkspaceManager()).not.toBeNull();
  });

  test('the debug runtime refuses to be built in release', () => {
    setDev(false);
    const { getDebugRuntime } = jest.requireActual('../src/dev/db/debugRuntime') as typeof import('../src/dev/db/debugRuntime');
    expect(() => getDebugRuntime()).toThrow();
  });

  // Walk src: only guarded `require` calls (inside a file that checks __DEV__), or type-only imports, may reach src/dev/db.
  const reach: { file: string; text: string }[] = [];
  const walk = (folder: string) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') {
          walk(full);
        }
      } else if (/\.tsx?$/.test(entry.name)) {
        reach.push({ file: path.relative(path.join(__dirname, '..'), full).split('\\').join('/'), text: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(path.join(__dirname, '..', 'src'));

  test('nothing outside src/dev imports src/dev/db except through a __DEV__-guarded require or a type import', () => {
    const offenders: string[] = [];
    let guarded = 0;
    for (const { file, text } of reach) {
      if (file.startsWith('src/dev/')) {
        continue;
      }
      for (const line of text.split('\n')) {
        if (!/dev\/db\//.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) {
          continue;
        }
        if (/^\s*import type /.test(line) || /typeof import\(/.test(line) && /require\(/.test(line) && /__DEV__/.test(text)) {
          guarded += /require\(/.test(line) ? 1 : 0;
          continue;
        }
        offenders.push(`${file}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
    // workspaceRuntime/persistence is the one production file that names src/dev/db (the database check itself is reached only
    // through the Developer tools screen, which lives in src/dev): the scan is alive.
    expect(guarded).toBeGreaterThanOrEqual(1);
  });

  test('the guarded requires sit under a __DEV__ condition (the same pattern as the Design Kit)', () => {
    // More no longer names the database check: it loads ONE entry (Developer tools) through the guarded require, and that screen
    // (inside src/dev) is the only file that reaches DbDevEntry.
    const more = reach.find(f => f.file === 'src/features/more/screens/MoreScreen.tsx')?.text ?? '';
    expect(more).toMatch(/const DevToolsEntry = __DEV__\s*\?\s*\(require\('\.\.\/\.\.\/\.\.\/dev\/DevToolsEntry'\)/);
    expect(more).not.toMatch(/DbDevEntry/);
    const tools = reach.find(f => f.file === 'src/dev/DevToolsScreen.tsx')?.text ?? '';
    expect(tools).toMatch(/from '\.\/db\/DbDevEntry'/);
    expect(reach.filter(f => /DbDevEntry/.test(f.text) && !f.file.startsWith('src/dev/')).map(f => f.file)).toEqual([]);
    const runtime = reach.find(f => f.file === 'src/services/workspaceRuntime/persistence.ts')?.text ?? '';
    expect(runtime).toMatch(/const debugRuntime = __DEV__ \? \(require\('\.\.\/\.\.\/dev\/db\/debugRuntime'\)/);
  });

  test('the synthetic migrations cannot ship: they exist only under src/dev/db, and the production list holds none of them', () => {
    const holders = reach.filter(f => /SYNTHETIC_MIGRATIONS|dev_probe/.test(f.text)).map(f => f.file);
    expect(holders.every(file => file.startsWith('src/dev/db/'))).toBe(true);
    expect(holders.length).toBeGreaterThan(0);
    expect(PRODUCTION_MIGRATIONS.map(m => m.version)).toEqual([1, 2]); // only the real DB-2 and outbox migrations
    expect(JSON.stringify(PRODUCTION_MIGRATIONS)).not.toMatch(/dev_probe|synthetic/i);
  });

  test('the synthetic migrations are themselves additive and well formed', () => {
    expect(() => assertMigrationList(SYNTHETIC_MIGRATIONS)).not.toThrow();
  });
});

describe('the dev actions work on the real workspace code (fake engine)', () => {
  async function runtime() {
    const kit = await createKit();
    const rt = createDebugRuntime({ driver: kit.driver, keyStore: kit.keyStore, store: new MemoryStore() });
    return { kit, rt };
  }

  test('open creates the synthetic workspace once, then finds it; lock refuses use and unlock reuses the connection', async () => {
    const { rt } = await runtime();
    const first = await actions.openWorkspace(rt);
    expect(first.join('\n')).toMatch(/created \(resumed=false\)/);
    expect(first.join('\n')).toMatch(/unlocked: id [0-9a-f]{4}\.\.\. generation 1/);
    const second = await actions.openWorkspace(rt);
    expect(second.join('\n')).not.toMatch(/created/);
    const lines = await actions.lockAndReuse(rt);
    expect(lines).toContain('use while locked: refused (LOCKED)');
    expect(lines.join('\n')).toMatch(/after unlock: 1 identity row/);
    expect((await actions.status(rt)).join('\n')).toMatch(/active: id/);
  });

  test('no line ever contains a reference or a key', async () => {
    const { rt } = await runtime();
    const all = [
      ...(await actions.openWorkspace(rt)),
      ...(await actions.status(rt)),
      ...(await actions.lockAndReuse(rt)),
      ...(await actions.wrongKey(rt, 3)),
      ...(await actions.keystoreLevel()),
    ].join('\n');
    expect(all).not.toMatch(/debug-account|debug-company|x'[0-9a-f]{64}'|[0-9a-f]{64}/);
  });

  test('wrong keys fail with code 26 and the right key still works afterwards', async () => {
    const { rt } = await runtime();
    await actions.openWorkspace(rt);
    const lines = await actions.wrongKey(rt, 10);
    expect(lines[0]).toMatch(/\{"fails code 26":10\}/);
    expect((await actions.status(rt)).join('\n')).toMatch(/active: id/);
  });

  test('the Keystore level reports unknown when the library does not expose it', async () => {
    const lines = await actions.keystoreLevel();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Keystore security level: /);
  });

  test('synthetic migrations: v1 then v2 on a second workspace keep earlier rows', async () => {
    const { rt } = await runtime();
    const one = await actions.migrate(rt, 1, true);
    expect(one.join('\n')).toMatch(/user_version: 1 \(target 1\)/);
    expect(one.join('\n')).toMatch(/dev_probe rows: 2/);
    const two = await actions.migrate(rt, 2, true);
    expect(two.join('\n')).toMatch(/user_version: 2 \(target 2\)/);
    expect(two.join('\n')).toMatch(/dev_probe rows: 3/);
  });

  test('a short soak on the workspace database verifies the whole ledger', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const { rt } = await runtime();
    await actions.openWorkspace(rt);
    const [summary] = await actions.soak(0.005, () => undefined);
    expect(summary).toMatch(/^DONE pass=true /);
    expect(summary).toMatch(/partial=0 totalsMatch=true errors=0/);
    const again = (await actions.soak(0.003, () => undefined))[0];
    expect(again).toMatch(/^DONE pass=true /); // resumes from the stored counter
  });

  test('the soak refuses to run before the workspace is open', async () => {
    jest.resetModules();
    const fresh = jest.requireActual('../src/dev/db/dbDevActions') as typeof import('../src/dev/db/dbDevActions');
    expect(await fresh.soak(0.001, () => undefined)).toEqual(['open the workspace first']);
  });
});
