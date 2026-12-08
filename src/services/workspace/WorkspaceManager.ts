import { DatabaseError, sqliteCodeOf } from '../storage/databaseErrors';
import type { DatabaseErrorCode } from '../storage/databaseErrors';
import { DatabaseKey, generateDatabaseKey } from '../storage/databaseKey';
import { PRODUCTION_MIGRATIONS, runMigrations } from '../storage/migrations';
import type { Migration } from '../storage/migrations';
import type { RandomFill } from '../storage/databaseKey';
import type { LocalDatabase } from '../storage/LocalDatabase';
import {
  createEncryptedDatabase,
  SqlCipherDatabase,
  TEALEAF_APPLICATION_ID,
} from '../storage/SqlCipherDatabase';
import type { SqliteDriver } from '../storage/sqliteDriver';
import { identityMatches, readDbIdentity, writeDbIdentity } from './dbIdentity';
import { DenyAllGate, RegistryUnavailableError } from './ports';
import type {
  KeyStore,
  OfflineAccessGate,
  StoreFailure,
  StoreListing,
  WorkspaceRegistry,
} from './ports';
import {
  assertValidRefs,
  databaseNameFor,
  generateWorkspaceId,
} from './workspaceTypes';
import type { WorkspaceId, WorkspaceRecord, WorkspaceRefs, WorkspaceState } from './workspaceTypes';

/**
 * Workspace foundation (A2′): identity, mapping, creation, unlock, key-loss
 * generations.
 *
 * Hard rules, each covered by tests:
 * 1. Missing, unavailable and corrupted key-store states stay distinct.
 * 2. A failed lookup (store unreadable, mapping missing, mapping conflict) is
 *    NEVER permission to create a replacement workspace.
 * 3. An existing database is never recreated, overwritten, re-keyed or deleted
 *    after a key or mapping failure. There is no delete anywhere in this
 *    module; the registry's only removal is an empty CREATING intent row.
 * 4. A key is generated only when the database file is proven absent.
 * 5. The offline-access gate runs before any key is READ. Default: deny all.
 * 6. A new generation is a new, empty database. It is never described as
 *    recovered data (`recoveredHistory` is the literal `false`).
 * 7. No key, reference or mapping value is logged, thrown or returned.
 *
 * Operational outcomes are returned as results. Only invalid input throws.
 * An unexpected exception (for example a simulated crash in a test) is NOT
 * caught: the next start repairs state through reconcile().
 */

export type Blocker =
  | { code: 'STORE_UNREADABLE'; store: 'corrupted' | 'unavailable' }
  | { code: 'MAPPING_MISSING'; workspaceId: WorkspaceId }
  | { code: 'MAPPING_CONFLICT'; workspaceId: WorkspaceId }
  | { code: 'MAPPING_UNREADABLE'; workspaceId: WorkspaceId }
  | { code: 'ORPHAN_MAPPING'; workspaceId: WorkspaceId }
  | { code: 'ORPHAN_KEY'; workspaceId: WorkspaceId }
  | { code: 'PROBE_FAILED'; workspaceId: WorkspaceId };

export interface ReconcileReport {
  store: 'ok' | 'corrupted' | 'unavailable';
  /** Intent rows removed because nothing at all existed for them. */
  droppedIntents: number;
  /** Interrupted creations that createWorkspace(refs) can resume. */
  resumable: WorkspaceId[];
  /** Anything here blocks creation of a new workspace until investigated. */
  blockers: Blocker[];
  changes: { workspaceId: WorkspaceId; from: WorkspaceState; to: WorkspaceState }[];
}

export type FailureReason =
  | 'ACCESS_DENIED'
  | 'NO_WORKSPACE'
  | 'WORKSPACE_EXISTS'
  | 'CREATION_BLOCKED'
  | 'KEY_STORE_CORRUPTED'
  | 'KEY_STORE_UNAVAILABLE'
  | 'LOCKED_KEY_MISSING'
  | 'MAPPING_MISSING'
  | 'MAPPING_CONFLICT'
  | 'ORPHAN_MAPPING'
  | 'UNREADABLE'
  | 'IDENTITY_MISMATCH'
  | 'CREATION_INCOMPLETE'
  | 'CREATION_FAILED'
  | 'DATABASE_ERROR'
  | 'NOT_ELIGIBLE'
  | 'GENERATION_LIMIT'
  /** The database is newer than this app: nothing was changed and it is not used. */
  | 'DATABASE_NEWER'
  /** A migration failed and was rolled back; the workspace is left as it was. */
  | 'MIGRATION_FAILED'
  /** The persistent registry is unreadable, newer than this app, or cannot be written. Never read as "no workspaces". */
  | 'REGISTRY_UNAVAILABLE'
  /**
   * DB-2 ruling D2-2: this process already opened another workspace (another worker or company). Its connection stays open
   * and locked until the process ends, so a second workspace is refused until the app is restarted. Nothing was changed.
   */
  | 'RESTART_REQUIRED';

