import type { DatabaseKey } from '../storage/databaseKey';
import type { WorkspaceId, WorkspaceRecord, WorkspaceRefs } from './workspaceTypes';

/**
 * Ports of the workspace layer. Everything here is an interface so that the
 * policy in WorkspaceManager can be tested without a device.
 */

// ---------------------------------------------------------------------------
// Key store
// ---------------------------------------------------------------------------

/**
 * The four outcomes of reading the key store (M2-0, T8/T9). They are never
 * collapsed into one:
 * - present: the value was read and is valid;
 * - missing: there is no such item (Keychain returned `false`);
 * - corrupted: the store is unparseable (CorruptionException, affects every
 *   item) or the stored value fails validation;
 * - unavailable: any other failure (treated as transient; default for unknown errors).
 * `corrupted` and `unavailable` carry only a reason code, never driver text.
 */
export type StoreOutcome<T> =
  | { status: 'present'; value: T }
  | { status: 'missing' }
  | { status: 'corrupted'; reason: 'STORE_CORRUPTED' | 'VALUE_INVALID' }
  | { status: 'unavailable'; reason: 'STORE_ERROR' };

export type StoreFailure = Exclude<StoreOutcome<never>, { status: 'present' }>;

/** A failure that is not simply "no such item": the store or a value is unusable. */
export type StoreError = Exclude<StoreFailure, { status: 'missing' }>;

/** Write outcome. `exists` means the item was NOT touched (no silent overwrite). */
export type WriteOutcome =
  | { status: 'written' }
  | { status: 'exists' }
  | { status: 'corrupted'; reason: 'STORE_CORRUPTED' | 'VALUE_INVALID' }
  | { status: 'unavailable'; reason: 'STORE_ERROR' };

export interface StoreListing {
  /** Workspaces that have a meta (mapping) item. */
  metaIds: WorkspaceId[];
  /** Key items found, per workspace and generation. */
  keys: { workspaceId: WorkspaceId; generation: number }[];
  /** Items whose service name starts with this app's prefix but is not recognised (never touched). */
  unrecognised: number;
}

/**
 * Secure storage for database keys and the per-workspace mapping.
 *
 * There is NO delete and NO overwrite: `write*` refuses when the item exists.
 * Service names contain only the random workspace id and the generation.
 */
export interface KeyStore {
  readKey(workspaceId: WorkspaceId, generation: number): Promise<StoreOutcome<DatabaseKey>>;
  /** Existence check that does not return the key. */
  hasKey(workspaceId: WorkspaceId, generation: number): Promise<StoreOutcome<true>>;
  writeKey(workspaceId: WorkspaceId, generation: number, key: DatabaseKey): Promise<WriteOutcome>;
  readMeta(workspaceId: WorkspaceId): Promise<StoreOutcome<WorkspaceRefs>>;
  writeMeta(workspaceId: WorkspaceId, refs: WorkspaceRefs): Promise<WriteOutcome>;
  list(): Promise<StoreOutcome<StoreListing>>;
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/**
 * Index of workspaces. In A2′ only a NON-PERSISTENT in-memory implementation
 * exists (test-utils). The persistent registry belongs to A4′; until then
 * nothing here survives an application restart.
 */
export interface WorkspaceRegistry {
  list(): WorkspaceRecord[];
  get(workspaceId: WorkspaceId, generation: number): WorkspaceRecord | undefined;
  /** Validated insert or update. */
  put(record: WorkspaceRecord): void;
  /**
   * The only removal: an intent row whose state is CREATING. Throws for any
   * other state. Used only when nothing at all exists for the intent.
   */
  removeCreatingIntent(workspaceId: WorkspaceId, generation: number): void;
}

// ---------------------------------------------------------------------------
// Offline access gate
// ---------------------------------------------------------------------------

export type GatePurpose = 'create' | 'unlock' | 'new_generation';

export interface GateRequest extends WorkspaceRefs {
  /** null while a workspace is being created. */
  workspaceId: WorkspaceId | null;
  purpose: GatePurpose;
}

/**
 * `reason` values are local technical categories, not backend vocabulary.
 * NO_POLICY means no authorisation policy exists yet and is never persisted
 * as a workspace state.
 */
export type GateDecision =
  | { allowed: true }
  | { allowed: false; reason: 'NO_POLICY' | 'EXPIRED' | 'REVOKED' };

/**
 * Evaluated BEFORE any database key is read. No real policy is approved yet.
 */
export interface OfflineAccessGate {
  check(request: GateRequest): Promise<GateDecision>;
}

/** The default gate: nothing is allowed until a real, approved policy replaces it. */
export class DenyAllGate implements OfflineAccessGate {
  check(): Promise<GateDecision> {
    return Promise.resolve({ allowed: false, reason: 'NO_POLICY' });
  }
}
