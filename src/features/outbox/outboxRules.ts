import { IN_FLIGHT_STATES, OUTBOX_STATES, OUTBOX_STEPS, PAUSED_STATES, RESUME_STATES } from './outboxTypes';
import type {
  EntryChange,
  NewEntry,
  NewOperation,
  OperationResult,
  OutboxEntry,
  OutboxOperation,
  OutboxOutcome,
  OutboxState,
  OwnerScope,
  PausedState,
  ResumeState,
} from './outboxTypes';

/**
 * The pure rules of the outbox, shared by the SQL repository and the in-memory fake so that both give the same answers.
 * Nothing here touches a database, a file or the network.
 */

const REST: readonly OutboxState[] = RESUME_STATES;
const PAUSED: readonly OutboxState[] = PAUSED_STATES;

/**
 * Allowed transitions. Any state not listed as a key has none. `done` is final.
 *
 * - A step that fails with a retryable answer goes back to the rest state before it (creating -> queued, uploading -> created,
 *   finalizing -> uploaded) and waits for `nextAttemptAt`.
 * - A pause can start anywhere before `finalized`; the entry names the rest state it returns to (`resumeTo`).
 * - `needs_attention` and `conflict` leave only by an explicit retry (to a rest state) or, for a conflict that the receipt settled,
 *   to `finalized`. There is NO way back to a draft.
 */
export const OUTBOX_TRANSITIONS: Readonly<Record<OutboxState, readonly OutboxState[]>> = {
  queued: ['creating', ...PAUSED, 'needs_attention'],
  creating: ['created', 'queued', 'conflict', 'needs_attention', ...PAUSED],
  created: ['uploading', 'conflict', 'needs_attention', ...PAUSED],
  uploading: ['uploaded', 'created', 'conflict', 'needs_attention', ...PAUSED],
  uploaded: ['finalizing', 'conflict', 'needs_attention', ...PAUSED],
  finalizing: ['finalized', 'uploaded', 'conflict', 'needs_attention', ...PAUSED],
  finalized: ['done'],
  done: [],
  paused_signin: [...REST, 'paused_revoked', 'paused_scope', 'needs_attention'],
  paused_revoked: [...REST, 'paused_signin', 'paused_scope', 'needs_attention'],
  paused_scope: [...REST, 'paused_signin', 'paused_revoked', 'needs_attention'],
  needs_attention: [...REST],
  conflict: [...REST, 'finalized', 'needs_attention'],
};

export const canTransition = (from: OutboxState, to: OutboxState): boolean => OUTBOX_TRANSITIONS[from].includes(to);
export const isPaused = (state: OutboxState): state is PausedState => PAUSED.includes(state);
export const isInFlight = (state: OutboxState): boolean => (IN_FLIGHT_STATES as readonly string[]).includes(state);
export const isResumeState = (value: unknown): value is ResumeState => (RESUME_STATES as readonly unknown[]).includes(value);
export const isOutboxState = (value: unknown): value is OutboxState => (OUTBOX_STATES as readonly unknown[]).includes(value);

/** "Not yet accepted by the server": every state before `finalized`. */
export const isUnsent = (state: OutboxState): boolean => state !== 'finalized' && state !== 'done';

export const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** A scope is usable only when the owner, the estate and the division are all present. */
export const isValidScope = (scope: unknown): scope is OwnerScope => {
  const s = scope as Partial<OwnerScope> | null | undefined;
  return !!s && nonEmpty(s.owner) && nonEmpty(s.estateId) && nonEmpty(s.divisionId);
};

export const inScope = (entry: Pick<OutboxEntry, 'estateId' | 'divisionId'>, scope: OwnerScope): boolean =>
  entry.estateId === scope.estateId && entry.divisionId === scope.divisionId;

/** The entry after `change`, or why the change is refused. The input is never modified. */
export function applyEntryChange(entry: OutboxEntry, change: EntryChange): OutboxOutcome<OutboxEntry> {
  if (change.expectedFrom !== undefined && change.expectedFrom !== entry.state) {
    return { status: 'stale', actual: entry.state };
  }
  const defined = Object.fromEntries(Object.entries(change.patch ?? {}).filter(([, value]) => value !== undefined));
  let next: OutboxEntry = { ...entry, ...defined, updatedAt: change.now } as OutboxEntry;
  const to = change.to;
  if (to !== undefined) {
    if (!canTransition(entry.state, to)) {
      return { status: 'illegal_transition', from: entry.state, to };
    }
    if (isPaused(to)) {
      if (!isResumeState(change.resumeTo)) {
        return { status: 'illegal_transition', from: entry.state, to };
      }
      next = { ...next, state: to, pauseReason: change.resumeTo };
    } else {
      next = { ...next, state: to, pauseReason: null };
    }
  } else if (change.resumeTo !== undefined) {
    return { status: 'invalid_input' };
  }
  return { status: 'ok', value: next };
}