export interface Failure {
  ok: false;
  reason: FailureReason;
  workspaceId?: WorkspaceId;
  /** Gate category when reason is ACCESS_DENIED. */
  gate?: 'NO_POLICY' | 'EXPIRED' | 'REVOKED';
  /** Driver-level code when a database could not be used. Never driver text. */
  detail?: DatabaseErrorCode;
  blockers?: Blocker[];
}

export interface ActiveWorkspace {
  workspaceId: WorkspaceId;
  generation: number;
  database: LocalDatabase;
}

export type UnlockResult = ({ ok: true } & ActiveWorkspace) | Failure;
export type CreateResult =
  | { ok: true; workspaceId: WorkspaceId; generation: number; resumed: boolean }
  | Failure;
export type NewGenerationResult =
  | {
      ok: true;
      workspaceId: WorkspaceId;
      generation: number;
      previousGeneration: number;
      /** Always false: a new generation is an empty new database, not recovered history. */
      recoveredHistory: false;
    }
  | Failure;

export interface WorkspaceManagerDeps {
  keyStore: KeyStore;
  registry: WorkspaceRegistry;
  driver: SqliteDriver;
  /** Defaults to DenyAllGate: no workspace access until a real policy exists. */
  gate?: OfflineAccessGate;
  now?: () => number;
  randomFill?: RandomFill;
  /** Defaults to PRODUCTION_MIGRATIONS (empty until a phase creates its first table). */
  migrations?: readonly Migration[];
}

const MAX_GENERATION = 9999;
/** States the existence-based reconcile pass may recompute. */
const STRUCTURAL: readonly WorkspaceState[] = [
  'ACTIVE',
  'LOCKED_KEY_MISSING',
  'MAPPING_MISSING',
  'MAPPING_CONFLICT',
  'KEY_STORE_CORRUPTED',
  'KEY_STORE_UNAVAILABLE',
];

type Lookup =
  | { status: 'ok'; matches: WorkspaceId[]; degraded: boolean }
  | { status: 'store_failure'; failure: StoreFailure };

/**
 * Database failures that prove the file itself cannot be used (wrong or lost
 * key material, plaintext, a different database, no file). Only these are
 * persisted as UNREADABLE. Anything else (a failed query, an I/O error, an
 * unexpected open failure) may be transient: it is returned for a retry and
 * the workspace state is left untouched.
 */
function isDefinitive(code: DatabaseErrorCode): boolean {
  return (
    code === 'LOCKED_OR_CORRUPT' ||
    code === 'PLAINTEXT_DETECTED' ||
    code === 'FOREIGN_DATABASE' ||
    code === 'NOT_FOUND' ||
    code === 'CIPHER_UNAVAILABLE'
  );
}

const pairKey = (refs: WorkspaceRefs) => `${refs.accountRef}\u0000${refs.companyRef}`;

function storeReason(failure: StoreFailure): FailureReason {
  return failure.status === 'corrupted' ? 'KEY_STORE_CORRUPTED' : 'KEY_STORE_UNAVAILABLE';
}

export class WorkspaceManager {
  private readonly keyStore: KeyStore;
  private readonly registry: WorkspaceRegistry;
  private readonly driver: SqliteDriver;
  private readonly gate: OfflineAccessGate;
  private readonly now: () => number;
  private readonly randomFill?: RandomFill;
  private readonly migrations: readonly Migration[];

  private active: (ActiveWorkspace & { release: () => void; handle: SqlCipherDatabase }) | null = null;
  /**
   * Containment (DB-0): a workspace connection is opened once per process and
   * NEVER closed. Locking refuses use; the connection stays here and is reused
   * when the same workspace is unlocked again.
   */
  private readonly opened = new Map<string, SqlCipherDatabase>();
  /** The first workspace this process unlocked (D2-2). A different workspace is refused with RESTART_REQUIRED. */
  private firstUnlocked: WorkspaceId | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(deps: WorkspaceManagerDeps) {
    this.keyStore = deps.keyStore;
    this.registry = deps.registry;
    this.driver = deps.driver;
    this.gate = deps.gate ?? new DenyAllGate();
    this.now = deps.now ?? (() => Date.now());
    this.randomFill = deps.randomFill;
    this.migrations = deps.migrations ?? PRODUCTION_MIGRATIONS;
  }

