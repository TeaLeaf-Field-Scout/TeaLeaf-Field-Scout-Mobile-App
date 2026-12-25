import { DatabaseError } from '../../services/storage/databaseErrors';
import type { DatabaseResult, DatabaseRow, DatabaseTransaction, DatabaseValue, LocalDatabase } from '../../services/storage/LocalDatabase';
import { OUTBOX_MAX_UNSENT_ENTRIES } from './outboxConfig';
import {
  applyBeginSend,
  applyEntryChange,
  applyResult,
  enqueueInputProblem,
  inScope,
  isInFlight,
  isOutboxState,
  isResumeState,
  isValidScope,
  newEntryRow,
  newOperationRow,
  nonEmpty,
} from './outboxRules';
import type {
  EntryList,
  NewEntry,
  NewOperation,
  OperationStatus,
  OutboxEntry,
  OutboxFailure,
  OutboxOperation,
  OutboxOutcome,
  OutboxRepository,
  OutboxStep,
  OwnerScope,
} from './outboxTypes';
import { OUTBOX_STEPS } from './outboxTypes';

/**
 * The outbox on the encrypted workspace database (slice O1). It only uses `execute` and `transaction`; it never opens, closes
 * or re-opens anything. The database is looked up on every call: a locked or missing one answers `unavailable` and nothing
 * happens. Every query filters on `owner_user`; an entry that exists for the owner in another estate or division is reported
 * as `scope_mismatch`, an entry of another owner as `not_found`. Nothing is thrown to the caller.
 */
const SQLITE_FULL = 13;

type Exec = { execute(statement: string, params?: DatabaseValue[]): Promise<DatabaseResult> };

function classify(error: unknown): OutboxFailure {
  if (error instanceof DatabaseError) {
    if (error.code === 'NOT_OPEN' || error.code === 'LOCKED' || error.code === 'KEY_UNAVAILABLE') return 'unavailable';
    if (error.sqliteCode !== undefined && error.sqliteCode % 256 === SQLITE_FULL) return 'storageFull';
  }
  return 'failed';
}

const text = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const numOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

