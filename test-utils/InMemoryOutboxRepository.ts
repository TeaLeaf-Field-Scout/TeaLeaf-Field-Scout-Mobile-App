import { OUTBOX_MAX_UNSENT_ENTRIES } from '../src/features/outbox/outboxConfig';
import {
  applyBeginSend,
  applyEntryChange,
  applyResult,
  enqueueInputProblem,
  inScope,
  isInFlight,
  isUnsent,
  isValidScope,
  newEntryRow,
  newOperationRow,
  nonEmpty,
} from '../src/features/outbox/outboxRules';
import type { OutboxEntry, OutboxOperation, OutboxOutcome, OutboxRepository, OutboxStep } from '../src/features/outbox/outboxTypes';
import type { DatabaseTransaction } from '../src/services/storage/LocalDatabase';

/**
 * In-memory OutboxRepository for TESTS ONLY. It gives the same answers as the SQL one (both use `outboxRules`), including the
 * owner and scope rules. `enqueue` snapshots its state and restores it when the hook throws, like a rolled-back transaction.
 * The hook gets a no-op transaction: the fake has no SQL.
 */
const NOOP_TX: DatabaseTransaction = { execute: async () => ({ rows: [], rowsAffected: 0 }) };

export function createInMemoryOutboxRepository(): OutboxRepository & { snapshot(): { entries: number; operations: number } } {
  let entries = new Map<string, OutboxEntry>();
  let operations = new Map<string, OutboxOperation>(); // key: `${entryId}|${step}`
  const opKey = (entryId: string, step: OutboxStep) => `${entryId}|${step}`;

  const find = (scope: Parameters<OutboxRepository['getEntry']>[0], entryId: string): OutboxOutcome<OutboxEntry> => {
    const entry = nonEmpty(entryId) ? entries.get(entryId) : undefined;
    if (!entry || entry.ownerUser !== scope.owner) return { status: 'not_found' };
    return inScope(entry, scope) ? { status: 'ok', value: entry } : { status: 'scope_mismatch' };
  };
  const guard = <T>(scope: unknown, work: () => OutboxOutcome<T> | Promise<OutboxOutcome<T>>): Promise<OutboxOutcome<T>> =>
    Promise.resolve(isValidScope(scope) ? work() : { status: 'invalid_scope' as const });

  const countUnsent = (scope: { owner: string; estateId: string; divisionId: string }) => {
    let inside = 0;
    let outside = 0;
    for (const entry of entries.values()) {
      if (entry.ownerUser !== scope.owner || !isUnsent(entry.state)) continue;
      if (inScope(entry, scope)) inside += 1;
      else outside += 1;
    }
    return { inScope: inside, outOfScope: outside };
  };

  const repository: OutboxRepository = {
    enqueue: (scope, entry, ops, hook) =>
      guard<OutboxEntry>(scope, async () => {
        if (enqueueInputProblem(entry, ops)) return { status: 'invalid_input' as const };
        const counts = countUnsent(scope);
        if (counts.inScope + counts.outOfScope >= OUTBOX_MAX_UNSENT_ENTRIES) return { status: 'cap_reached' as const, max: OUTBOX_MAX_UNSENT_ENTRIES };
        if (entries.has(entry.id) || [...entries.values()].some(e => e.clientId === entry.clientId)) return { status: 'failed' as const };
        const savedEntries = new Map(entries);
        const savedOperations = new Map(operations);
        try {
          const row = newEntryRow(scope, entry);
          entries.set(row.id, row);
          for (const operation of ops) operations.set(opKey(row.id, operation.step), newOperationRow(row.id, operation, entry.createdAt));
          if (hook) await hook(NOOP_TX);
          return { status: 'ok' as const, value: row };
        } catch {
          entries = savedEntries;
          operations = savedOperations;
          return { status: 'failed' as const };
        }
      }),
    getEntry: (scope, entryId) => guard(scope, () => find(scope, entryId)),
    listEntries: scope =>
      guard(scope, () => {
        const mine = [...entries.values()].filter(e => e.ownerUser === scope.owner).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
        const outOfScope = mine.filter(e => !inScope(e, scope));
        return { status: 'ok' as const, value: { entries: mine.filter(e => inScope(e, scope)), outOfScopeIds: outOfScope.map(e => e.id), outOfScope } };
      }),
    getOperations: (scope, entryId) =>
      guard(scope, () => {
        const found = find(scope, entryId);
        if (found.status !== 'ok') return found;
        return { status: 'ok' as const, value: (['create', 'finalize', 'upload'] as const).map(step => operations.get(opKey(entryId, step))).filter((o): o is OutboxOperation => !!o) };
      }),
    updateEntry: (scope, entryId, change) =>
      guard(scope, () => {
        const found = find(scope, entryId);
        if (found.status !== 'ok') return found;
        const next = applyEntryChange(found.value, change);
        if (next.status === 'ok') entries.set(entryId, next.value);
        return next;
      }),
    beginSend: (scope, entryId, step, fill, now) =>
      guard(scope, () => {
        const found = find(scope, entryId);
        if (found.status !== 'ok') return found;
        const operation = operations.get(opKey(entryId, step));
        if (!operation) return { status: 'not_found' as const };
        const next = applyBeginSend(operation, fill, now);
        if (next.status !== 'ok') return next;
        operations.set(opKey(entryId, step), next.value);
        entries.set(entryId, { ...found.value, attemptsTotal: found.value.attemptsTotal + 1, updatedAt: now });
        return next;
      }),
    recordResult: (scope, entryId, step, result, now) =>
      guard(scope, () => {
        const found = find(scope, entryId);
        if (found.status !== 'ok') return found;
        const operation = operations.get(opKey(entryId, step));
        if (!operation) return { status: 'not_found' as const };
        const next = applyResult(operation, result, now);
        if (next.status === 'ok') operations.set(opKey(entryId, step), next.value);
        return next;
      }),
    countUnsent: scope => guard(scope, () => ({ status: 'ok' as const, value: countUnsent(scope) })),
    markDone: (scope, entryId, now) => repository.updateEntry(scope, entryId, { to: 'done', expectedFrom: 'finalized', now }),
    discard: (scope, entryId, confirmation) =>
      guard(scope, () => {
        if (confirmation?.confirmed !== true) return { status: 'invalid_input' as const };
        const found = find(scope, entryId);
        if (found.status !== 'ok') return found;
        if (isInFlight(found.value.state)) return { status: 'busy' as const };
        for (const step of ['create', 'upload', 'finalize'] as const) operations.delete(opKey(entryId, step));
        entries.delete(entryId);
        return { status: 'ok' as const, value: null };
      }),
  };
  return Object.assign(repository, { snapshot: () => ({ entries: entries.size, operations: operations.size }) });
}