  // ---- public API (each call runs one at a time) ---------------------------

  /** Technical registry view. Contains no references and no company information. */
  listWorkspaces(): Promise<WorkspaceRecord[]> {
    return this.registry.list();
  }

  activeWorkspace(): { workspaceId: WorkspaceId; generation: number } | null {
    return this.active ? { workspaceId: this.active.workspaceId, generation: this.active.generation } : null;
  }

  /** The database of the active (unlocked) workspace, or null while locked or none. Used by the draft stores. */
  activeDatabase(): LocalDatabase | null {
    return this.active ? this.active.database : null;
  }

  reconcile(): Promise<ReconcileReport> {
    return this.run(() => this.reconcileInternal());
  }

  async createWorkspace(refs: WorkspaceRefs): Promise<CreateResult> {
    assertValidRefs(refs);
    return this.guarded(() => this.doCreate(refs));
  }

  async unlock(refs: WorkspaceRefs): Promise<UnlockResult> {
    assertValidRefs(refs);
    return this.guarded(() => this.doUnlock(refs));
  }

  lock(): Promise<void> {
    return this.run(() => this.doLock());
  }

  async startNewGeneration(refs: WorkspaceRefs): Promise<NewGenerationResult> {
    assertValidRefs(refs);
    return this.guarded(() => this.doNewGeneration(refs));
  }

  // ---- internals ----------------------------------------------------------

  /** Runs one operation; an unusable registry becomes a result, never a replacement workspace. */
  private guarded<T extends { ok: boolean }>(task: () => Promise<T>): Promise<T | Failure> {
    return this.run(task).catch(error => {
      if (error instanceof RegistryUnavailableError) {
        return { ok: false, reason: 'REGISTRY_UNAVAILABLE' } as Failure;
      }
      throw error;
    });
  }

  private run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async latest(workspaceId: WorkspaceId): Promise<WorkspaceRecord | undefined> {
    let best: WorkspaceRecord | undefined;
    for (const record of await this.registry.list()) {
      if (record.workspaceId === workspaceId && (!best || record.generation > best.generation)) {
        best = record;
      }
    }
    return best;
  }

  private async setState(record: WorkspaceRecord, state: WorkspaceState, extra: Partial<WorkspaceRecord> = {}): Promise<void> {
    await this.registry.put({ ...record, ...extra, state });
  }

  private async lookup(refs: WorkspaceRefs, listing: StoreListing): Promise<Lookup> {
    const matches: WorkspaceId[] = [];
    let degraded = listing.unrecognised > 0;
    for (const id of listing.metaIds) {
      const meta = await this.keyStore.readMeta(id);
      if (meta.status === 'present') {
        if (pairKey(meta.value) === pairKey(refs)) {
          matches.push(id);
        }
      } else if (meta.status === 'corrupted' && meta.reason === 'STORE_CORRUPTED') {
        return { status: 'store_failure', failure: meta };
      } else if (meta.status === 'unavailable') {
        return { status: 'store_failure', failure: meta };
      } else {
        // An unreadable or vanished mapping could be the pair we are looking for.
        degraded = true;
      }
    }
    return { status: 'ok', matches, degraded };
  }