const SHA256 = /^[0-9a-f]{64}$/;

/** Validates what `enqueue` is given: three distinct steps, a key for each, well-formed ids and hashes. */
export function enqueueInputProblem(entry: NewEntry, operations: readonly NewOperation[]): boolean {
  if (![entry.id, entry.clientId, entry.clientImageId, entry.photoId].every(nonEmpty)) return true;
  if (!Number.isFinite(entry.createdAt)) return true;
  if (entry.draftOriginId !== null && !nonEmpty(entry.draftOriginId)) return true;
  if (operations.length !== OUTBOX_STEPS.length) return true;
  const steps = new Set(operations.map(o => o.step));
  if (steps.size !== OUTBOX_STEPS.length || !OUTBOX_STEPS.every(step => steps.has(step))) return true;
  return operations.some(o => !nonEmpty(o.idempotencyKey) || (o.bodySha256 !== null && !SHA256.test(o.bodySha256)));
}

export const newEntryRow = (scope: OwnerScope, entry: NewEntry): OutboxEntry => ({
  id: entry.id,
  ownerUser: scope.owner,
  estateId: scope.estateId,
  divisionId: scope.divisionId,
  clientId: entry.clientId,
  clientImageId: entry.clientImageId,
  photoId: entry.photoId,
  draftOriginId: entry.draftOriginId,
  state: 'queued',
  pauseReason: null,
  attemptsTotal: 0,
  nextAttemptAt: null,
  lastFailureClass: null,
  lastFailureCode: null,
  lastHttpStatus: null,
  observationId: null,
  revisionId: null,
  imageIds: null,
  finalizedAt: null,
  generation: null,
  manifestVersion: null,
  submissionVersion: null,
  serverExpiresAt: null,
  restartAllowed: null,
  createdAt: entry.createdAt,
  updatedAt: entry.createdAt,
});

export const newOperationRow = (entryId: string, operation: NewOperation, now: number): OutboxOperation => ({
  entryId,
  step: operation.step,
  idempotencyKey: operation.idempotencyKey,
  bodyJson: operation.bodyJson,
  bodySha256: operation.bodySha256,
  status: 'pending',
  attempts: 0,
  updatedAt: now,
});

/**
 * The operation as it is saved before a send. A saved body is NEVER replaced (a retry sends the same bytes); `fill` is used
 * only when nothing is saved yet. A step that is already `sending` or `done` is refused (single flight).
 */
export function applyBeginSend(
  operation: OutboxOperation,
  fill: { bodyJson: string | null; bodySha256: string | null } | null,
  now: number,
): OutboxOutcome<OutboxOperation> {
  if (operation.status !== 'pending') {
    return { status: 'stale', actual: operation.status };
  }
  if (fill?.bodySha256 != null && !SHA256.test(fill.bodySha256)) {
    return { status: 'invalid_input' };
  }
  const keep = operation.bodyJson !== null || operation.bodySha256 !== null;
  return {
    status: 'ok',
    value: {
      ...operation,
      bodyJson: keep ? operation.bodyJson : (fill?.bodyJson ?? null),
      bodySha256: keep ? operation.bodySha256 : (fill?.bodySha256 ?? null),
      status: 'sending',
      attempts: operation.attempts + 1,
      updatedAt: now,
    },
  };
}

export function applyResult(operation: OutboxOperation, result: OperationResult, now: number): OutboxOutcome<OutboxOperation> {
  if (operation.status !== 'sending') {
    return { status: 'stale', actual: operation.status };
  }
  switch (result.kind) {
    case 'done':
      return { status: 'ok', value: { ...operation, status: 'done', updatedAt: now } };
    case 'retry':
      return { status: 'ok', value: { ...operation, status: 'pending', updatedAt: now } };
    case 'rotate':
      if (!nonEmpty(result.idempotencyKey) || result.idempotencyKey === operation.idempotencyKey) {
        return { status: 'invalid_input' };
      }
      return {
        status: 'ok',
        value: {
          ...operation,
          idempotencyKey: result.idempotencyKey,
          bodyJson: result.keepBody ? operation.bodyJson : null,
          bodySha256: result.keepBody ? operation.bodySha256 : null,
          status: 'pending',
          updatedAt: now,
        },
      };
    default:
      return { status: 'invalid_input' };
  }
}
