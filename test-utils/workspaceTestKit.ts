import { KeychainKeyStore } from '../src/services/workspace/KeychainKeyStore';
import { WorkspaceManager } from '../src/services/workspace/WorkspaceManager';
import type { WorkspaceManagerDeps } from '../src/services/workspace/WorkspaceManager';
import type {
  GateDecision,
  GateRequest,
  KeyStore,
  OfflineAccessGate,
  WorkspaceRegistry,
} from '../src/services/workspace/ports';
import { assertValidRecord, WorkspaceError } from '../src/services/workspace/workspaceTypes';
import type { WorkspaceId, WorkspaceRecord } from '../src/services/workspace/workspaceTypes';
import type { SqliteConnection, SqliteDriver } from '../src/services/storage/sqliteDriver';
import { createFakeDriver } from './FakeSqlCipherDriver';
import type { FakeSqlCipherDriver } from './FakeSqlCipherDriver';

/**
 * Fixtures for the workspace layer tests. NOTHING here is a production
 * implementation.
 */

/**
 * In-memory registry for TESTS ONLY. It does NOT survive an application
 * restart; the persistent registry is A4′. Tests that "restart" reuse the same
 * object on purpose, to stand in for that future persistence, and say so.
 */
export class InMemoryWorkspaceRegistry implements WorkspaceRegistry {
  private rows = new Map<string, WorkspaceRecord>();
  removed: string[] = [];

  private static key(id: WorkspaceId, generation: number) {
    return `${id}:${generation}`;
  }

  async list(): Promise<WorkspaceRecord[]> {
    return [...this.rows.values()].map(r => ({ ...r }));
  }

  async get(id: WorkspaceId, generation: number): Promise<WorkspaceRecord | undefined> {
    const row = this.rows.get(InMemoryWorkspaceRegistry.key(id, generation));
    return row ? { ...row } : undefined;
  }

  async put(record: WorkspaceRecord): Promise<void> {
    assertValidRecord(record);
    this.rows.set(InMemoryWorkspaceRegistry.key(record.workspaceId, record.generation), { ...record });
  }

  async removeCreatingIntent(id: WorkspaceId, generation: number): Promise<void> {
    const key = InMemoryWorkspaceRegistry.key(id, generation);
    if (this.rows.get(key)?.state !== 'CREATING') {
      throw new WorkspaceError('INVALID_RECORD', 'Only a CREATING intent can be removed.');
    }
    this.rows.delete(key);
    this.removed.push(key);
  }
}

/** A gate with a scriptable decision that records every request. */
export class ScriptedGate implements OfflineAccessGate {
  requests: GateRequest[] = [];
  decision: GateDecision = { allowed: true };

  async check(request: GateRequest): Promise<GateDecision> {
    this.requests.push(request);
    return this.decision;
  }
}

export const REFS_A = { accountRef: 'acct-ref-ALPHA-7f3a', companyRef: 'company-ref-NORTH-91c2' };
export const REFS_B = { accountRef: 'acct-ref-ALPHA-7f3a', companyRef: 'company-ref-SOUTH-55de' };
export const REFS_OTHER_ACCOUNT = { accountRef: 'acct-ref-BRAVO-0b44', companyRef: 'company-ref-NORTH-91c2' };

/** Raised by crash injection. The manager must never catch it. */
export class SimulatedCrash extends Error {
  constructor(public readonly at: number) {
    super(`simulated crash at operation ${at}`);
    this.name = 'SimulatedCrash';
  }
}

/** Shared counter of "mutating" operations; throws SimulatedCrash at `crashAt`. */
export class CrashPlan {
  count = 0;
  constructor(public crashAt: number = Number.POSITIVE_INFINITY) {}

  tick() {
    this.count += 1;
    if (this.count === this.crashAt) {
      throw new SimulatedCrash(this.count);
    }
  }
}

export function crashingKeyStore(inner: KeyStore, plan: CrashPlan): KeyStore {
  return {
    readKey: (id, g) => inner.readKey(id, g),
    hasKey: (id, g) => inner.hasKey(id, g),
    readMeta: id => inner.readMeta(id),
    list: () => inner.list(),
    writeKey: async (id, g, key) => {
      plan.tick();
      return inner.writeKey(id, g, key);
    },
    writeMeta: async (id, refs) => {
      plan.tick();
      return inner.writeMeta(id, refs);
    },
  };
}

export function crashingRegistry(inner: WorkspaceRegistry, plan: CrashPlan): WorkspaceRegistry {
  return {
    list: () => inner.list(),
    get: (id, g) => inner.get(id, g),
    put: async record => {
      plan.tick();
      await inner.put(record);
    },
    removeCreatingIntent: async (id, g) => {
      plan.tick();
      await inner.removeCreatingIntent(id, g);
    },
  };
}

/** Counts creating / writing statements and file creation; crashes on schedule. */
export function crashingDriver(inner: SqliteDriver, plan: CrashPlan): SqliteDriver {
  const wrap = (conn: SqliteConnection): SqliteConnection => ({
    execute: async (statement, params) => {
      if (/^\s*(create|insert|pragma\s+application_id\s*=)/i.test(statement)) {
        plan.tick();
      }
      return conn.execute(statement, params);
    },
    close: () => conn.close(),
  });
  return {
    isSqlCipher: () => inner.isSqlCipher(),
    openExisting: (name, key) => wrap(inner.openExisting(name, key)),
    openNew: (name, key) => {
      plan.tick();
      return wrap(inner.openNew(name, key));
    },
    probeUnkeyed: name => inner.probeUnkeyed(name),
  };
}

let counter = 0;
/** Deterministic, valid (non-degenerate) random source for tests. */
export function seededFill(seed: number) {
  let s = seed % 2147483647 || 1;
  return (bytes: Uint8Array) => {
    for (let i = 0; i < bytes.length; i++) {
      s = (s * 48271) % 2147483647;
      bytes[i] = Math.floor(s / 8192) % 256;
    }
    return bytes;
  };
}

export interface Kit {
  driver: FakeSqlCipherDriver;
  registry: InMemoryWorkspaceRegistry;
  gate: ScriptedGate;
  keyStore: KeychainKeyStore;
  manager: WorkspaceManager;
  now: { value: number };
  make(overrides?: Partial<WorkspaceManagerDeps>): WorkspaceManager;
}

/** A fully wired manager over the fake driver and the real KeychainKeyStore (fake native module). */
export async function createKit(): Promise<Kit> {
  const driver = await createFakeDriver();
  const registry = new InMemoryWorkspaceRegistry();
  const gate = new ScriptedGate();
  const keyStore = new KeychainKeyStore();
  const now = { value: 1_700_000_000_000 };
  const make = (overrides: Partial<WorkspaceManagerDeps> = {}) => {
    counter += 1; // every manager gets its own random sequence
    return new WorkspaceManager({
      keyStore,
      registry,
      driver,
      gate,
      now: () => now.value,
      randomFill: seededFill(1000 + counter),
      ...overrides,
    });
  };
  return { driver, registry, gate, keyStore, manager: make(), now, make };
}