  private async reconcileInternal(): Promise<ReconcileReport> {
    const report: ReconcileReport = {
      store: 'ok',
      droppedIntents: 0,
      resumable: [],
      blockers: [],
      changes: [],
    };
    const listing = await this.keyStore.list();
    if (listing.status !== 'present') {
      report.store = listing.status === 'corrupted' ? 'corrupted' : 'unavailable';
      report.blockers.push({ code: 'STORE_UNREADABLE', store: report.store });
      return report; // nothing is changed while the store cannot be read
    }
    const store = listing.value;
    const metaIds = new Set(store.metaIds);
    const keyKeys = new Set(store.keys.map(k => `${k.workspaceId}:${k.generation}`));

    // Mapping values: detect two workspaces mapped to the same account and company.
    const byPair = new Map<string, WorkspaceId[]>();
    const unreadableMeta = new Set<WorkspaceId>();
    for (const id of store.metaIds) {
      const meta = await this.keyStore.readMeta(id);
      if (meta.status === 'present') {
        const key = pairKey(meta.value);
        byPair.set(key, [...(byPair.get(key) ?? []), id]);
      } else if (meta.status === 'corrupted' && meta.reason === 'STORE_CORRUPTED') {
        report.store = 'corrupted';
        report.blockers.push({ code: 'STORE_UNREADABLE', store: 'corrupted' });
        return report;
      } else if (meta.status === 'unavailable') {
        report.store = 'unavailable';
        report.blockers.push({ code: 'STORE_UNREADABLE', store: 'unavailable' });
        return report;
      } else {
        unreadableMeta.add(id);
        report.blockers.push({ code: 'MAPPING_UNREADABLE', workspaceId: id });
      }
    }
    const conflicted = new Set<WorkspaceId>();
    for (const ids of byPair.values()) {
      if (ids.length > 1) {
        ids.forEach(id => conflicted.add(id));
      }
    }

    const registryIds = new Set((await this.registry.list()).map(r => r.workspaceId));
    for (const id of registryIds) {
      const current = await this.latest(id) as WorkspaceRecord;
      const hasMeta = metaIds.has(id);
      const hasKey = keyKeys.has(`${id}:${current.generation}`);

      // A newer generation that is in use makes the older rows SUPERSEDED. Repairs
      // bookkeeping interrupted after the new generation was fully created.
      if (current.state === 'ACTIVE' || current.state === 'ACCESS_EXPIRED' || current.state === 'ACCESS_REVOKED') {
        for (const older of await this.registry.list()) {
          if (older.workspaceId === id && older.generation < current.generation && older.state !== 'SUPERSEDED') {
            await this.setState(older, 'SUPERSEDED');
            report.changes.push({ workspaceId: id, from: older.state, to: 'SUPERSEDED' });
          }
        }
      }

      if (current.state === 'CREATING') {
        let file: 'absent' | 'plaintext' | 'locked';
        try {
          file = await this.driver.probeUnkeyed(databaseNameFor(id, current.generation));
        } catch (error) {
          if (error instanceof DatabaseError) {
            report.blockers.push({ code: 'PROBE_FAILED', workspaceId: id });
            continue;
          }
          throw error;
        }
        if (!hasMeta && !hasKey && file === 'absent') {
          await this.registry.removeCreatingIntent(id, current.generation);
          report.droppedIntents += 1;
        } else if (!hasMeta) {
          // Key or file exist but the mapping is gone: unmapped, so report and block.
          await this.setState(current, 'MAPPING_MISSING');
          report.changes.push({ workspaceId: id, from: 'CREATING', to: 'MAPPING_MISSING' });
          report.blockers.push({ code: 'MAPPING_MISSING', workspaceId: id });
        } else {
          report.resumable.push(id);
        }
        continue;
      }

      if (STRUCTURAL.includes(current.state)) {
        let next: WorkspaceState;
        if (!hasMeta && !unreadableMeta.has(id)) {
          next = 'MAPPING_MISSING';
        } else if (conflicted.has(id)) {
          next = 'MAPPING_CONFLICT';
        } else if (!hasKey) {
          next = 'LOCKED_KEY_MISSING';
        } else {
          next = 'ACTIVE';
        }
        if (next !== current.state) {
          await this.setState(current, next);
          report.changes.push({ workspaceId: id, from: current.state, to: next });
        }
        if (next === 'MAPPING_MISSING') {
          report.blockers.push({ code: 'MAPPING_MISSING', workspaceId: id });
        } else if (next === 'MAPPING_CONFLICT') {
          report.blockers.push({ code: 'MAPPING_CONFLICT', workspaceId: id });
        }
      }
    }

    for (const id of store.metaIds) {
      if (!registryIds.has(id)) {
        report.blockers.push({ code: 'ORPHAN_MAPPING', workspaceId: id });
      }
    }
    for (const key of store.keys) {
      const known = await this.registry.get(key.workspaceId, key.generation);
      if (!known) {
        report.blockers.push({ code: 'ORPHAN_KEY', workspaceId: key.workspaceId });
      }
    }
    return report;
  }

  private async gateCheck(
    refs: WorkspaceRefs,
    workspaceId: WorkspaceId | null,
    purpose: 'create' | 'unlock' | 'new_generation',
  ): Promise<Failure | null> {
    const decision = await this.gate.check({ ...refs, workspaceId, purpose });
    if (decision.allowed) {
      return null;
    }
    if (workspaceId) {
      const record = await this.latest(workspaceId);
      if (record && record.state !== 'CREATING') {
        if (decision.reason === 'EXPIRED') {
          await this.setState(record, 'ACCESS_EXPIRED');
        } else if (decision.reason === 'REVOKED') {
          await this.setState(record, 'ACCESS_REVOKED');
        }
        // NO_POLICY is never persisted as a workspace state.
      }
    }
    return { ok: false, reason: 'ACCESS_DENIED', gate: decision.reason, ...(workspaceId ? { workspaceId } : {}) };
  }

