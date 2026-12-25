import type { CreatedState, PendingOperation, UploadedState } from '../../services/api/captureService';
import type { FinalizedState } from '../../services/api/finalizeAnswer';
import { createInMemoryOperationStore } from '../../services/api/operationStore';
import type { FinalizeOperation, OperationStep, OperationStore, SendRecord, StepResult } from '../../services/api/operationStore';
import { OUTBOX_MAX_ATTEMPTS } from './outboxConfig';
import type { EntryPatch, OperationResult, OutboxEntry, OutboxOperation, OutboxRepository, OutboxStep, OwnerScope } from './outboxTypes';
import { sha256Hex } from './sha256';

/**
 * The persistent operation store of the outbox (slice O3): the `OperationStore` of the capture service, on top of the owner-scoped
 * outbox repository.
 *
 * - READS ARE SYNCHRONOUS, from a write-through CACHE that `load()` fills at startup (entries and operations of the signed-in owner
 *   and scope) and `refresh()` re-reads for one entry. What the service asks for (the create operation, the receipt facts, the keys,
 *   the finalized result) is DERIVED from the persisted rows, so it survives a restart.
 * - WRITES go through the repository. The synchronous setters (`setCreated`, `setUploaded`, `setFinalized`) queue their write on one
 *   serial chain; `beforeSend` and `afterResponse` first wait for that chain, so the order on disk is the order of the calls.
 * - WRITE-AHEAD: `beforeSend` saves the step as `sending` (the key, the body and its SHA-256 are fixed on the row) BEFORE the
 *   service makes the request. A saved body is never replaced: if the body about to be sent, or its hash, differs from the saved
 *   one, or the key differs, the entry goes to `needs_attention` and `beforeSend` rejects, so the changed body is never sent
 *   under the same key. A retry therefore always sends the persisted key and the persisted bytes.
 * - `afterResponse` saves what the answer meant. A definite client error rotates the key (the existing rotate rule); the saved body
 *   is kept for create and upload (it cannot be rebuilt) and cleared for finalize (rebuilt from the receipt facts).
 * - The total attempt count is the cap of the outbox: `beforeSend` refuses the 9th send and moves the entry to `needs_attention`.
 * - Anything the store does not know (a client id that is not an outbox entry) is delegated to an in-memory store, so the service
 *   works as before for it. Nothing is persisted for it.
 *
 * Nothing here logs, and no token, URL or file content passes through it.
 */
export type StoreRejection = 'body_changed' | 'attempt_cap' | 'busy' | 'unavailable' | 'write_failed';

export class OutboxStoreRejected extends Error {
  readonly reason: StoreRejection;
  constructor(reason: StoreRejection) {
    super('The outbox store refused the step.');
    this.name = 'OutboxStoreRejected';
    this.reason = reason;
    Object.setPrototypeOf(this, OutboxStoreRejected.prototype);
  }
}

export interface SqlOperationStoreDeps {
  repo: OutboxRepository;
  /** The owner and scope of the signed-in session, or null. Every repository call uses it. */
  getScope: () => OwnerScope | null;
  now: () => number;
  uuid: () => string;
  /** The `file://` uri of a photo (by id), or null when it cannot be found. The photo store itself arrives with slice O4. */
  resolvePhotoUri: (photoId: string) => string | null;
  /** Called with the entries just read (load and refresh), so an asynchronous lookup (the photo files, slice O4) can fill what `resolvePhotoUri` answers. */
  preload?: (entries: readonly OutboxEntry[]) => Promise<void>;
}

export type LoadResult = { status: 'ok'; entries: number; outOfScopeIds: readonly string[] } | { status: 'unavailable' | 'failed' };

export interface SqlOperationStore extends OperationStore {
  /** Fills the cache from the repository (startup, or a new session). */
  load(): Promise<LoadResult>;
  /** Re-reads one entry and its operations from the repository. */
  refresh(entryId: string): Promise<boolean>;
  /** The cached entries (a snapshot, oldest first). */
  entries(): readonly OutboxEntry[];
  operationsOf(entryId: string): readonly OutboxOperation[];
  /** The key the service uses for this entry (the capture session id the draft had, else the entry id). */
  sessionKeyOf(entry: OutboxEntry): string;
  /** Waits for every queued write; rejects with the first failure. */
  flush(): Promise<void>;
}

interface Slot {
  entry: OutboxEntry;
  ops: Map<OutboxStep, OutboxOperation>;
  createdMem?: CreatedState;
  uploadedMem?: UploadedState;
  finalizedMem?: FinalizedState;
  finalizeFop?: FinalizeOperation;
}

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

