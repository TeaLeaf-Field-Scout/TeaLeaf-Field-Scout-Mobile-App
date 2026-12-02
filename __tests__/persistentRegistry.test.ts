// Native Keychain replaced by a recording fake (same as workspace.test.ts).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { PersistentWorkspaceRegistry, REGISTRY_STORAGE_KEY } from '../src/services/workspace/PersistentWorkspaceRegistry';
import type { KeyValueStore } from '../src/services/workspace/PersistentWorkspaceRegistry';
import { RegistryUnavailableError } from '../src/services/workspace/ports';
import { WorkspaceError } from '../src/services/workspace/workspaceTypes';
import type { WorkspaceRecord } from '../src/services/workspace/workspaceTypes';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { createKit, REFS_A, REFS_B } from '../test-utils/workspaceTestKit';

class FakeStore implements KeyValueStore {
  items = new Map<string, string>();
  writes = 0;
  failReads = 0;
  failWrites = false;
  delayWrites = false;
  private release: ((value: void) => void) | null = null;

  async getItem(key: string) {
    if (this.failReads > 0) {
      this.failReads -= 1;
      throw new Error('read failed');
    }
    return this.items.get(key) ?? null;
  }

  async setItem(key: string, value: string) {
    if (this.failWrites) {
      throw new Error('write failed');
    }
    if (this.delayWrites) {
      await new Promise<void>(resolve => {
        this.release = resolve;
      });
    }
    this.items.set(key, value);
    this.writes += 1;
  }

  letWriteFinish() {
    this.release?.();
  }
}

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const record = (workspaceId: string, over: Partial<WorkspaceRecord> = {}): WorkspaceRecord => ({
  workspaceId,
  generation: 1,
  state: 'ACTIVE',
  unsyncedCount: 0,
  lastUsedAt: 10,
  ...over,
});

beforeEach(() => {
  fakeKeychain.reset();
});