  // ---- create -------------------------------------------------------------

  private async doCreate(refs: WorkspaceRefs): Promise<CreateResult> {
    const report = await this.reconcileInternal();
    if (report.store !== 'ok') {
      return { ok: false, reason: report.store === 'corrupted' ? 'KEY_STORE_CORRUPTED' : 'KEY_STORE_UNAVAILABLE' };
    }
    const listing = await this.keyStore.list();
    if (listing.status !== 'present') {
      return { ok: false, reason: storeReason(listing) };
    }
    const lookup = await this.lookup(refs, listing.value);
    if (lookup.status === 'store_failure') {
      return { ok: false, reason: storeReason(lookup.failure) };
    }
    if (lookup.matches.length > 1) {
      return { ok: false, reason: 'MAPPING_CONFLICT' };
    }
    if (lookup.matches.length === 1) {
      const id = lookup.matches[0];
      const current = await this.latest(id);
      if (!current) {
        // A mapping without a registry entry: unexplained, so never "create another".
        return { ok: false, reason: 'ORPHAN_MAPPING', workspaceId: id };
      }
      if (current.state === 'CREATING' && report.resumable.includes(id)) {
        const denied = await this.gateCheck(refs, id, 'create');
        if (denied) {
          return denied;
        }
        return this.completeCreation(id, current.generation, refs, true);
      }
      return { ok: false, reason: 'WORKSPACE_EXISTS', workspaceId: id };
    }

    // No mapping for this pair. A genuinely new workspace is allowed only when
    // nothing unmapped, orphaned or unreadable exists anywhere.
    if (report.blockers.length > 0 || lookup.degraded) {
      return { ok: false, reason: 'CREATION_BLOCKED', blockers: report.blockers };
    }
    const denied = await this.gateCheck(refs, null, 'create');
    if (denied) {
      return denied;
    }
    const workspaceId = generateWorkspaceId(this.randomFill);
    await this.registry.put({
      workspaceId,
      generation: 1,
      state: 'CREATING',
      unsyncedCount: 0,
      lastUsedAt: this.now(),
    });
    return this.completeCreation(workspaceId, 1, refs, false);
  }

  /**
   * Idempotent creation steps (each checks what already exists before acting):
   * mapping, file probe, key, database file, identity, registry. Used for new
   * creation, resume after an interruption, and new generations.
   */
  private async completeCreation(
    workspaceId: WorkspaceId,
    generation: number,
    refs: WorkspaceRefs,
    resumed: boolean,
  ): Promise<CreateResult> {
    const record = await this.registry.get(workspaceId, generation) as WorkspaceRecord;
    const name = databaseNameFor(workspaceId, generation);
    const fail = (f: Failure): Failure => ({ ...f, workspaceId });

    // 1. mapping
    const meta = await this.keyStore.readMeta(workspaceId);
    if (meta.status === 'present') {
      if (pairKey(meta.value) !== pairKey(refs)) {
        return fail({ ok: false, reason: 'MAPPING_CONFLICT' });
      }
    } else if (meta.status === 'missing') {
      const written = await this.keyStore.writeMeta(workspaceId, refs);
      if (written.status === 'exists') {
        return fail({ ok: false, reason: 'MAPPING_CONFLICT' });
      }
      if (written.status !== 'written') {
        return fail({ ok: false, reason: storeReason(written) });
      }
    } else {
      return fail({ ok: false, reason: storeReason(meta) });
    }

    // 2. what exists on disk (unkeyed, read-only, never creates)
    let file: 'absent' | 'plaintext' | 'locked';
    try {
      file = await this.driver.probeUnkeyed(name);
    } catch (error) {
      if (error instanceof DatabaseError) {
        return fail({ ok: false, reason: 'CREATION_FAILED', detail: error.code });
      }
      throw error;
    }
    // 3. key. Generated ONLY when the database file is proven absent.
    let key: DatabaseKey;
    const stored = await this.keyStore.readKey(workspaceId, generation);
    if (stored.status === 'present') {
      key = stored.value;
    } else if (stored.status === 'missing') {
      if (file !== 'absent') {
        await this.setState(record, 'LOCKED_KEY_MISSING');
        return fail({ ok: false, reason: 'LOCKED_KEY_MISSING' });
      }
      const fresh = generateDatabaseKey(this.randomFill);
      const written = await this.keyStore.writeKey(workspaceId, generation, fresh);
      if (written.status !== 'written') {
        return fail({ ok: false, reason: written.status === 'exists' ? 'CREATION_FAILED' : storeReason(written) });
      }
      key = fresh;
    } else {
      if (stored.status === 'corrupted' && stored.reason === 'VALUE_INVALID') {
        await this.setState(record, 'KEY_STORE_CORRUPTED');
      }
      return fail({ ok: false, reason: storeReason(stored) });
    }

    // 4. database file. Created only when absent. A file that is "readable
    // without a key" is either an unexpected plaintext database (refused) or
    // OUR OWN file that was created and never written because the process died
    // in that window; the latter is completed only if a keyed open proves it is
    // completely empty (see finishOwnEmptyFile). Anything else is never touched.
    if (file === 'absent') {
      try {
        await createEncryptedDatabase(this.driver, name, key.exposeHex());
      } catch (error) {
        if (error instanceof DatabaseError && error.code !== 'ALREADY_EXISTS') {
          return fail({ ok: false, reason: 'CREATION_FAILED', detail: error.code });
        }
        if (!(error instanceof DatabaseError)) {
          throw error;
        }
      }
    } else if (file === 'plaintext') {
      const finished = await this.finishOwnEmptyFile(name, key);
      if (!finished) {
        await this.setState(record, 'UNREADABLE');
        return fail({ ok: false, reason: 'UNREADABLE', detail: 'PLAINTEXT_DETECTED' });
      }
    }

    // 5. identity (written only into an empty database; verified otherwise)
    const bootstrapFailure = await this.bootstrapIdentity(workspaceId, generation, refs, key, record);
    if (bootstrapFailure) {
      return fail(bootstrapFailure);
    }

    // 6. registry
    const done = await this.registry.get(workspaceId, generation) as WorkspaceRecord;
    await this.registry.put({ ...done, state: 'ACTIVE', lastUsedAt: this.now() });
    for (const older of await this.registry.list()) {
      if (older.workspaceId === workspaceId && older.generation < generation && older.state !== 'SUPERSEDED') {
        await this.setState(older, 'SUPERSEDED');
      }
    }
    return { ok: true, workspaceId, generation, resumed };
  }

