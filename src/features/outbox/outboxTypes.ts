import type { DatabaseTransaction } from '../../services/storage/LocalDatabase';

/**
 * The outbox model (slice O1): one entry per submitted observation, with one operation row per server step.
 *
 * - An entry belongs to ONE signed-in user (`ownerUser`, the session subject) and ONE scope (estate and division). Every
 *   repository method takes an `OwnerScope` as its first, required argument: there is no unscoped read or write.
 * - There is no separate offline state. "Offline" is derived: an entry with a `nextAttemptAt` in the future is waiting.
 * - A failed entry cannot go back to a draft (v1): it is retried or discarded.
 */

export const OUTBOX_STATES = [
  'queued',
  'creating',
  'created',
  'uploading',
  'uploaded',
  'finalizing',
  'finalized',
  'done',
  'paused_signin',
  'paused_revoked',
  'paused_scope',
  'needs_attention',
  'conflict',
] as const;
export type OutboxState = (typeof OUTBOX_STATES)[number];

export const PAUSED_STATES = ['paused_signin', 'paused_revoked', 'paused_scope'] as const;
export type PausedState = (typeof PAUSED_STATES)[number];

/** The states an entry returns to after a pause, a retry or a conflict: no step is running. */
export const RESUME_STATES = ['queued', 'created', 'uploaded'] as const;
export type ResumeState = (typeof RESUME_STATES)[number];

/** A step is running (a request may be in flight). Such an entry is never discarded. */
export const IN_FLIGHT_STATES = ['creating', 'uploading', 'finalizing'] as const;

export const OUTBOX_STEPS = ['create', 'upload', 'finalize'] as const;
export type OutboxStep = (typeof OUTBOX_STEPS)[number];
export type OperationStatus = 'pending' | 'sending' | 'done';

/** Who owns an entry and where it may be sent. All three fields are required for every call. */
export interface OwnerScope {
  readonly owner: string;
  readonly estateId: string;
  readonly divisionId: string;
}