function entryFromRow(row: DatabaseRow): OutboxEntry | null {
  if (!isOutboxState(row.state)) return null;
  let imageIds: string[] | null = null;
  if (row.image_ids_json !== null && row.image_ids_json !== undefined) {
    try {
      const parsed: unknown = JSON.parse(String(row.image_ids_json));
      if (!Array.isArray(parsed) || !parsed.every(item => typeof item === 'string')) return null;
      imageIds = parsed;
    } catch {
      return null;
    }
  }
  const pause = text(row.pause_reason);
  if (pause !== null && !isResumeState(pause)) return null;
  return {
    id: String(row.id),
    ownerUser: String(row.owner_user),
    estateId: String(row.estate_id),
    divisionId: String(row.division_id),
    clientId: String(row.client_id),
    clientImageId: String(row.client_image_id),
    photoId: String(row.photo_id),
    draftOriginId: text(row.draft_origin_id),
    state: row.state,
    pauseReason: pause,
    attemptsTotal: Number(row.attempts_total),
    nextAttemptAt: numOrNull(row.next_attempt_at),
    lastFailureClass: text(row.last_failure_class),
    lastFailureCode: text(row.last_failure_code),
    lastHttpStatus: numOrNull(row.last_http_status),
    observationId: text(row.observation_id),
    revisionId: text(row.revision_id),
    imageIds,
    finalizedAt: numOrNull(row.finalized_at),
    generation: numOrNull(row.generation),
    manifestVersion: numOrNull(row.manifest_version),
    submissionVersion: numOrNull(row.submission_version),
    serverExpiresAt: numOrNull(row.server_expires_at),
    restartAllowed: row.restart_allowed === null || row.restart_allowed === undefined ? null : Number(row.restart_allowed) === 1,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function operationFromRow(row: DatabaseRow): OutboxOperation | null {
  if (!(OUTBOX_STEPS as readonly unknown[]).includes(row.step)) return null;
  if (row.status !== 'pending' && row.status !== 'sending' && row.status !== 'done') return null;
  return {
    entryId: String(row.entry_id),
    step: row.step as OutboxStep,
    idempotencyKey: String(row.idempotency_key),
    bodyJson: text(row.body_json),
    bodySha256: text(row.body_sha256),
    status: row.status as OperationStatus,
    attempts: Number(row.attempts),
    updatedAt: Number(row.updated_at),
  };
}

const ENTRY_INSERT =
  'INSERT INTO outbox_entry(id, owner_user, estate_id, division_id, client_id, client_image_id, photo_id, draft_origin_id, state, pause_reason, attempts_total, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
const OPERATION_INSERT =
  'INSERT INTO outbox_operation(entry_id, step, idempotency_key, body_json, body_sha256, status, attempts, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
const ENTRY_UPDATE =
  'UPDATE outbox_entry SET state = ?, pause_reason = ?, attempts_total = ?, next_attempt_at = ?, last_failure_class = ?, last_failure_code = ?, last_http_status = ?, observation_id = ?, revision_id = ?, image_ids_json = ?, finalized_at = ?, generation = ?, manifest_version = ?, submission_version = ?, server_expires_at = ?, restart_allowed = ?, updated_at = ? WHERE id = ? AND owner_user = ?';
const OPERATION_UPDATE =
  'UPDATE outbox_operation SET idempotency_key = ?, body_json = ?, body_sha256 = ?, status = ?, attempts = ?, updated_at = ? WHERE entry_id = ? AND step = ?';

const entryUpdateParams = (e: OutboxEntry): DatabaseValue[] => [
  e.state,
  e.pauseReason,
  e.attemptsTotal,
  e.nextAttemptAt,
  e.lastFailureClass,
  e.lastFailureCode,
  e.lastHttpStatus,
  e.observationId,
  e.revisionId,
  e.imageIds === null ? null : JSON.stringify(e.imageIds),
  e.finalizedAt,
  e.generation,
  e.manifestVersion,
  e.submissionVersion,
  e.serverExpiresAt,
  e.restartAllowed === null ? null : e.restartAllowed ? 1 : 0,
  e.updatedAt,
  e.id,
  e.ownerUser,
];

const operationUpdateParams = (o: OutboxOperation): DatabaseValue[] => [o.idempotencyKey, o.bodyJson, o.bodySha256, o.status, o.attempts, o.updatedAt, o.entryId, o.step];

/** The entry of this owner, with the scope check. A row that cannot be read is `failed`, never guessed. */
async function loadEntry(exec: Exec, scope: OwnerScope, entryId: string): Promise<OutboxOutcome<OutboxEntry>> {
  if (!nonEmpty(entryId)) return { status: 'not_found' };
  const result = await exec.execute('SELECT * FROM outbox_entry WHERE id = ? AND owner_user = ?', [entryId, scope.owner]);
  if (result.rows.length === 0) return { status: 'not_found' };
  const entry = entryFromRow(result.rows[0]);
  if (!entry) return { status: 'failed' };
  return inScope(entry, scope) ? { status: 'ok', value: entry } : { status: 'scope_mismatch' };
}

async function loadOperation(exec: Exec, entryId: string, step: OutboxStep): Promise<OutboxOperation | null> {
  const result = await exec.execute('SELECT * FROM outbox_operation WHERE entry_id = ? AND step = ?', [entryId, step]);
  return result.rows.length === 0 ? null : operationFromRow(result.rows[0]);
}

const UNSENT_SQL = "state NOT IN ('finalized', 'done')";

export function createSqlOutboxRepository(getDatabase: () => LocalDatabase | null): OutboxRepository {
  /** Runs `work` in one transaction; every failure becomes an outcome. Non-ok outcomes written inside change nothing. */
  async function inTransaction<T>(scope: OwnerScope, work: (tx: DatabaseTransaction) => Promise<OutboxOutcome<T>>): Promise<OutboxOutcome<T>> {
    if (!isValidScope(scope)) return { status: 'invalid_scope' };
    const db = getDatabase();
    if (!db) return { status: 'unavailable' };
    try {
      return await db.transaction(work);
    } catch (error) {
      return { status: classify(error) };
    }
  }

  async function read<T>(scope: OwnerScope, work: (db: Exec) => Promise<OutboxOutcome<T>>): Promise<OutboxOutcome<T>> {
    if (!isValidScope(scope)) return { status: 'invalid_scope' };
    const db = getDatabase();
    if (!db) return { status: 'unavailable' };
    try {
      return await work(db);
    } catch (error) {
      return { status: classify(error) };
    }
  }

  async function countUnsentIn(exec: Exec, scope: OwnerScope): Promise<{ inScope: number; outOfScope: number }> {
    const result = await exec.execute(
      `SELECT COALESCE(SUM(CASE WHEN estate_id = ? AND division_id = ? THEN 1 ELSE 0 END), 0) AS in_scope, COALESCE(SUM(CASE WHEN estate_id = ? AND division_id = ? THEN 0 ELSE 1 END), 0) AS out_scope FROM outbox_entry WHERE owner_user = ? AND ${UNSENT_SQL}`,
      [scope.estateId, scope.divisionId, scope.estateId, scope.divisionId, scope.owner],
    );
    const row = result.rows[0];
    return { inScope: Number(row?.in_scope ?? 0), outOfScope: Number(row?.out_scope ?? 0) };
  }

  const repository: OutboxRepository = {
    enqueue: (scope, entry: NewEntry, operations: readonly NewOperation[], hook) =>
      inTransaction<OutboxEntry>(scope, async tx => {
        if (enqueueInputProblem(entry, operations)) return { status: 'invalid_input' };
        const counts = await countUnsentIn(tx, scope);
        if (counts.inScope + counts.outOfScope >= OUTBOX_MAX_UNSENT_ENTRIES) {
          return { status: 'cap_reached', max: OUTBOX_MAX_UNSENT_ENTRIES };
        }
        const row = newEntryRow(scope, entry);
        await tx.execute(ENTRY_INSERT, [row.id, row.ownerUser, row.estateId, row.divisionId, row.clientId, row.clientImageId, row.photoId, row.draftOriginId, row.state, row.pauseReason, row.attemptsTotal, row.createdAt, row.updatedAt]);
        for (const operation of operations) {
          const o = newOperationRow(row.id, operation, entry.createdAt);
          await tx.execute(OPERATION_INSERT, [o.entryId, o.step, o.idempotencyKey, o.bodyJson, o.bodySha256, o.status, o.attempts, o.updatedAt]);
        }
        // The hook shares this transaction: if it throws, the entry and its operations roll back with it.
        if (hook) await hook(tx);
        return { status: 'ok', value: row };
      }),

    getEntry: (scope, entryId) => read(scope, db => loadEntry(db, scope, entryId)),

    listEntries: (scope): Promise<OutboxOutcome<EntryList>> =>
      read<EntryList>(scope, async db => {
        const result = await db.execute('SELECT * FROM outbox_entry WHERE owner_user = ? ORDER BY created_at, id', [scope.owner]);
        const entries: OutboxEntry[] = [];
        const outOfScope: OutboxEntry[] = [];
        for (const row of result.rows) {
          const entry = entryFromRow(row);
          if (!entry) return { status: 'failed' };
          if (inScope(entry, scope)) entries.push(entry);
          else outOfScope.push(entry);
        }
        return { status: 'ok', value: { entries, outOfScopeIds: outOfScope.map(e => e.id), outOfScope } };
      }),

    getOperations: (scope, entryId) =>
      read(scope, async db => {
        const entry = await loadEntry(db, scope, entryId);
        if (entry.status !== 'ok') return entry;
        const result = await db.execute('SELECT * FROM outbox_operation WHERE entry_id = ? ORDER BY step', [entryId]);
        const operations: OutboxOperation[] = [];
        for (const row of result.rows) {
          const operation = operationFromRow(row);
          if (!operation) return { status: 'failed' };
          operations.push(operation);
        }
        return { status: 'ok', value: operations };
      }),

    updateEntry: (scope, entryId, change) =>
      inTransaction<OutboxEntry>(scope, async tx => {
        const loaded = await loadEntry(tx, scope, entryId);
        if (loaded.status !== 'ok') return loaded;
        const next = applyEntryChange(loaded.value, change);
        if (next.status !== 'ok') return next;
        await tx.execute(ENTRY_UPDATE, entryUpdateParams(next.value));
        return next;
      }),

    beginSend: (scope, entryId, step, fill, now) =>
      inTransaction<OutboxOperation>(scope, async tx => {
        const loaded = await loadEntry(tx, scope, entryId);
        if (loaded.status !== 'ok') return loaded;
        const operation = await loadOperation(tx, entryId, step);
        if (!operation) return { status: 'not_found' };
        const next = applyBeginSend(operation, fill, now);
        if (next.status !== 'ok') return next;
        await tx.execute(OPERATION_UPDATE, operationUpdateParams(next.value));
        await tx.execute('UPDATE outbox_entry SET attempts_total = attempts_total + 1, updated_at = ? WHERE id = ? AND owner_user = ?', [now, entryId, scope.owner]);
        return next;
      }),

    recordResult: (scope, entryId, step, result, now) =>
      inTransaction<OutboxOperation>(scope, async tx => {
        const loaded = await loadEntry(tx, scope, entryId);
        if (loaded.status !== 'ok') return loaded;
        const operation = await loadOperation(tx, entryId, step);
        if (!operation) return { status: 'not_found' };
        const next = applyResult(operation, result, now);
        if (next.status !== 'ok') return next;
        await tx.execute(OPERATION_UPDATE, operationUpdateParams(next.value));
        return next;
      }),

    countUnsent: (scope) => read(scope, async db => ({ status: 'ok', value: await countUnsentIn(db, scope) })),

    markDone: (scope, entryId, now) => repository.updateEntry(scope, entryId, { to: 'done', expectedFrom: 'finalized', now }),

    discard: (scope, entryId, confirmation) =>
      inTransaction<null>(scope, async tx => {
        if (confirmation?.confirmed !== true) return { status: 'invalid_input' };
        const loaded = await loadEntry(tx, scope, entryId);
        if (loaded.status !== 'ok') return loaded;
        if (isInFlight(loaded.value.state)) return { status: 'busy' };
        await tx.execute('DELETE FROM outbox_operation WHERE entry_id = ?', [entryId]);
        await tx.execute('DELETE FROM outbox_entry WHERE id = ? AND owner_user = ?', [entryId, scope.owner]);
        return { status: 'ok', value: null };
      }),
  };
  return repository;
}