  /**
   * Completes a file this manager created itself but never wrote to. True only
   * when a keyed open shows no tables and no application id (a genuinely empty
   * database); then it is stamped like a normal creation. A file with any
   * content, a plaintext database, or a file the key cannot read is refused and
   * left exactly as found.
   */
  private async finishOwnEmptyFile(name: string, key: DatabaseKey): Promise<boolean> {
    let conn: ReturnType<SqliteDriver['openNew']> | null = null;
    try {
      conn = this.driver.openNew(name, key.toSqlcipherRawKey());
      const version = (await conn.execute('PRAGMA cipher_version')).rows[0];
      if (!version || typeof Object.values(version)[0] !== 'string') {
        return false;
      }
      const tables = (await conn.execute('SELECT count(*) AS n FROM sqlite_master')).rows[0];
      const appId = (await conn.execute('PRAGMA application_id')).rows[0];
      if (Number(tables?.n) !== 0 || Number(Object.values(appId ?? { v: -1 })[0]) !== 0) {
        return false;
      }
      await conn.execute(`PRAGMA application_id = ${TEALEAF_APPLICATION_ID}`);
      return true;
    } catch (error) {
      if (sqliteCodeOf(error) !== undefined) {
        return false; // the key cannot read it: not ours, leave it
      }
      throw error;
    } finally {
      try {
        conn?.close();
      } catch {
        // nothing to do
      }
    }
  }

  private async bootstrapIdentity(
    workspaceId: WorkspaceId,
    generation: number,
    refs: WorkspaceRefs,
    key: DatabaseKey,
    record: WorkspaceRecord,
  ): Promise<Failure | null> {
    const db = new SqlCipherDatabase({
      name: databaseNameFor(workspaceId, generation),
      driver: this.driver,
      keyProvider: () => key.exposeHex(),
    });
    try {
      await db.open();
      let read = await readDbIdentity(db);
      if (read.status === 'absent_empty') {
        await writeDbIdentity(db, {
          workspaceId,
          ...refs,
          generation,
          predecessorGeneration: generation > 1 ? generation - 1 : null,
          createdAt: this.now(),
        });
        read = await readDbIdentity(db);
      }
      if (read.status !== 'present') {
        await this.setState(record, 'UNREADABLE');
        return { ok: false, reason: 'UNREADABLE' };
      }
      if (!identityMatches(read.identity, { workspaceId, generation, ...refs })) {
        await this.setState(record, 'UNREADABLE');
        return { ok: false, reason: 'IDENTITY_MISMATCH' };
      }
      return null;
    } catch (error) {
      if (error instanceof DatabaseError) {
        if (isDefinitive(error.code)) {
          await this.setState(record, 'UNREADABLE');
          return { ok: false, reason: 'UNREADABLE', detail: error.code };
        }
        return { ok: false, reason: 'DATABASE_ERROR', detail: error.code };
      }
      throw error;
    } finally {
      await db.close();
    }
  }

