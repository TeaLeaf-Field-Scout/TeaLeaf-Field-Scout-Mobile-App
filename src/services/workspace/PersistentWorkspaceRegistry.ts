import { RegistryUnavailableError } from './ports';
import type { WorkspaceRegistry } from './ports';
import { assertValidRecord, WorkspaceError } from './workspaceTypes';
import type { WorkspaceId, WorkspaceRecord } from './workspaceTypes';

/**
 * Persistent workspace registry (A4'), stored as ONE value in a key-value
 * store (AsyncStorage in the app; a fake in tests).
 *
 * What it holds: only the fields of WorkspaceRecord (random workspace id,
 * generation, state, counters, time). No account or company reference, no key,
 * no name: the record validator has no free-text field.
 *
 * Fail-closed rules:
 * - A value that cannot be parsed, fails validation, holds duplicates, or was
 *   written by a newer format makes EVERY call reject with
 *   RegistryUnavailableError. It is never read as "no workspaces" and is never
 *   overwritten, so a damaged index cannot lead to a replacement workspace.
 * - A write resolves only after the store accepted it. If the store rejects,
 *   the in-memory view is unchanged and the call rejects.
 * - Writes are serialised in call order.
 * - A missing value (first start) is an empty registry.
 */

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export const REGISTRY_STORAGE_KEY = 'tealeaf.workspace.registry';
export const REGISTRY_FORMAT = 1;

type Loaded = { ok: true; rows: Map<string, WorkspaceRecord> } | { ok: false; error: RegistryUnavailableError };

const rowKey = (id: WorkspaceId, generation: number) => `${id}:${generation}`;

function parse(text: string): Loaded {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: new RegistryUnavailableError('UNREADABLE') };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, error: new RegistryUnavailableError('UNREADABLE') };
  }
  const envelope = value as { format?: unknown; records?: unknown };
  if (typeof envelope.format === 'number' && envelope.format > REGISTRY_FORMAT) {
    return { ok: false, error: new RegistryUnavailableError('NEWER_FORMAT') };
  }
  if (envelope.format !== REGISTRY_FORMAT || !Array.isArray(envelope.records)) {
    return { ok: false, error: new RegistryUnavailableError('UNREADABLE') };
  }
  const rows = new Map<string, WorkspaceRecord>();
  try {
    for (const record of envelope.records) {
      assertValidRecord(record);
      const key = rowKey(record.workspaceId, record.generation);
      if (rows.has(key)) {
        return { ok: false, error: new RegistryUnavailableError('UNREADABLE') };
      }
      rows.set(key, { ...record });
    }
  } catch (error) {
    if (error instanceof WorkspaceError) {
      return { ok: false, error: new RegistryUnavailableError('UNREADABLE') };
    }
    throw error;
  }
  return { ok: true, rows };
}

export class PersistentWorkspaceRegistry implements WorkspaceRegistry {
  private loaded: Promise<Loaded> | null = null;
  private writes: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: KeyValueStore,
    private readonly storageKey: string = REGISTRY_STORAGE_KEY,
  ) {}

  private load(): Promise<Loaded> {
    if (!this.loaded) {
      this.loaded = this.store
        .getItem(this.storageKey)
        .then(
          (text): Loaded => (text === null ? { ok: true, rows: new Map() } : parse(text)),
          (): Loaded => ({ ok: false, error: new RegistryUnavailableError('UNREADABLE') }),
        )
        .then(result => {
          if (!result.ok) {
            // A transient read failure may succeed on the next call; a damaged value never will.
            // Either way nothing is cached as "empty": the next call reads again.
            this.loaded = null;
          }
          return result;
        });
    }
    return this.loaded;
  }

  private async rows(): Promise<Map<string, WorkspaceRecord>> {
    const loaded = await this.load();
    if (!loaded.ok) {
      throw loaded.error;
    }
    return loaded.rows;
  }

  async list(): Promise<WorkspaceRecord[]> {
    return [...(await this.rows()).values()].map(r => ({ ...r }));
  }

  async get(workspaceId: WorkspaceId, generation: number): Promise<WorkspaceRecord | undefined> {
    const row = (await this.rows()).get(rowKey(workspaceId, generation));
    return row ? { ...row } : undefined;
  }

  put(record: WorkspaceRecord): Promise<void> {
    assertValidRecord(record);
    return this.write(rows => new Map(rows).set(rowKey(record.workspaceId, record.generation), { ...record }));
  }

  removeCreatingIntent(workspaceId: WorkspaceId, generation: number): Promise<void> {
    return this.write(rows => {
      const key = rowKey(workspaceId, generation);
      if (rows.get(key)?.state !== 'CREATING') {
        throw new WorkspaceError('INVALID_RECORD', 'Only a CREATING intent can be removed.');
      }
      return new Map([...rows].filter(([k]) => k !== key));
    });
  }

  /** Builds the next view from the current one, persists it, and only then makes it the current view. */
  private write(change: (rows: Map<string, WorkspaceRecord>) => Map<string, WorkspaceRecord>): Promise<void> {
    const next = this.writes.then(async () => {
      const current = await this.rows();
      const copy = change(current);
      const text = JSON.stringify({ format: REGISTRY_FORMAT, records: [...copy.values()] });
      try {
        await this.store.setItem(this.storageKey, text);
      } catch {
        throw new RegistryUnavailableError('WRITE_FAILED');
      }
      current.clear();
      copy.forEach((v, k) => current.set(k, v));
    });
    this.writes = next.catch(() => undefined);
    return next;
  }
}
