import * as Keychain from 'react-native-keychain';
import { DatabaseError } from '../storage/databaseErrors';
import { DatabaseKey } from '../storage/databaseKey';
import type {
  KeyStore,
  StoreError,
  StoreListing,
  StoreOutcome,
  WriteOutcome,
} from './ports';
import {
  assertValidRef,
  assertWorkspaceId,
  keyServiceFor,
  KEY_SERVICE_PREFIX,
  metaServiceFor,
  parseService,
} from './workspaceTypes';
import type { WorkspaceId, WorkspaceRefs } from './workspaceTypes';

/**
 * KeyStore backed by react-native-keychain 11.0.0 (Android Keystore + DataStore).
 *
 * Behaviour verified in M2-0 and the A2′ planning probes, and relied on here:
 * - a missing item is `false` (not an error);
 * - a corrupted store throws for EVERY read and write (CorruptionException,
 *   "Unable to parse preferences proto") because all items share one file;
 * - `setGenericPassword` silently overwrites, so every write checks first;
 * - `getAllGenericPasswordServices` lists service names without values;
 * - items are stored with the default security level (SECURE_SOFTWARE on the
 *   emulator); no access control, no biometrics.
 *
 * Rules enforced here: no delete, no overwrite, no logging, no driver text in
 * results. Service names contain only the random workspace id and generation.
 * The mapping item stores the account reference as `username` and the company
 * reference as `password`, so both are encrypted at rest by the Keystore.
 */

const KEY_USERNAME = 'key';

function classify(error: unknown): StoreError {
  const e = error as { name?: unknown; message?: unknown } | null;
  const name = typeof e?.name === 'string' ? e.name : '';
  const message = typeof e?.message === 'string' ? e.message : '';
  if (/CorruptionException/i.test(name) || /CorruptionException|Unable to parse preferences proto/i.test(message)) {
    return { status: 'corrupted', reason: 'STORE_CORRUPTED' };
  }
  return { status: 'unavailable', reason: 'STORE_ERROR' };
}

type Credentials = { username: string; password: string };

export class KeychainKeyStore implements KeyStore {
  // All store operations run one at a time (the check-then-write below is not atomic).
  private queue: Promise<unknown> = Promise.resolve();

  private enqueue<R>(task: () => Promise<R>): Promise<R> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async readRaw(service: string): Promise<StoreOutcome<Credentials>> {
    try {
      const result = await Keychain.getGenericPassword({ service });
      if (result === false || result === null || result === undefined) {
        return { status: 'missing' };
      }
      if (typeof result.username !== 'string' || typeof result.password !== 'string') {
        return { status: 'corrupted', reason: 'VALUE_INVALID' };
      }
      return { status: 'present', value: { username: result.username, password: result.password } };
    } catch (error) {
      return classify(error);
    }
  }

  private async exists(service: string): Promise<StoreOutcome<boolean>> {
    try {
      return { status: 'present', value: (await Keychain.hasGenericPassword({ service })) === true };
    } catch (error) {
      return classify(error);
    }
  }

  /** Writes only if the item does not exist, then reads it back to confirm. */
  private async writeOnce(service: string, username: string, password: string): Promise<WriteOutcome> {
    const present = await this.exists(service);
    if (present.status === 'missing') {
      return { status: 'unavailable', reason: 'STORE_ERROR' };
    }
    if (present.status !== 'present') {
      return present;
    }
    if (present.value) {
      return { status: 'exists' };
    }
    try {
      const stored = await Keychain.setGenericPassword(username, password, { service });
      if (stored === false || stored === undefined || stored === null) {
        return { status: 'unavailable', reason: 'STORE_ERROR' };
      }
    } catch (error) {
      return classify(error);
    }
    const back = await this.readRaw(service);
    if (back.status === 'present') {
      return back.value.username === username && back.value.password === password
        ? { status: 'written' }
        : { status: 'corrupted', reason: 'VALUE_INVALID' };
    }
    if (back.status === 'missing') {
      return { status: 'unavailable', reason: 'STORE_ERROR' };
    }
    return back;
  }

  readKey(workspaceId: WorkspaceId, generation: number): Promise<StoreOutcome<DatabaseKey>> {
    const service = keyServiceFor(workspaceId, generation);
    return this.enqueue(async () => {
      const raw = await this.readRaw(service);
      if (raw.status !== 'present') {
        return raw;
      }
      try {
        return { status: 'present', value: DatabaseKey.fromHex(raw.value.password) } as const;
      } catch (error) {
        if (error instanceof DatabaseError) {
          return { status: 'corrupted', reason: 'VALUE_INVALID' } as const;
        }
        throw error;
      }
    });
  }

  hasKey(workspaceId: WorkspaceId, generation: number): Promise<StoreOutcome<true>> {
    const service = keyServiceFor(workspaceId, generation);
    return this.enqueue(async () => {
      const present = await this.exists(service);
      if (present.status !== 'present') {
        return present.status === 'missing' ? ({ status: 'unavailable', reason: 'STORE_ERROR' } as const) : present;
      }
      return present.value ? ({ status: 'present', value: true } as const) : ({ status: 'missing' } as const);
    });
  }

  writeKey(workspaceId: WorkspaceId, generation: number, key: DatabaseKey): Promise<WriteOutcome> {
    const service = keyServiceFor(workspaceId, generation);
    return this.enqueue(() => this.writeOnce(service, KEY_USERNAME, key.exposeHex()));
  }

  readMeta(workspaceId: WorkspaceId): Promise<StoreOutcome<WorkspaceRefs>> {
    const service = metaServiceFor(workspaceId);
    return this.enqueue(async () => {
      const raw = await this.readRaw(service);
      if (raw.status !== 'present') {
        return raw;
      }
      try {
        assertValidRef(raw.value.username, 'account');
        assertValidRef(raw.value.password, 'company');
      } catch {
        return { status: 'corrupted', reason: 'VALUE_INVALID' } as const;
      }
      return {
        status: 'present',
        value: { accountRef: raw.value.username, companyRef: raw.value.password },
      } as const;
    });
  }

  async writeMeta(workspaceId: WorkspaceId, refs: WorkspaceRefs): Promise<WriteOutcome> {
    assertWorkspaceId(workspaceId);
    assertValidRef(refs.accountRef, 'account');
    assertValidRef(refs.companyRef, 'company');
    const service = metaServiceFor(workspaceId);
    return this.enqueue(() => this.writeOnce(service, refs.accountRef, refs.companyRef));
  }

  list(): Promise<StoreOutcome<StoreListing>> {
    return this.enqueue(async () => {
      let services: unknown;
      try {
        services = await Keychain.getAllGenericPasswordServices();
      } catch (error) {
        return classify(error);
      }
      if (!Array.isArray(services)) {
        return { status: 'unavailable', reason: 'STORE_ERROR' } as const;
      }
      const listing: StoreListing = { metaIds: [], keys: [], unrecognised: 0 };
      for (const service of services) {
        if (typeof service !== 'string' || !service.startsWith(KEY_SERVICE_PREFIX)) {
          continue; // not ours (never touched)
        }
        const parsed = parseService(service);
        if (!parsed) {
          listing.unrecognised += 1;
        } else if (parsed.kind === 'meta') {
          listing.metaIds.push(parsed.workspaceId);
        } else {
          listing.keys.push({ workspaceId: parsed.workspaceId, generation: parsed.generation });
        }
      }
      return { status: 'present', value: listing } as const;
    });
  }
}