  // ---- unlock and lock ----------------------------------------------------

  private async doUnlock(refs: WorkspaceRefs): Promise<UnlockResult> {
    const report = await this.reconcileInternal();
    if (report.store !== 'ok') {
      return { ok: false, reason: report.store === 'corrupted' ? 'KEY_STORE_CORRUPTED' : 'KEY_STORE_UNAVAILABLE' };
    }
    const listing = await this.keyStore.list();
    if (listing.status !== 'present') {
      return { ok: false, reason: storeReason(listing) };
    }
    const lookup = await this.lookup(refs, listing.value);
    if (lookup.status === 'store_failure') {
      return { ok: false, reason: storeReason(lookup.failure) };
    }
    if (lookup.matches.length === 0) {
      // Nothing mapped for this pair. If unmapped or orphaned workspaces exist
      // the caller is told, so "no workspace" is never read as "safe to create".
      return { ok: false, reason: 'NO_WORKSPACE', blockers: report.blockers };
    }
    if (lookup.matches.length > 1) {
      return { ok: false, reason: 'MAPPING_CONFLICT' };
    }
    const workspaceId = lookup.matches[0];
    const record = await this.latest(workspaceId);
    if (!record) {
      return { ok: false, reason: 'ORPHAN_MAPPING', workspaceId };
    }
    const blocked: Partial<Record<WorkspaceState, FailureReason>> = {
      CREATING: 'CREATION_INCOMPLETE',
      UNREADABLE: 'UNREADABLE',
      MAPPING_MISSING: 'MAPPING_MISSING',
      MAPPING_CONFLICT: 'MAPPING_CONFLICT',
      LOCKED_KEY_MISSING: 'LOCKED_KEY_MISSING',
      SUPERSEDED: 'NOT_ELIGIBLE',
    };
    const stop = blocked[record.state];
    if (stop) {
      return { ok: false, reason: stop, workspaceId };
    }

    // The gate runs BEFORE the key is read.
    const denied = await this.gateCheck(refs, workspaceId, 'unlock');
    if (denied) {
      return denied;
    }

    if (this.firstUnlocked !== null && this.firstUnlocked !== workspaceId) {
      return { ok: false, reason: 'RESTART_REQUIRED', workspaceId };
    }

    const stored = await this.keyStore.readKey(workspaceId, record.generation);
    if (stored.status === 'missing') {
      await this.setState(record, 'LOCKED_KEY_MISSING');
      return { ok: false, reason: 'LOCKED_KEY_MISSING', workspaceId };
    }
    if (stored.status !== 'present') {
      if (stored.status === 'corrupted' && stored.reason === 'VALUE_INVALID') {
        await this.setState(record, 'KEY_STORE_CORRUPTED');
      }
      return { ok: false, reason: storeReason(stored), workspaceId };
    }

    await this.doLock(); // one active workspace at a time
    let key: DatabaseKey | null = stored.value;
    const cacheKey = `${workspaceId}:${record.generation}`;
    // A connection opened earlier in this process is reused (never closed and
    // reopened). It was locked by doLock(); the gate and the key were just
    // checked above, so it may be resumed.
    const reused = this.opened.get(cacheKey);
    const reuse = reused?.isOpen() ? reused : undefined;
    // The provider hands out the key only while this workspace is active, so a
    // re-open after lock() cannot read the key store behind the gate's back.
    const database =
      reuse ??
      new SqlCipherDatabase({
        name: databaseNameFor(workspaceId, record.generation),
        driver: this.driver,
        keyProvider: () => {
          if (!key) {
            throw new DatabaseError('KEY_UNAVAILABLE', 'The workspace is locked.');
          }
          return key.exposeHex();
        },
      });
    // A connection that did not pass the checks is dropped from use: a reused one is locked again,
    // a new one (never used for workspace work) is closed. The driver keeps the handle either way.
    const reject = async () => {
      key = null;
      if (reuse) {
        await reuse.lock();
      } else {
        await database.close().catch(() => undefined);
      }
    };
    try {
      if (reuse) {
        reuse.resume();
      } else {
        await database.open();
      }
      const read = await readDbIdentity(database);
      if (read.status !== 'present') {
        await reject();
        await this.setState(record, 'UNREADABLE');
        return { ok: false, reason: 'UNREADABLE', workspaceId };
      }
      if (!identityMatches(read.identity, { workspaceId, generation: record.generation, ...refs })) {
        await reject();
        await this.setState(record, 'UNREADABLE');
        return { ok: false, reason: 'IDENTITY_MISMATCH', workspaceId };
      }
      // Migrations run after unlock and the identity check. A newer database or a failed
      // migration changes nothing and is not used; the workspace state is left as it was.
      const migrated = await runMigrations(database, this.migrations);
      if (migrated.status !== 'ok') {
        key = null;
        this.opened.set(cacheKey, database); // it ran work: lock and keep it, never close it
        this.firstUnlocked ??= workspaceId;
        await database.lock();
        return {
          ok: false,
          reason: migrated.status === 'newer' ? 'DATABASE_NEWER' : 'MIGRATION_FAILED',
          workspaceId,
        };
      }
    } catch (error) {
      await reject();
      if (error instanceof DatabaseError) {
        if (isDefinitive(error.code)) {
          await this.setState(record, 'UNREADABLE');
          return { ok: false, reason: 'UNREADABLE', workspaceId, detail: error.code };
        }
        return { ok: false, reason: 'DATABASE_ERROR', workspaceId, detail: error.code };
      }
      throw error;
    }

    await this.registry.put({ ...record, state: 'ACTIVE', lastUsedAt: this.now() });
    this.active = {
      workspaceId,
      generation: record.generation,
      database,
      handle: database,
      release: () => {
        key = null;
      },
    };
    this.opened.set(cacheKey, database);
    this.firstUnlocked ??= workspaceId;
    return { ok: true, workspaceId, generation: record.generation, database };
  }