describe('PersistentWorkspaceRegistry', () => {
  test('an empty store is an empty registry', async () => {
    const registry = new PersistentWorkspaceRegistry(new FakeStore());
    expect(await registry.list()).toEqual([]);
    expect(await registry.get(A, 1)).toBeUndefined();
  });

  test('records survive a restart (a new instance over the same store)', async () => {
    const store = new FakeStore();
    const first = new PersistentWorkspaceRegistry(store);
    await first.put(record(A));
    await first.put(record(B, { generation: 2, state: 'CREATING' }));
    const second = new PersistentWorkspaceRegistry(store);
    expect(await second.list()).toEqual([record(A), record(B, { generation: 2, state: 'CREATING' })]);
    expect(await second.get(B, 2)).toMatchObject({ state: 'CREATING' });
  });

  test('put validates, and resolves only after the store accepted the write', async () => {
    const store = new FakeStore();
    const registry = new PersistentWorkspaceRegistry(store);
    expect(() => registry.put({ ...record(A), extra: 1 } as unknown as WorkspaceRecord)).toThrow(WorkspaceError);
    expect(store.writes).toBe(0);

    store.delayWrites = true;
    let done = false;
    const pending = registry.put(record(A)).then(() => {
      done = true;
    });
    await Promise.resolve();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(done).toBe(false); // not durable yet, so not resolved
    store.letWriteFinish();
    await pending;
    expect(done).toBe(true);
    expect(store.writes).toBe(1);
  });

  test('a failed write rejects and leaves the view unchanged', async () => {
    const store = new FakeStore();
    const registry = new PersistentWorkspaceRegistry(store);
    await registry.put(record(A));
    store.failWrites = true;
    await expect(registry.put(record(B))).rejects.toMatchObject({ reason: 'WRITE_FAILED' });
    expect(await registry.list()).toEqual([record(A)]);
    store.failWrites = false;
    await registry.put(record(B));
    expect((await registry.list()).map(r => r.workspaceId)).toEqual([A, B]);
  });

  test('writes are applied in call order', async () => {
    const registry = new PersistentWorkspaceRegistry(new FakeStore());
    await Promise.all([1, 2, 3, 4, 5].map(n => registry.put(record(A, { unsyncedCount: n }))));
    expect(await registry.get(A, 1)).toMatchObject({ unsyncedCount: 5 });
  });

  test('removes only a CREATING intent', async () => {
    const store = new FakeStore();
    const registry = new PersistentWorkspaceRegistry(store);
    await registry.put(record(A));
    await registry.put(record(A, { generation: 2, state: 'CREATING' }));
    await expect(registry.removeCreatingIntent(A, 1)).rejects.toThrow(WorkspaceError);
    await registry.removeCreatingIntent(A, 2);
    expect(await new PersistentWorkspaceRegistry(store).list()).toEqual([record(A)]);
  });

  test('stores nothing but the record fields: no reference, key or name can be written', async () => {
    const store = new FakeStore();
    const registry = new PersistentWorkspaceRegistry(store);
    await registry.put(record(A));
    const saved = JSON.parse(store.items.get(REGISTRY_STORAGE_KEY) as string) as { format: number; records: Record<string, unknown>[] };
    expect(saved.format).toBe(1);
    expect(Object.keys(saved.records[0]).sort()).toEqual(['generation', 'lastUsedAt', 'state', 'unsyncedCount', 'workspaceId']);
  });

  describe('fail closed: an unusable stored value is never an empty registry and is never overwritten', () => {
    const bad: [string, string][] = [
      ['not JSON', '{oops'],
      ['an array', '[]'],
      ['no format', JSON.stringify({ records: [] })],
      ['records not a list', JSON.stringify({ format: 1, records: {} })],
      ['an invalid record', JSON.stringify({ format: 1, records: [{ workspaceId: 'short' }] })],
      ['an extra field', JSON.stringify({ format: 1, records: [{ ...record(A), note: 'x' }] })],
      ['a duplicate row', JSON.stringify({ format: 1, records: [record(A), record(A)] })],
    ];
    test.each(bad)('%s', async (_name, text) => {
      const store = new FakeStore();
      store.items.set(REGISTRY_STORAGE_KEY, text);
      const registry = new PersistentWorkspaceRegistry(store);
      await expect(registry.list()).rejects.toBeInstanceOf(RegistryUnavailableError);
      await expect(registry.get(A, 1)).rejects.toBeInstanceOf(RegistryUnavailableError);
      await expect(registry.put(record(B))).rejects.toBeInstanceOf(RegistryUnavailableError);
      await expect(registry.removeCreatingIntent(A, 1)).rejects.toBeInstanceOf(RegistryUnavailableError);
      expect(store.writes).toBe(0);
      expect(store.items.get(REGISTRY_STORAGE_KEY)).toBe(text);
    });

    test('a newer format is refused and left alone', async () => {
      const store = new FakeStore();
      const text = JSON.stringify({ format: 2, records: [] });
      store.items.set(REGISTRY_STORAGE_KEY, text);
      await expect(new PersistentWorkspaceRegistry(store).list()).rejects.toMatchObject({ reason: 'NEWER_FORMAT' });
      expect(store.items.get(REGISTRY_STORAGE_KEY)).toBe(text);
    });

    test('a read failure is not cached as empty: the next call reads again', async () => {
      const store = new FakeStore();
      await new PersistentWorkspaceRegistry(store).put(record(A));
      const registry = new PersistentWorkspaceRegistry(store);
      store.failReads = 1;
      await expect(registry.list()).rejects.toBeInstanceOf(RegistryUnavailableError);
      expect(await registry.list()).toEqual([record(A)]);
    });
  });

  describe('with the workspace manager', () => {
    test('a workspace created before a restart is found and unlocked after it; creation is not blocked', async () => {
      const kit = await createKit();
      const store = new FakeStore();
      const first = kit.make({ registry: new PersistentWorkspaceRegistry(store) });
      const created = await first.createWorkspace(REFS_A);
      expect(created).toMatchObject({ ok: true });

      // "Restart": a new manager and a new registry over the same stored value, same Keychain and files.
      const second = kit.make({ registry: new PersistentWorkspaceRegistry(store) });
      expect(await second.unlock(REFS_A)).toMatchObject({ ok: true });
      expect(await second.createWorkspace(REFS_A)).toMatchObject({ ok: false, reason: 'WORKSPACE_EXISTS' });
      expect(await second.createWorkspace(REFS_B)).toMatchObject({ ok: true });
    });

    test('with an unreadable index the manager neither unlocks nor creates a replacement', async () => {
      const kit = await createKit();
      const store = new FakeStore();
      await kit.make({ registry: new PersistentWorkspaceRegistry(store) }).createWorkspace(REFS_A);
      store.items.set(REGISTRY_STORAGE_KEY, '{damaged');
      const manager = kit.make({ registry: new PersistentWorkspaceRegistry(store) });
      expect(await manager.unlock(REFS_A)).toEqual({ ok: false, reason: 'REGISTRY_UNAVAILABLE' });
      expect(await manager.createWorkspace(REFS_A)).toEqual({ ok: false, reason: 'REGISTRY_UNAVAILABLE' });
      expect(store.items.get(REGISTRY_STORAGE_KEY)).toBe('{damaged');
    });
  });
});
