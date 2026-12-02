// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see services/workspaceRuntime and MoreScreen).
// A release bundle contains none of this: no synthetic reference, no debug gate, no synthetic migration.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OpSqliteDriver } from '../../services/storage/OpSqliteDriver';
import type { SqliteDriver } from '../../services/storage/sqliteDriver';
import type { Migration } from '../../services/storage/migrations';
import { KeychainKeyStore } from '../../services/workspace/KeychainKeyStore';
import { PersistentWorkspaceRegistry } from '../../services/workspace/PersistentWorkspaceRegistry';
import type { KeyValueStore } from '../../services/workspace/PersistentWorkspaceRegistry';
import type { GateDecision, GateRequest, KeyStore, OfflineAccessGate } from '../../services/workspace/ports';
import { WorkspaceManager } from '../../services/workspace/WorkspaceManager';
import type { WorkspaceRefs } from '../../services/workspace/workspaceTypes';

/** Obviously made-up references. They identify no person and no company. */
export const DEBUG_REFS: WorkspaceRefs = { accountRef: 'debug-account-1', companyRef: 'debug-company-1' };
/** A second synthetic workspace, used only to exercise the synthetic migrations. */
export const DEBUG_MIGRATION_REFS: WorkspaceRefs = { accountRef: 'debug-account-1', companyRef: 'debug-company-migration' };

const ALLOWED = [DEBUG_REFS, DEBUG_MIGRATION_REFS];

/**
 * PROVISIONAL gate (D-6): allows only the synthetic references above, and only
 * because this file exists in debug builds alone. It is not a policy: no real
 * account or company is ever allowed by it.
 */
export class DebugOfflineAccessGate implements OfflineAccessGate {
  check(request: GateRequest): Promise<GateDecision> {
    const known = ALLOWED.some(r => r.accountRef === request.accountRef && r.companyRef === request.companyRef);
    return Promise.resolve(known ? { allowed: true } : { allowed: false, reason: 'NO_POLICY' });
  }
}

/** Synthetic, additive migrations for the device upgrade test. Never part of PRODUCTION_MIGRATIONS. */
export const SYNTHETIC_MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    statements: [
      'CREATE TABLE dev_probe(id INTEGER PRIMARY KEY, note TEXT NOT NULL)',
      "INSERT INTO dev_probe(id, note) VALUES (1, 'synthetic seed')",
    ],
  },
  {
    version: 2,
    statements: ['ALTER TABLE dev_probe ADD COLUMN extra TEXT', 'CREATE TABLE dev_probe_child(id INTEGER PRIMARY KEY, probe_id INTEGER NOT NULL)'],
  },
];

export interface DebugRuntime {
  manager: WorkspaceManager;
  /** Uses SYNTHETIC_MIGRATIONS up to `migrationTarget()`. */
  migrationManager: WorkspaceManager;
  setMigrationTarget(version: number): void;
  migrationTarget(): number;
  driver: SqliteDriver;
  keyStore: KeyStore;
}

export interface DebugRuntimeDeps {
  driver: SqliteDriver;
  keyStore: KeyStore;
  store: KeyValueStore;
}

/** Wires the managers over the given parts (the real ones in the app, fakes in tests). */
export function createDebugRuntime({ driver, keyStore, store }: DebugRuntimeDeps): DebugRuntime {
  const registry = new PersistentWorkspaceRegistry(store);
  const gate = new DebugOfflineAccessGate();
  // The migration manager reads this list on every unlock, so raising the target and unlocking again
  // runs the next synthetic migration on the same open connection.
  const live: Migration[] = [];
  return {
    manager: new WorkspaceManager({ keyStore, registry, driver, gate }),
    migrationManager: new WorkspaceManager({ keyStore, registry, driver, gate, migrations: live }),
    setMigrationTarget(version) {
      live.length = 0;
      live.push(...SYNTHETIC_MIGRATIONS.slice(0, version));
    },
    migrationTarget: () => live.length,
    driver,
    keyStore,
  };
}

let runtime: DebugRuntime | null = null;

export function getDebugRuntime(): DebugRuntime {
  if (!__DEV__) {
    throw new Error('The debug runtime exists in debug builds only.');
  }
  if (!runtime) {
    runtime = createDebugRuntime({ driver: new OpSqliteDriver(), keyStore: new KeychainKeyStore(), store: AsyncStorage });
  }
  return runtime;
}