  private async doLock(): Promise<void> {
    const current = this.active;
    this.active = null;
    if (current) {
      current.release();
      // Containment: lock (refuse use, drain the queue), never close.
      await current.handle.lock();
    }
  }

  // ---- key loss: explicit new generation ----------------------------------

  private async doNewGeneration(refs: WorkspaceRefs): Promise<NewGenerationResult> {
    const report = await this.reconcileInternal();
    if (report.store !== 'ok') {
      return { ok: false, reason: report.store === 'corrupted' ? 'KEY_STORE_CORRUPTED' : 'KEY_STORE_UNAVAILABLE' };
    }
    const listing = await this.keyStore.list();
    if (listing.status !== 'present') {
      return { ok: false, reason: storeReason(listing) };
    }
    const lookup = await this.lookup(refs, listing.value);
    if (lookup.status === 'store_failure') {
      return { ok: false, reason: storeReason(lookup.failure) };
    }
    if (lookup.matches.length === 0) {
      return { ok: false, reason: 'NO_WORKSPACE' };
    }
    if (lookup.matches.length > 1) {
      return { ok: false, reason: 'MAPPING_CONFLICT' };
    }
    const workspaceId = lookup.matches[0];
    const current = await this.latest(workspaceId);
    if (!current) {
      return { ok: false, reason: 'ORPHAN_MAPPING', workspaceId };
    }

    // Resuming an interrupted new generation.
    if (current.state === 'CREATING' && current.generation > 1 && report.resumable.includes(workspaceId)) {
      const denied = await this.gateCheck(refs, workspaceId, 'new_generation');
      if (denied) {
        return denied;
      }
      const resumed = await this.completeCreation(workspaceId, current.generation, refs, true);
      return resumed.ok
        ? {
            ok: true,
            workspaceId,
            generation: current.generation,
            previousGeneration: current.generation - 1,
            recoveredHistory: false,
          }
        : resumed;
    }

    // Only a workspace whose key is missing may start a new generation.
    if (current.state !== 'LOCKED_KEY_MISSING') {
      return { ok: false, reason: 'NOT_ELIGIBLE', workspaceId };
    }
    if (current.generation >= MAX_GENERATION) {
      return { ok: false, reason: 'GENERATION_LIMIT', workspaceId };
    }
    const denied = await this.gateCheck(refs, workspaceId, 'new_generation');
    if (denied) {
      return denied;
    }
    const generation = current.generation + 1;
    await this.registry.put({
      workspaceId,
      generation,
      state: 'CREATING',
      unsyncedCount: current.unsyncedCount,
      lastUsedAt: this.now(),
    });
    const created = await this.completeCreation(workspaceId, generation, refs, false);
    if (!created.ok) {
      return created;
    }
    return {
      ok: true,
      workspaceId,
      generation,
      previousGeneration: current.generation,
      recoveredHistory: false,
    };
  }
}