export interface OutboxEntry {
  readonly id: string;
  readonly ownerUser: string;
  readonly estateId: string;
  readonly divisionId: string;
  /** The server path id of the pending submission. */
  readonly clientId: string;
  readonly clientImageId: string;
  readonly photoId: string;
  readonly draftOriginId: string | null;
  readonly state: OutboxState;
  /** Only while the state is `paused_*`: the state the entry returns to when the pause ends. */
  readonly pauseReason: ResumeState | null;
  readonly attemptsTotal: number;
  readonly nextAttemptAt: number | null;
  readonly lastFailureClass: string | null;
  readonly lastFailureCode: string | null;
  readonly lastHttpStatus: number | null;
  readonly observationId: string | null;
  readonly revisionId: string | null;
  readonly imageIds: readonly string[] | null;
  readonly finalizedAt: number | null;
  readonly generation: number | null;
  readonly manifestVersion: number | null;
  readonly submissionVersion: number | null;
  readonly serverExpiresAt: number | null;
  readonly restartAllowed: boolean | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface OutboxOperation {
  readonly entryId: string;
  readonly step: OutboxStep;
  readonly idempotencyKey: string;
  /** The exact JSON that is sent, once saved. Null until then (and for the upload, whose body is the photo file). */
  readonly bodyJson: string | null;
  readonly bodySha256: string | null;
  readonly status: OperationStatus;
  readonly attempts: number;
  readonly updatedAt: number;
}

/** What the caller chooses for a new entry. Owner and scope come from the `OwnerScope`, never from here. */
export interface NewEntry {
  readonly id: string;
  readonly clientId: string;
  readonly clientImageId: string;
  readonly photoId: string;
  readonly draftOriginId: string | null;
  readonly createdAt: number;
}

export interface NewOperation {
  readonly step: OutboxStep;
  readonly idempotencyKey: string;
  readonly bodyJson: string | null;
  readonly bodySha256: string | null;
}

/** Entry columns that may change without a state change, or together with one. */
export interface EntryPatch {
  /** Only a manual retry resets the count (slice O3). */
  attemptsTotal?: number;
  nextAttemptAt?: number | null;
  lastFailureClass?: string | null;
  lastFailureCode?: string | null;
  lastHttpStatus?: number | null;
  observationId?: string | null;
  revisionId?: string | null;
  imageIds?: readonly string[] | null;
  finalizedAt?: number | null;
  generation?: number | null;
  manifestVersion?: number | null;
  submissionVersion?: number | null;
  serverExpiresAt?: number | null;
  restartAllowed?: boolean | null;
}

export interface EntryChange {
  /** The new state; omit to change only the patch fields. */
  readonly to?: OutboxState;
  /** Required when `to` is a paused state: the state to return to. */
  readonly resumeTo?: ResumeState;
  /** Compare-and-set: refuse (`stale`) unless the entry is in this state now. This is how a runner stays single-flight. */
  readonly expectedFrom?: OutboxState;
  readonly patch?: EntryPatch;
  readonly now: number;
}

export type OperationResult =
  /** The server accepted this step. */
  | { readonly kind: 'done' }
  /** Not done and not refused: the next send uses the SAME key and the SAME saved body. */
  | { readonly kind: 'retry' }
  /** A definite refusal: a fresh key and a rebuilt body next time (the server keeps the failed key reserved). */
  | { readonly kind: 'rotate'; readonly idempotencyKey: string; /** Keep the saved body and hash (a body that cannot be rebuilt: create, upload). */ readonly keepBody?: boolean };

/** Runs inside the same database transaction as the entry insert (slice O4: photo hand-off and draft removal). */
export type EnqueueHook = (tx: DatabaseTransaction) => Promise<void>;

export type OutboxFailure = 'unavailable' | 'storageFull' | 'failed';

export type OutboxOutcome<T> =
  | { readonly status: 'ok'; readonly value: T }
  /** No such entry for this owner. An entry of another owner is reported exactly like a missing one. */
  | { readonly status: 'not_found' }
  /** The entry is this owner's but belongs to another estate or division: the runner maps it to `paused_scope`. */
  | { readonly status: 'scope_mismatch' }
  | { readonly status: 'invalid_scope' }
  | { readonly status: 'illegal_transition'; readonly from: OutboxState; readonly to: OutboxState }
  /** `expectedFrom` or the operation status did not match: someone else moved it first. */
  | { readonly status: 'stale'; readonly actual: string }
  /** A step is running: the entry cannot be discarded now. */
  | { readonly status: 'busy' }
  | { readonly status: 'cap_reached'; readonly max: number }
  | { readonly status: 'invalid_input' }
  | { readonly status: OutboxFailure };

export interface EntryList {
  /** Entries of this owner in this scope, oldest first. */
  readonly entries: readonly OutboxEntry[];
  /** Ids of this owner's entries that belong to another estate or division (the runner pauses them as `paused_scope`). */
  readonly outOfScopeIds: readonly string[];
  /** The same entries, in full: the runner needs each one's own estate and division to pause it (slice O3). Still only this owner's. */
  readonly outOfScope: readonly OutboxEntry[];
}

export interface UnsentCount {
  readonly inScope: number;
  readonly outOfScope: number;
}

/**
 * The owner-scoped outbox store. Every method takes an `OwnerScope` first and never returns another owner's data.
 * Nothing throws to the caller; a failure is an outcome. No SQL, path or value is put in an outcome.
 */
export interface OutboxRepository {
  /** Inserts the entry (state `queued`) with its three operations, and runs `hook` in the SAME transaction. All or nothing. */
  enqueue(
    scope: OwnerScope,
    entry: NewEntry,
    operations: readonly NewOperation[],
    hook?: EnqueueHook,
  ): Promise<OutboxOutcome<OutboxEntry>>;
  getEntry(scope: OwnerScope, entryId: string): Promise<OutboxOutcome<OutboxEntry>>;
  listEntries(scope: OwnerScope): Promise<OutboxOutcome<EntryList>>;
  getOperations(scope: OwnerScope, entryId: string): Promise<OutboxOutcome<readonly OutboxOperation[]>>;
  /** Moves the entry to another state (only along the transition table) and/or changes its patch fields. */
  updateEntry(scope: OwnerScope, entryId: string, change: EntryChange): Promise<OutboxOutcome<OutboxEntry>>;
  /**
   * Write-ahead save, BEFORE a send: marks the step `sending`, counts the attempt, and fixes the bytes. When the step already
   * has a saved body that body is kept and returned (a retry sends exactly the same bytes); `fill` is used only when none is saved.
   */
  beginSend(
    scope: OwnerScope,
    entryId: string,
    step: OutboxStep,
    fill: { readonly bodyJson: string | null; readonly bodySha256: string | null } | null,
    now: number,
  ): Promise<OutboxOutcome<OutboxOperation>>;
  /** Records what the answer meant for a step that is `sending`. */
  recordResult(scope: OwnerScope, entryId: string, step: OutboxStep, result: OperationResult, now: number): Promise<OutboxOutcome<OutboxOperation>>;
  /** Unaccepted entries (every state before `finalized`) of this owner: the cap and the sign-out dialog read it. */
  countUnsent(scope: OwnerScope): Promise<OutboxOutcome<UnsentCount>>;
  /** `finalized` to `done`. */
  markDone(scope: OwnerScope, entryId: string, now: number): Promise<OutboxOutcome<OutboxEntry>>;
  /** Deletes the entry and its operations. Only by an explicit, confirmed action; never while a step is running. */
  discard(scope: OwnerScope, entryId: string, confirmation: { readonly confirmed: true }): Promise<OutboxOutcome<null>>;
}

/** The public method names, in one list so a test can prove that none of them reads without an `OwnerScope`. */
export const OUTBOX_REPOSITORY_METHODS = [
  'enqueue',
  'getEntry',
  'listEntries',
  'getOperations',
  'updateEntry',
  'beginSend',
  'recordResult',
  'countUnsent',
  'markDone',
  'discard',
] as const;
