import type { FinalizedState } from './finalizeAnswer';
import type { CreatedState, PendingOperation, UploadedState } from './captureService';

/**
 * The operation-store seam of the capture service (slice O2).
 *
 * Everything the service remembers between its steps (the create operation of a session, what the create and the upload
 * answered, the upload and finalize idempotency keys, the finalized result) goes through this interface, so the in-memory
 * default can later be replaced by one that persists (slice O3) without touching the service logic. The default keeps exactly
 * the behaviour of the six `Map`s it replaced.
 *
 * DESIGN FOR THE PERSISTENT IMPLEMENTATION (O3)
 * - The reads and writes below are SYNCHRONOUS on purpose: the screens and the chain runner read `progress()`, `finalizedFor()` and
 *   `hasCreated()` synchronously. A persistent store keeps a write-through cache of the rows of the signed-in owner and loads it
 *   (receipt-first, from the persisted entry) before the runner starts; the cache is what these methods read and write.
 * - The two ASYNC hooks are where durability happens:
 *   `beforeSend` is called, and awaited, before EVERY request of a step. It receives the exact key, body and hash that are about
 *   to be sent. A persistent store saves them first (write-ahead) and refuses (rejects) if another send of the same step is already
 *   in flight (single flight per entry); on a retry it must hand back the same saved bytes, which the service then sends.
 *   `afterResponse` is called, and awaited, after every answer, with what it meant for the step.
 * - The in-memory default does nothing in the hooks.
 * - Nothing here logs, and no token, URL or file content passes through it.
 */

export type OperationStep = 'create' | 'upload' | 'finalize';

/** What an answer meant for a step. `rotate`: a definite refusal, so the next send uses a fresh key and a rebuilt body. */
export type StepResult = 'done' | 'retry' | 'rotate';

/** The bytes about to be sent. The upload has no JSON body (the photo file is the body); its hash is the photo SHA-256. */
export interface SendRecord {
  readonly clientId: string;
  readonly idempotencyKey: string;
  readonly bodyJson: string | null;
  readonly bodySha256: string | null;
}

/** The finalize operation kept for one client id: its key and the exact body that is re-sent on a retry. */
export interface FinalizeOperation {
  key: string;
  body: { generation: number; manifestVersion: number; submissionVersion: number };
}

export interface OperationStore {
  /** The create operation of a capture session. */
  getOperation(sessionId: string): PendingOperation | undefined;
  setOperation(operation: PendingOperation): void;

  getCreated(clientId: string): CreatedState | undefined;
  setCreated(state: CreatedState): void;

  /** The upload idempotency key of one (clientId, clientImageId, generation, manifestVersion) name. */
  getUploadKey(name: string): string | undefined;
  setUploadKey(name: string, key: string): void;

  getUploaded(clientId: string): UploadedState | undefined;
  setUploaded(state: UploadedState): void;

  getFinalizeOperation(clientId: string): FinalizeOperation | undefined;
  setFinalizeOperation(clientId: string, operation: FinalizeOperation): void;
  deleteFinalizeOperation(clientId: string): void;

  getFinalized(clientId: string): FinalizedState | undefined;
  setFinalized(state: FinalizedState): void;

  /** Write-ahead hook: awaited before every request of a step. Rejects when the save fails or the step is already sending. */
  beforeSend(step: OperationStep, record: SendRecord): Promise<void>;
  /** Result hook: awaited after every answer of a step. */
  afterResponse(step: OperationStep, clientId: string, result: StepResult): Promise<void>;

  /** Forgets everything (tests, sign-out). */
  clear(): void;
}

/** The default store: plain `Map`s, lost when the app closes, exactly as before the seam existed. */
export function createInMemoryOperationStore(): OperationStore {
  const operations = new Map<string, PendingOperation>();
  const created = new Map<string, CreatedState>();
  const uploadKeys = new Map<string, string>();
  const uploaded = new Map<string, UploadedState>();
  const finalizeOps = new Map<string, FinalizeOperation>();
  const finalized = new Map<string, FinalizedState>();
  return {
    getOperation: sessionId => operations.get(sessionId),
    setOperation: operation => {
      operations.set(operation.sessionId, operation);
    },
    getCreated: clientId => created.get(clientId),
    setCreated: state => {
      created.set(state.clientId, state);
    },
    getUploadKey: name => uploadKeys.get(name),
    setUploadKey: (name, key) => {
      uploadKeys.set(name, key);
    },
    getUploaded: clientId => uploaded.get(clientId),
    setUploaded: state => {
      uploaded.set(state.clientId, state);
    },
    getFinalizeOperation: clientId => finalizeOps.get(clientId),
    setFinalizeOperation: (clientId, operation) => {
      finalizeOps.set(clientId, operation);
    },
    deleteFinalizeOperation: clientId => {
      finalizeOps.delete(clientId);
    },
    getFinalized: clientId => finalized.get(clientId),
    setFinalized: state => {
      finalized.set(state.clientId, state);
    },
    beforeSend: async () => undefined,
    afterResponse: async () => undefined,
    clear: () => {
      operations.clear();
      created.clear();
      uploadKeys.clear();
      uploaded.clear();
      finalizeOps.clear();
      finalized.clear();
    },
  };
}