export function createSqlOperationStore(deps: SqlOperationStoreDeps): SqlOperationStore {
  const { repo } = deps;
  const fallback = createInMemoryOperationStore();
  let slots = new Map<string, Slot>();

  let tail: Promise<void> = Promise.resolve();
  let pending: OutboxStoreRejected | null = null;

  function queue(work: () => Promise<void>): void {
    tail = tail.then(work).catch((error: unknown) => {
      pending = pending ?? (error instanceof OutboxStoreRejected ? error : new OutboxStoreRejected('write_failed'));
    });
  }
  async function flush(): Promise<void> {
    await tail;
    if (pending) {
      const error = pending;
      pending = null;
      throw error;
    }
  }

  const sessionKeyOf = (entry: OutboxEntry) => entry.draftOriginId ?? entry.id;
  const all = () => [...slots.values()];
  const byClient = (clientId: string) => all().find(slot => slot.entry.clientId === clientId);
  const bySession = (sessionId: string) => all().find(slot => sessionKeyOf(slot.entry) === sessionId);

  async function readSlot(scope: OwnerScope, entryId: string, previous?: Slot): Promise<Slot | null> {
    const entry = await repo.getEntry(scope, entryId);
    if (entry.status !== 'ok') return null;
    const operations = await repo.getOperations(scope, entryId);
    if (operations.status !== 'ok') return null;
    return { ...(previous ?? {}), entry: entry.value, ops: new Map(operations.value.map(o => [o.step, o])) };
  }

  async function load(): Promise<LoadResult> {
    const scope = deps.getScope();
    if (!scope) {
      slots = new Map();
      return { status: 'unavailable' };
    }
    const list = await repo.listEntries(scope);
    if (list.status !== 'ok') return { status: list.status === 'unavailable' ? 'unavailable' : 'failed' };
    const next = new Map<string, Slot>();
    for (const entry of list.value.entries) {
      const slot = await readSlot(scope, entry.id);
      if (!slot) return { status: 'failed' };
      next.set(entry.id, slot);
    }
    await deps.preload?.([...next.values()].map(slot => slot.entry)).catch(() => undefined);
    slots = next;
    return { status: 'ok', entries: next.size, outOfScopeIds: list.value.outOfScopeIds };
  }

  async function refresh(entryId: string): Promise<boolean> {
    await flush().catch(() => undefined);
    const scope = deps.getScope();
    if (!scope) return false;
    const slot = await readSlot(scope, entryId, slots.get(entryId));
    if (!slot) {
      slots.delete(entryId);
      return false;
    }
    await deps.preload?.([slot.entry]).catch(() => undefined);
    slots.set(entryId, slot);
    return true;
  }

  function patchEntry(slot: Slot, patch: EntryPatch): void {
    queue(async () => {
      const scope = deps.getScope();
      if (!scope) throw new OutboxStoreRejected('unavailable');
      const result = await repo.updateEntry(scope, slot.entry.id, { patch, now: deps.now() });
      if (result.status !== 'ok') throw new OutboxStoreRejected('write_failed');
      slot.entry = result.value;
    });
  }

  async function toNeedsAttention(slot: Slot, scope: OwnerScope, patch: EntryPatch): Promise<void> {
    const result = await repo.updateEntry(scope, slot.entry.id, { to: 'needs_attention', patch, now: deps.now() });
    if (result.status === 'ok') slot.entry = result.value;
  }

  // ---- derived views of the persisted rows ----------------------------------------------------------------------------------

  function pendingOperation(slot: Slot): PendingOperation | undefined {
    const create = slot.ops.get('create');
    if (!create) return undefined;
    let body: PendingOperation['body'] = null;
    let photo: PendingOperation['photo'] = null;
    if (create.bodyJson !== null) {
      try {
        const parsed = JSON.parse(create.bodyJson) as NonNullable<PendingOperation['body']>;
        body = parsed;
        const image = (parsed as { images?: Array<{ sizeBytes?: number; sha256?: string }> }).images?.[0];
        if (image && typeof image.sizeBytes === 'number' && typeof image.sha256 === 'string') {
          photo = { uri: deps.resolvePhotoUri(slot.entry.photoId) ?? '', sizeBytes: image.sizeBytes, sha256: image.sha256 };
        }
      } catch {
        body = null;
      }
    }
    return { sessionId: sessionKeyOf(slot.entry), clientId: slot.entry.clientId, clientImageId: slot.entry.clientImageId, idempotencyKey: create.idempotencyKey, body, photo };
  }

  const hasFacts = (e: OutboxEntry) => e.generation !== null && e.manifestVersion !== null && e.submissionVersion !== null;

  function createdOf(slot: Slot): CreatedState | undefined {
    if (slot.createdMem) return slot.createdMem;
    const e = slot.entry;
    if (slot.ops.get('create')?.status !== 'done' || !hasFacts(e)) return undefined;
    return {
      clientId: e.clientId,
      clientImageId: e.clientImageId,
      generation: e.generation as number,
      manifestVersion: e.manifestVersion as number,
      submissionVersion: e.submissionVersion as number,
      expiresAt: iso(e.serverExpiresAt),
      state: 'evidence_pending',
      images: [{ clientImageId: e.clientImageId, status: 'declared', imageId: null }],
    };
  }

  function uploadedOf(slot: Slot): UploadedState | undefined {
    if (slot.uploadedMem) return slot.uploadedMem;
    const e = slot.entry;
    if (slot.ops.get('upload')?.status !== 'done' || !hasFacts(e)) return undefined;
    return {
      clientId: e.clientId,
      clientImageId: e.clientImageId,
      generation: e.generation as number,
      manifestVersion: e.manifestVersion as number,
      submissionVersion: e.submissionVersion as number,
      state: 'evidence_pending',
      images: [{ clientImageId: e.clientImageId, status: 'validated', imageId: null }],
      readyToFinalize: slot.ops.get('finalize')?.status !== 'done',
    };
  }

  function finalizedOf(slot: Slot): FinalizedState | undefined {
    if (slot.finalizedMem) return slot.finalizedMem;
    const e = slot.entry;
    if (e.observationId === null || e.revisionId === null || e.imageIds === null || e.imageIds.length === 0) return undefined;
    return {
      clientId: e.clientId,
      state: 'finalized',
      observationId: e.observationId,
      revisionId: e.revisionId,
      revisionNumber: null,
      submittedAt: iso(e.finalizedAt),
      images: e.imageIds.map(imageId => ({ clientImageId: e.clientImageId, imageId })),
      source: 'receipt',
    };
  }

  // ---- write-ahead and result hooks -----------------------------------------------------------------------------------------

  async function beforeSend(step: OperationStep, record: SendRecord): Promise<void> {
    await flush();
    const slot = byClient(record.clientId);
    if (!slot) return fallback.beforeSend(step, record);
    const scope = deps.getScope();
    if (!scope) throw new OutboxStoreRejected('unavailable');
    const op = slot.ops.get(step);
    if (!op) throw new OutboxStoreRejected('write_failed');

    if (slot.entry.attemptsTotal >= OUTBOX_MAX_ATTEMPTS) {
      await toNeedsAttention(slot, scope, {});
      throw new OutboxStoreRejected('attempt_cap');
    }

    let changed = record.idempotencyKey !== op.idempotencyKey;
    if (step === 'upload') {
      // The upload body is the photo file: its SHA-256 is the saved hash.
      changed = changed || (op.bodySha256 !== null && record.bodySha256 !== null && record.bodySha256 !== op.bodySha256);
    } else if (op.bodyJson !== null) {
      changed = changed || record.bodyJson !== op.bodyJson || (op.bodySha256 !== null && sha256Hex(op.bodyJson) !== op.bodySha256);
    }
    if (changed) {
      // Never send a changed body (or another key) under the saved key: the entry stops and waits for a person.
      await toNeedsAttention(slot, scope, { lastFailureClass: 'local', lastFailureCode: 'hash_changed' });
      throw new OutboxStoreRejected('body_changed');
    }

    const fill = step !== 'upload' && op.bodyJson === null && record.bodyJson !== null ? { bodyJson: record.bodyJson, bodySha256: sha256Hex(record.bodyJson) } : null;
    const begun = await repo.beginSend(scope, slot.entry.id, step, fill, deps.now());
    if (begun.status === 'stale') throw new OutboxStoreRejected('busy');
    if (begun.status !== 'ok') throw new OutboxStoreRejected(begun.status === 'unavailable' ? 'unavailable' : 'write_failed');
    slot.ops.set(step, begun.value);
    slot.entry = { ...slot.entry, attemptsTotal: slot.entry.attemptsTotal + 1 };
  }

  async function afterResponse(step: OperationStep, clientId: string, result: StepResult): Promise<void> {
    await flush();
    const slot = byClient(clientId);
    if (!slot) return fallback.afterResponse(step, clientId, result);
    const scope = deps.getScope();
    if (!scope) throw new OutboxStoreRejected('unavailable');
    const op = slot.ops.get(step);
    if (!op || op.status !== 'sending') return;
    const mapped: OperationResult =
      result === 'rotate' ? { kind: 'rotate', idempotencyKey: deps.uuid(), keepBody: step !== 'finalize' } : result === 'done' ? { kind: 'done' } : { kind: 'retry' };
    const saved = await repo.recordResult(scope, slot.entry.id, step, mapped, deps.now());
    if (saved.status !== 'ok') throw new OutboxStoreRejected(saved.status === 'unavailable' ? 'unavailable' : 'write_failed');
    slot.ops.set(step, saved.value);
    if (result === 'rotate' && step === 'finalize') slot.finalizeFop = undefined;
  }

  // ---- the OperationStore interface -----------------------------------------------------------------------------------------

  const store: SqlOperationStore = {
    getOperation: sessionId => {
      const slot = bySession(sessionId);
      return slot ? pendingOperation(slot) : fallback.getOperation(sessionId);
    },
    setOperation: operation => {
      // An entry's create operation lives in its persisted rows; only a session unknown to the outbox is kept (in memory).
      if (!bySession(operation.sessionId)) fallback.setOperation(operation);
    },

    getCreated: clientId => {
      const slot = byClient(clientId);
      return slot ? createdOf(slot) : fallback.getCreated(clientId);
    },
    setCreated: state => {
      const slot = byClient(state.clientId);
      if (!slot) return fallback.setCreated(state);
      slot.createdMem = state;
      patchEntry(slot, {
        generation: state.generation,
        manifestVersion: state.manifestVersion,
        submissionVersion: state.submissionVersion,
        serverExpiresAt: state.expiresAt === null ? null : Date.parse(state.expiresAt) || null,
      });
    },

    getUploadKey: name => {
      const owner = all().find(slot => name.startsWith(`${slot.entry.clientId}|`));
      return owner ? owner.ops.get('upload')?.idempotencyKey : fallback.getUploadKey(name);
    },
    setUploadKey: (name, key) => {
      // The key of an entry's upload is fixed on its persisted row (and rotated by `afterResponse`); the service's own value is ignored.
      if (!all().some(slot => name.startsWith(`${slot.entry.clientId}|`))) fallback.setUploadKey(name, key);
    },

    getUploaded: clientId => {
      const slot = byClient(clientId);
      return slot ? uploadedOf(slot) : fallback.getUploaded(clientId);
    },
    setUploaded: state => {
      const slot = byClient(state.clientId);
      if (!slot) return fallback.setUploaded(state);
      slot.uploadedMem = state;
      patchEntry(slot, { generation: state.generation, manifestVersion: state.manifestVersion, submissionVersion: state.submissionVersion });
    },

    getFinalizeOperation: clientId => {
      const slot = byClient(clientId);
      if (!slot) return fallback.getFinalizeOperation(clientId);
      const op = slot.ops.get('finalize');
      if (op && op.bodyJson !== null) {
        try {
          return { key: op.idempotencyKey, body: JSON.parse(op.bodyJson) as FinalizeOperation['body'] };
        } catch {
          return undefined;
        }
      }
      return slot.finalizeFop;
    },
    setFinalizeOperation: (clientId, operation) => {
      const slot = byClient(clientId);
      if (!slot) return fallback.setFinalizeOperation(clientId, operation);
      // Adopt the key the row already holds: nothing has been sent under it yet.
      slot.finalizeFop = { key: slot.ops.get('finalize')?.idempotencyKey ?? operation.key, body: operation.body };
    },
    deleteFinalizeOperation: clientId => {
      const slot = byClient(clientId);
      if (!slot) return fallback.deleteFinalizeOperation(clientId);
      slot.finalizeFop = undefined;
    },

    getFinalized: clientId => {
      const slot = byClient(clientId);
      return slot ? finalizedOf(slot) : fallback.getFinalized(clientId);
    },
    setFinalized: state => {
      const slot = byClient(state.clientId);
      if (!slot) return fallback.setFinalized(state);
      slot.finalizedMem = state;
      patchEntry(slot, {
        observationId: state.observationId,
        revisionId: state.revisionId,
        imageIds: state.images.map(image => image.imageId),
        finalizedAt: (state.submittedAt !== null ? Date.parse(state.submittedAt) : NaN) || deps.now(),
      });
    },

    beforeSend,
    afterResponse,
    clear: () => {
      slots = new Map();
      fallback.clear();
    },

    load,
    refresh,
    entries: () => all().map(slot => slot.entry),
    operationsOf: entryId => [...(slots.get(entryId)?.ops.values() ?? [])],
    sessionKeyOf,
    flush,
  };
  return store;
}
