// Native Keychain replaced by a recording fake (same as draftsMigration.test.ts).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

declare const __dirname: string; // Node built-in; `@types/node` is not a project dependency

import {
  OUTBOX_DONE_RETENTION_MS,
  OUTBOX_MAX_AGE_NOT_CREATED_MS,
  OUTBOX_MAX_ATTEMPTS,
  OUTBOX_MAX_UNSENT_ENTRIES,
} from '../src/features/outbox/outboxConfig';
import { canTransition, OUTBOX_TRANSITIONS } from '../src/features/outbox/outboxRules';
import { getOutboxRepository, isOutboxAvailable, setOutboxRepository, unavailableOutboxRepository } from '../src/features/outbox/outboxStoreHolder';
import { createSqlOutboxRepository } from '../src/features/outbox/sqlOutboxRepository';
import { OUTBOX_REPOSITORY_METHODS, OUTBOX_STATES, PAUSED_STATES } from '../src/features/outbox/outboxTypes';
import type { NewEntry, NewOperation, OutboxRepository, OwnerScope } from '../src/features/outbox/outboxTypes';
import { assertMigrationList, migrationFingerprint, migrationStatementProblem, PRODUCTION_MIGRATIONS, runMigrations } from '../src/services/storage/migrations';
import { MIGRATION_001_DRAFTS_AND_PHOTOS } from '../src/services/storage/schema/migration001';
import { MIGRATION_002_OUTBOX } from '../src/services/storage/schema/migration002';
import type { LocalDatabase } from '../src/services/storage/LocalDatabase';
import { realDatabase } from '../test-utils/draftDbKit';
import type { FaultyDatabase } from '../test-utils/draftDbKit';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { createInMemoryOutboxRepository } from '../test-utils/InMemoryOutboxRepository';
import { createKit, REFS_A } from '../test-utils/workspaceTestKit';

beforeEach(() => {
  fakeKeychain.reset();
});

// Synthetic ids only.
const SCOPE_A: OwnerScope = { owner: 'subject-synthetic-a', estateId: 'estate-synthetic-1', divisionId: 'division-synthetic-1' };
const SCOPE_B: OwnerScope = { ...SCOPE_A, owner: 'subject-synthetic-b' }; // another user, same estate and division
const SCOPE_A_OTHER_DIVISION: OwnerScope = { ...SCOPE_A, divisionId: 'division-synthetic-2' };
const SHA = 'a'.repeat(64);

let counter = 0;
const entryInput = (over: Partial<NewEntry> = {}): NewEntry => {
  counter += 1;
  return { id: `entry-${counter}`, clientId: `client-${counter}`, clientImageId: `image-${counter}`, photoId: `photo-${counter}`, draftOriginId: `draft-${counter}`, createdAt: 1_000 + counter, ...over };
};
const operationsFor = (entry: NewEntry): NewOperation[] => [
  { step: 'create', idempotencyKey: `key-create-${entry.id}`, bodyJson: '{"capturedAt":"2000-01-01T00:00:00Z"}', bodySha256: SHA },
  { step: 'upload', idempotencyKey: `key-upload-${entry.id}`, bodyJson: null, bodySha256: SHA },
  { step: 'finalize', idempotencyKey: `key-finalize-${entry.id}`, bodyJson: null, bodySha256: null },
];

const version = async (db: LocalDatabase) => Number(Object.values((await db.execute('PRAGMA user_version')).rows[0])[0]);

describe('migration 002 (outbox)', () => {
  test('the production list is [1, 2], valid, and 002 passes the additive guard statement by statement', () => {
    expect(PRODUCTION_MIGRATIONS.map(m => m.version)).toEqual([1, 2]);
    expect(() => assertMigrationList(PRODUCTION_MIGRATIONS)).not.toThrow();
    for (const statement of MIGRATION_002_OUTBOX.statements) {
      expect(migrationStatementProblem(statement)).toBeNull();
      expect(statement.trim()).toMatch(/^CREATE (TABLE|INDEX)\s/);
    }
  });

  test('the additive guard still rejects destructive statements on the outbox tables', () => {
    for (const bad of ['DROP TABLE outbox_entry', 'DELETE FROM outbox_entry', "UPDATE outbox_entry SET state = 'done'", 'INSERT OR REPLACE INTO outbox_entry(id) VALUES (1)']) {
      expect(migrationStatementProblem(bad)).not.toBeNull();
    }
  });

  test('the fingerprints of 001 and 002 are pinned; 001 is unchanged', () => {
    expect(migrationFingerprint(MIGRATION_001_DRAFTS_AND_PHOTOS)).toBe('bcc6e90aa3fd3406');
    expect(migrationFingerprint(MIGRATION_002_OUTBOX)).toBe('566a5ab2e259330e');
    expect(migrationFingerprint({ ...MIGRATION_002_OUTBOX, statements: [...MIGRATION_002_OUTBOX.statements.slice(0, 3), 'CREATE INDEX outbox_entry_due ON outbox_entry(state)'] })).not.toBe(migrationFingerprint(MIGRATION_002_OUTBOX));
  });

  test('a version-1 database is upgraded to 2 with its drafts untouched; running again is a no-op', async () => {
    const kit = await createKit();
    const only1 = kit.make({ migrations: [MIGRATION_001_DRAFTS_AND_PHOTOS] });
    expect(await only1.createWorkspace(REFS_A)).toMatchObject({ ok: true });
    const unlocked = await only1.unlock(REFS_A);
    if (!unlocked.ok) throw new Error('unlock failed');
    const db = unlocked.database;
    expect(await version(db)).toBe(1);
    await db.execute("INSERT INTO capture_draft(id, step, capture_mode, assignment_id, session_json, session_version, created_at, updated_at) VALUES ('draft-x', 'photos', 'normal', NULL, '{}', 1, 1, 1)");
    expect(await runMigrations(db, PRODUCTION_MIGRATIONS)).toEqual({ status: 'ok', from: 1, to: 2 });
    expect(await version(db)).toBe(2);
    expect((await db.execute('SELECT count(*) AS n FROM capture_draft')).rows).toEqual([{ n: 1 }]);
    expect(await runMigrations(db, PRODUCTION_MIGRATIONS)).toEqual({ status: 'ok', from: 2, to: 2 });
  });

  test('a failure inside 002 rolls it back: version 1, no outbox table', async () => {
    const kit = await createKit();
    const only1 = kit.make({ migrations: [MIGRATION_001_DRAFTS_AND_PHOTOS] });
    await only1.createWorkspace(REFS_A);
    const unlocked = await only1.unlock(REFS_A);
    if (!unlocked.ok) throw new Error('unlock failed');
    const broken = { ...MIGRATION_002_OUTBOX, statements: [...MIGRATION_002_OUTBOX.statements.slice(0, 2), 'INSERT INTO table_that_does_not_exist(x) VALUES (1)'] };
    expect(await runMigrations(unlocked.database, [MIGRATION_001_DRAFTS_AND_PHOTOS, broken])).toEqual({ status: 'failed', version: 2 });
    expect(await version(unlocked.database)).toBe(1);
    expect((await unlocked.database.execute("SELECT name FROM sqlite_master WHERE name LIKE 'outbox%'")).rows).toEqual([]);
  });

  test('a database newer than the app (version 3) is still refused and left alone', async () => {
    const { db } = await realDatabase();
    await runMigrations(db, [...PRODUCTION_MIGRATIONS, { version: 3, statements: ['ALTER TABLE outbox_entry ADD COLUMN later TEXT'] }]);
    expect(await runMigrations(db, PRODUCTION_MIGRATIONS)).toEqual({ status: 'newer', found: 3, supported: 2 });
    expect(await version(db)).toBe(3);
  });

  test('the tables enforce their rules: state, step and status values, one operation per step, one pause reason per paused entry', async () => {
    const { db } = await realDatabase();
    const insert = (id: string, over: Record<string, string | number | null> = {}) => {
      const v = { id, owner: 'o', estate: 'e', division: 'd', client: `c-${id}`, state: 'queued', pause: null, ...over };
      return db.execute(
        'INSERT INTO outbox_entry(id, owner_user, estate_id, division_id, client_id, client_image_id, photo_id, state, pause_reason, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)',
        [v.id, v.owner, v.estate, v.division, v.client, 'img', 'ph', v.state, v.pause],
      );
    };
    await insert('e1');
    await expect(insert('e2', { state: 'draft' })).rejects.toBeDefined(); // no way back to a draft
    await expect(insert('e3', { owner: '' })).rejects.toBeDefined();
    await expect(insert('e4', { client: 'c-e1' })).rejects.toBeDefined(); // client_id unique
    await expect(insert('e5', { state: 'paused_scope', pause: null })).rejects.toBeDefined(); // paused needs a resume state
    await expect(insert('e6', { state: 'queued', pause: 'queued' })).rejects.toBeDefined(); // a resume state only while paused
    await insert('e7', { state: 'paused_signin', pause: 'created' });
    const op = (step: string, status = 'pending') => db.execute('INSERT INTO outbox_operation(entry_id, step, idempotency_key, status, updated_at) VALUES (?, ?, ?, ?, 1)', ['e1', step, 'k', status]);
    await op('create');
    await expect(op('create')).rejects.toBeDefined();
    await expect(op('refund')).rejects.toBeDefined();
    await expect(op('upload', 'weird')).rejects.toBeDefined();
    await expect(db.execute("INSERT INTO outbox_operation(entry_id, step, idempotency_key, updated_at) VALUES ('missing', 'upload', 'k', 1)")).rejects.toBeDefined(); // foreign key
  });

  test('no photo bytes, no token and no photo path are stored in the outbox tables', async () => {
    const { db } = await realDatabase();
    const columns = (await db.execute("SELECT m.name AS tbl, p.name AS col, p.type AS type FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table' AND m.name LIKE 'outbox%'")).rows;
    const text = JSON.stringify(columns).toLowerCase();
    expect(text).not.toMatch(/token|password|"type":"blob"|"col":"(bytes|data|image|content|uri|path)"/);
  });
});

describe('the transition table', () => {
  const pairs = OUTBOX_STATES.flatMap(from => OUTBOX_STATES.map(to => [from, to] as const));

  test('every state has an entry, every target is a known state, and nothing leads to a draft', () => {
    expect(Object.keys(OUTBOX_TRANSITIONS).sort()).toEqual([...OUTBOX_STATES].sort());
    for (const targets of Object.values(OUTBOX_TRANSITIONS)) {
      for (const target of targets) expect(OUTBOX_STATES).toContain(target);
    }
    expect([...OUTBOX_STATES]).not.toContain('draft');
    expect([...OUTBOX_STATES]).not.toContain('offline');
  });

  test('the happy path is allowed step by step; skipping a step is not', () => {
    const path = ['queued', 'creating', 'created', 'uploading', 'uploaded', 'finalizing', 'finalized', 'done'] as const;
    for (let i = 0; i < path.length - 1; i += 1) expect(canTransition(path[i], path[i + 1])).toBe(true);
    expect(canTransition('queued', 'created')).toBe(false);
    expect(canTransition('created', 'finalizing')).toBe(false);
    expect(canTransition('uploaded', 'done')).toBe(false);
  });

  test('done is final; a finalized entry only becomes done; self transitions are not allowed', () => {
    expect(OUTBOX_TRANSITIONS.done).toEqual([]);
    expect(OUTBOX_TRANSITIONS.finalized).toEqual(['done']);
    for (const state of OUTBOX_STATES) expect(canTransition(state, state)).toBe(false);
  });

  test('a failed or conflicting entry is retried (to a rest state) or discarded; nothing in flight can be entered from it', () => {
    for (const from of ['needs_attention', 'conflict'] as const) {
      for (const to of ['creating', 'uploading', 'finalizing', 'done'] as const) expect(canTransition(from, to)).toBe(false);
      for (const to of ['queued', 'created', 'uploaded'] as const) expect(canTransition(from, to)).toBe(true);
    }
  });

  test('the whole table, pair by pair, matches what canTransition says', () => {
    for (const [from, to] of pairs) expect(canTransition(from, to)).toBe(OUTBOX_TRANSITIONS[from].includes(to));
  });
});

const IMPLEMENTATIONS: Array<[string, () => Promise<{ repo: OutboxRepository; faulty?: FaultyDatabase; size: () => Promise<{ entries: number; operations: number }> }>]> = [
  [
    'SQL repository (real adapter over sql.js)',
    async () => {
      const { db } = await realDatabase();
      const repo = createSqlOutboxRepository(() => db);
      const count = async (table: string) => Number((await db.execute(`SELECT count(*) AS n FROM ${table}`)).rows[0].n);
      return { repo, faulty: db, size: async () => ({ entries: await count('outbox_entry'), operations: await count('outbox_operation') }) };
    },
  ],
  [
    'in-memory fake',
    async () => {
      const repo = createInMemoryOutboxRepository();
      return { repo, size: async () => repo.snapshot() };
    },
  ],
];

describe.each(IMPLEMENTATIONS)('outbox repository contract: %s', (_name, make) => {
  async function enqueueOne(repo: OutboxRepository, scope: OwnerScope, over: Partial<NewEntry> = {}) {
    const input = entryInput(over);
    const outcome = await repo.enqueue(scope, input, operationsFor(input));
    if (outcome.status !== 'ok') throw new Error(`enqueue failed: ${outcome.status}`);
    return outcome.value;
  }

  test('enqueue stores the entry queued, with its owner and scope from the OwnerScope, and its three operations pending', async () => {
    const { repo } = await make();
    const entry = await enqueueOne(repo, SCOPE_A);
    expect(entry).toMatchObject({ state: 'queued', ownerUser: SCOPE_A.owner, estateId: SCOPE_A.estateId, divisionId: SCOPE_A.divisionId, attemptsTotal: 0, pauseReason: null });
    const got = await repo.getEntry(SCOPE_A, entry.id);
    expect(got).toEqual({ status: 'ok', value: entry });
    const ops = await repo.getOperations(SCOPE_A, entry.id);
    expect(ops.status === 'ok' && ops.value.map(o => [o.step, o.status, o.attempts]).sort()).toEqual([['create', 'pending', 0], ['finalize', 'pending', 0], ['upload', 'pending', 0]]);
  });

  test('enqueue refuses bad input: a missing step, a duplicate step, a blank key, a bad hash', async () => {
    const { repo, size } = await make();
    const input = entryInput();
    const ops = operationsFor(input);
    expect((await repo.enqueue(SCOPE_A, input, ops.slice(0, 2))).status).toBe('invalid_input');
    expect((await repo.enqueue(SCOPE_A, input, [ops[0], ops[0], ops[2]])).status).toBe('invalid_input');
    expect((await repo.enqueue(SCOPE_A, input, [{ ...ops[0], idempotencyKey: ' ' }, ops[1], ops[2]])).status).toBe('invalid_input');
    expect((await repo.enqueue(SCOPE_A, input, [{ ...ops[0], bodySha256: 'nothex' }, ops[1], ops[2]])).status).toBe('invalid_input');
    expect(await size()).toEqual({ entries: 0, operations: 0 });
  });

  test('atomicity: a failure inside the same transaction leaves no entry and no operation rows', async () => {
    const { repo, size } = await make();
    const input = entryInput();
    const outcome = await repo.enqueue(SCOPE_A, input, operationsFor(input), async tx => {
      await tx.execute('SELECT 1');
      throw new Error('forced failure after the inserts');
    });
    expect(outcome.status).toBe('failed');
    expect(await size()).toEqual({ entries: 0, operations: 0 });
    expect(await repo.getEntry(SCOPE_A, input.id)).toEqual({ status: 'not_found' });
    // And the same entry can be enqueued afterwards: nothing half-written is left in the way.
    expect((await repo.enqueue(SCOPE_A, input, operationsFor(input))).status).toBe('ok');
    expect(await size()).toEqual({ entries: 1, operations: 3 });
  });

  test('a hook that succeeds is part of the same transaction (its work is kept with the entry)', async () => {
    const { repo } = await make();
    const input = entryInput();
    let ran = 0;
    expect((await repo.enqueue(SCOPE_A, input, operationsFor(input), async () => { ran += 1; })).status).toBe('ok');
    expect(ran).toBe(1);
  });

  test('SQL only: a storage failure injected into the transaction is an outcome and leaves nothing behind', async () => {
    const { repo, faulty, size } = await make();
    if (!faulty) return;
    faulty.failNext = 'storageFull';
    const input = entryInput();
    expect((await repo.enqueue(SCOPE_A, input, operationsFor(input))).status).toBe('storageFull');
    expect(await size()).toEqual({ entries: 0, operations: 0 });
  });

  test('cross-user isolation: user B, same estate and division, never sees or touches user A entries', async () => {
    const { repo } = await make();
    const a = await enqueueOne(repo, SCOPE_A);
    const b = await enqueueOne(repo, SCOPE_B);
    expect(await repo.getEntry(SCOPE_B, a.id)).toEqual({ status: 'not_found' });
    expect(await repo.getOperations(SCOPE_B, a.id)).toEqual({ status: 'not_found' });
    expect(await repo.updateEntry(SCOPE_B, a.id, { to: 'creating', now: 5 })).toEqual({ status: 'not_found' });
    expect(await repo.beginSend(SCOPE_B, a.id, 'create', null, 5)).toEqual({ status: 'not_found' });
    expect(await repo.recordResult(SCOPE_B, a.id, 'create', { kind: 'done' }, 5)).toEqual({ status: 'not_found' });
    expect(await repo.markDone(SCOPE_B, a.id, 5)).toEqual({ status: 'not_found' });
    expect(await repo.discard(SCOPE_B, a.id, { confirmed: true })).toEqual({ status: 'not_found' });
    const listB = await repo.listEntries(SCOPE_B);
    expect(listB.status === 'ok' && listB.value.entries.map(e => e.id)).toEqual([b.id]);
    expect(listB.status === 'ok' && listB.value.outOfScopeIds).toEqual([]); // another owner is never even an out-of-scope id
    expect(await repo.countUnsent(SCOPE_B)).toEqual({ status: 'ok', value: { inScope: 1, outOfScope: 0 } });
    // A's entry is intact and still in state queued.
    expect(await repo.getEntry(SCOPE_A, a.id)).toEqual({ status: 'ok', value: a });
  });

  test('the cap counts per owner: B is not blocked by the ten entries of A, and A is blocked at the configured maximum', async () => {
    const { repo } = await make();
    for (let i = 0; i < OUTBOX_MAX_UNSENT_ENTRIES; i += 1) await enqueueOne(repo, SCOPE_A);
    const extra = entryInput();
    expect(await repo.enqueue(SCOPE_A, extra, operationsFor(extra))).toEqual({ status: 'cap_reached', max: OUTBOX_MAX_UNSENT_ENTRIES });
    expect((await repo.enqueue(SCOPE_B, extra, operationsFor(extra))).status).toBe('ok');
  });

  test('a finalized or done entry no longer counts against the cap', async () => {
    const { repo } = await make();
    const first = await enqueueOne(repo, SCOPE_A);
    for (let i = 1; i < OUTBOX_MAX_UNSENT_ENTRIES; i += 1) await enqueueOne(repo, SCOPE_A);
    const walk = ['creating', 'created', 'uploading', 'uploaded', 'finalizing', 'finalized'] as const;
    for (const to of walk) expect((await repo.updateEntry(SCOPE_A, first.id, { to, now: 10 })).status).toBe('ok');
    expect(await repo.countUnsent(SCOPE_A)).toEqual({ status: 'ok', value: { inScope: OUTBOX_MAX_UNSENT_ENTRIES - 1, outOfScope: 0 } });
    await enqueueOne(repo, SCOPE_A);
  });

  test('scope mismatch: the owner in another division gets the signal, and the list names the entry as out of scope', async () => {
    const { repo } = await make();
    const a = await enqueueOne(repo, SCOPE_A);
    expect(await repo.getEntry(SCOPE_A_OTHER_DIVISION, a.id)).toEqual({ status: 'scope_mismatch' });
    expect(await repo.updateEntry(SCOPE_A_OTHER_DIVISION, a.id, { to: 'creating', now: 5 })).toEqual({ status: 'scope_mismatch' });
    expect(await repo.beginSend(SCOPE_A_OTHER_DIVISION, a.id, 'create', null, 5)).toEqual({ status: 'scope_mismatch' });
    expect(await repo.discard(SCOPE_A_OTHER_DIVISION, a.id, { confirmed: true })).toEqual({ status: 'scope_mismatch' });
    const list = await repo.listEntries(SCOPE_A_OTHER_DIVISION);
    expect(list).toEqual({ status: 'ok', value: { entries: [], outOfScopeIds: [a.id], outOfScope: [a] } });
    // It still counts as unsent work of this owner, so a scope change cannot hide it from the cap or the sign-out dialog.
    expect(await repo.countUnsent(SCOPE_A_OTHER_DIVISION)).toEqual({ status: 'ok', value: { inScope: 0, outOfScope: 1 } });
    // Nothing was changed by the refused calls.
    expect(await repo.getEntry(SCOPE_A, a.id)).toEqual({ status: 'ok', value: a });
  });

  test.each([
    ['no scope', undefined],
    ['an empty owner', { ...SCOPE_A, owner: '' }],
    ['a blank estate', { ...SCOPE_A, estateId: '  ' }],
    ['no division', { owner: SCOPE_A.owner, estateId: SCOPE_A.estateId }],
  ])('every method refuses %s with invalid_scope and reads or writes nothing', async (_label, bad) => {
    const { repo, size } = await make();
    await enqueueOne(repo, SCOPE_A);
    const before = await size();
    const scope = bad as unknown as OwnerScope;
    const input = entryInput();
    const outcomes = [
      await repo.enqueue(scope, input, operationsFor(input)),
      await repo.getEntry(scope, 'x'),
      await repo.listEntries(scope),
      await repo.getOperations(scope, 'x'),
      await repo.updateEntry(scope, 'x', { to: 'creating', now: 1 }),
      await repo.beginSend(scope, 'x', 'create', null, 1),
      await repo.recordResult(scope, 'x', 'create', { kind: 'done' }, 1),
      await repo.countUnsent(scope),
      await repo.markDone(scope, 'x', 1),
      await repo.discard(scope, 'x', { confirmed: true }),
    ];
    expect(outcomes.map(o => o.status)).toEqual(OUTBOX_REPOSITORY_METHODS.map(() => 'invalid_scope'));
    expect(await size()).toEqual(before);
  });

  test('updateEntry: legal moves apply, illegal ones are rejected and change nothing, expectedFrom is a compare-and-set', async () => {
    const { repo } = await make();
    const e = await enqueueOne(repo, SCOPE_A);
    expect(await repo.updateEntry(SCOPE_A, e.id, { to: 'finalized', now: 5 })).toEqual({ status: 'illegal_transition', from: 'queued', to: 'finalized' });
    expect(await repo.updateEntry(SCOPE_A, e.id, { to: 'queued', now: 5 })).toEqual({ status: 'illegal_transition', from: 'queued', to: 'queued' });
    expect(await repo.updateEntry(SCOPE_A, e.id, { to: 'creating', expectedFrom: 'created', now: 5 })).toEqual({ status: 'stale', actual: 'queued' });
    expect(await repo.getEntry(SCOPE_A, e.id)).toEqual({ status: 'ok', value: e });
    const moved = await repo.updateEntry(SCOPE_A, e.id, { to: 'creating', expectedFrom: 'queued', now: 6, patch: { nextAttemptAt: null } });
    expect(moved.status === 'ok' && moved.value).toMatchObject({ state: 'creating', updatedAt: 6 });
    // A second runner that expected `queued` loses (single flight).
    expect(await repo.updateEntry(SCOPE_A, e.id, { to: 'creating', expectedFrom: 'queued', now: 7 })).toEqual({ status: 'stale', actual: 'creating' });
  });

  test('patch fields round-trip: receipt facts, results, failure details, image ids', async () => {
    const { repo } = await make();
    const e = await enqueueOne(repo, SCOPE_A);
    const patch = {
      generation: 1,
      manifestVersion: 2,
      submissionVersion: 3,
      serverExpiresAt: 99_000,
      restartAllowed: true,
      lastFailureClass: 'retryable',
      lastFailureCode: 'timeout',
      lastHttpStatus: 503,
      nextAttemptAt: 50_000,
      observationId: 'obs-synthetic',
      revisionId: 'rev-synthetic',
      imageIds: ['img-synthetic-1'],
      finalizedAt: 70_000,
    };
    const updated = await repo.updateEntry(SCOPE_A, e.id, { patch, now: 9 });
    expect(updated.status === 'ok' && updated.value).toMatchObject(patch);
    expect(await repo.getEntry(SCOPE_A, e.id)).toEqual(updated);
  });

  test('a pause needs its resume state, records it, and leaving the pause clears it', async () => {
    const { repo } = await make();
    const e = await enqueueOne(repo, SCOPE_A);
    for (const paused of PAUSED_STATES) {
      expect(await repo.updateEntry(SCOPE_A, e.id, { to: paused, now: 5 })).toEqual({ status: 'illegal_transition', from: 'queued', to: paused });
    }
    const paused = await repo.updateEntry(SCOPE_A, e.id, { to: 'paused_scope', resumeTo: 'queued', now: 6 });
    expect(paused.status === 'ok' && paused.value).toMatchObject({ state: 'paused_scope', pauseReason: 'queued' });
    const resumed = await repo.updateEntry(SCOPE_A, e.id, { to: 'queued', now: 7 });
    expect(resumed.status === 'ok' && resumed.value).toMatchObject({ state: 'queued', pauseReason: null });
  });

  test('write-ahead: beginSend saves key and body before the send, a retry gets the SAME bytes, a definite refusal rotates the key', async () => {
    const { repo } = await make();
    const e = await enqueueOne(repo, SCOPE_A);
    const first = await repo.beginSend(SCOPE_A, e.id, 'finalize', { bodyJson: '{"generation":1}', bodySha256: 'b'.repeat(64) }, 10);
    expect(first.status === 'ok' && first.value).toMatchObject({ status: 'sending', attempts: 1, bodyJson: '{"generation":1}', bodySha256: 'b'.repeat(64), idempotencyKey: `key-finalize-${e.id}` });
    // Single flight: a second begin while sending is refused.
    expect(await repo.beginSend(SCOPE_A, e.id, 'finalize', null, 11)).toEqual({ status: 'stale', actual: 'sending' });
    expect((await repo.recordResult(SCOPE_A, e.id, 'finalize', { kind: 'retry' }, 12)).status).toBe('ok');
    // A different fill on the retry is ignored: the saved bytes win.
    const retry = await repo.beginSend(SCOPE_A, e.id, 'finalize', { bodyJson: '{"generation":2}', bodySha256: 'c'.repeat(64) }, 13);
    expect(retry.status === 'ok' && retry.value).toMatchObject({ attempts: 2, bodyJson: '{"generation":1}', bodySha256: 'b'.repeat(64), idempotencyKey: `key-finalize-${e.id}` });
    // A definite refusal: fresh key, body cleared (rebuilt next time).
    expect(await repo.recordResult(SCOPE_A, e.id, 'finalize', { kind: 'rotate', idempotencyKey: `key-finalize-${e.id}` }, 14)).toEqual({ status: 'invalid_input' });
    const rotated = await repo.recordResult(SCOPE_A, e.id, 'finalize', { kind: 'rotate', idempotencyKey: 'key-fresh' }, 14);
    expect(rotated.status === 'ok' && rotated.value).toMatchObject({ idempotencyKey: 'key-fresh', bodyJson: null, bodySha256: null, status: 'pending', attempts: 2 });
    const entry = await repo.getEntry(SCOPE_A, e.id);
    expect(entry.status === 'ok' && entry.value.attemptsTotal).toBe(2);
    // A result for a step that is not sending is stale.
    expect(await repo.recordResult(SCOPE_A, e.id, 'upload', { kind: 'done' }, 15)).toEqual({ status: 'stale', actual: 'pending' });
  });

  test('the create body fixed at enqueue (with its capturedAt) is what beginSend returns, byte for byte', async () => {
    const { repo } = await make();
    const e = await enqueueOne(repo, SCOPE_A);
    const sent = await repo.beginSend(SCOPE_A, e.id, 'create', { bodyJson: '{"other":true}', bodySha256: null }, 99);
    expect(sent.status === 'ok' && sent.value.bodyJson).toBe('{"capturedAt":"2000-01-01T00:00:00Z"}');
  });

  test('markDone: only a finalized entry becomes done', async () => {
    const { repo } = await make();
    const e = await enqueueOne(repo, SCOPE_A);
    expect((await repo.markDone(SCOPE_A, e.id, 5)).status).toBe('stale');
    for (const to of ['creating', 'created', 'uploading', 'uploaded', 'finalizing', 'finalized'] as const) await repo.updateEntry(SCOPE_A, e.id, { to, now: 6 });
    const done = await repo.markDone(SCOPE_A, e.id, 7);
    expect(done.status === 'ok' && done.value.state).toBe('done');
    expect((await repo.updateEntry(SCOPE_A, e.id, { to: 'queued', now: 8 })).status).toBe('illegal_transition');
  });

  test('discard needs the explicit confirmation, never runs while a step is in flight, and removes the entry with its operations', async () => {
    const { repo, size } = await make();
    const e = await enqueueOne(repo, SCOPE_A);
    expect(await repo.discard(SCOPE_A, e.id, {} as { confirmed: true })).toEqual({ status: 'invalid_input' });
    expect(await size()).toEqual({ entries: 1, operations: 3 });
    await repo.updateEntry(SCOPE_A, e.id, { to: 'creating', now: 5 });
    expect(await repo.discard(SCOPE_A, e.id, { confirmed: true })).toEqual({ status: 'busy' });
    await repo.updateEntry(SCOPE_A, e.id, { to: 'needs_attention', now: 6 });
    expect(await repo.discard(SCOPE_A, e.id, { confirmed: true })).toEqual({ status: 'ok', value: null });
    expect(await size()).toEqual({ entries: 0, operations: 0 });
  });
});

describe('the repository exposes no unscoped read or write', () => {
  const sql = createSqlOutboxRepository(() => null);
  const fake = createInMemoryOutboxRepository();
  const publicMethods = (repo: object) => Object.keys(repo).filter(key => key !== 'snapshot').sort();

  test('both implementations expose exactly the declared methods, and every one is a function', () => {
    expect(publicMethods(sql)).toEqual([...OUTBOX_REPOSITORY_METHODS].sort());
    expect(publicMethods(fake)).toEqual([...OUTBOX_REPOSITORY_METHODS].sort());
    for (const name of OUTBOX_REPOSITORY_METHODS) {
      expect(typeof sql[name]).toBe('function');
      expect(typeof fake[name]).toBe('function');
    }
  });

  test('no method name promises an unscoped read (no "all", "any", "raw", "unscoped", "byId")', () => {
    for (const name of OUTBOX_REPOSITORY_METHODS) expect(name).not.toMatch(/all|any|raw|unscoped|byid|global/i);
  });

  test('every method fails closed when its scope argument is missing, without reaching the database', async () => {
    const getDatabase = jest.fn(() => null);
    const repo = createSqlOutboxRepository(getDatabase);
    const call = (name: (typeof OUTBOX_REPOSITORY_METHODS)[number]) => (repo[name] as unknown as (...args: unknown[]) => Promise<{ status: string }>)(undefined, 'x', 'create', null, 1);
    for (const name of OUTBOX_REPOSITORY_METHODS) expect((await call(name)).status).toBe('invalid_scope');
    expect(getDatabase).not.toHaveBeenCalled();
  });

  test('the SQL source: every statement that reads or changes an entry filters on owner_user', () => {
    const source: string = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'features', 'outbox', 'sqlOutboxRepository.ts'), 'utf8');
    const statements = [...source.matchAll(/'((?:SELECT|UPDATE|DELETE)[^']*outbox_entry[^']*)'|`(SELECT[^`]*outbox_entry[^`]*)`/g)].map(m => m[1] ?? m[2]);
    expect(statements.length).toBeGreaterThanOrEqual(5);
    for (const statement of statements) expect(statement).toMatch(/owner_user = \?/);
    const named = [...source.matchAll(/const (ENTRY_UPDATE)\s*=\s*\n?\s*'([^']*)'/g)].map(m => m[2]);
    for (const statement of named) expect(statement).toMatch(/owner_user = \?/);
  });
});

describe('the unavailable default store', () => {
  afterEach(() => setOutboxRepository(null));

  test('answers unavailable for every method until a store is registered, and again after it is removed', async () => {
    expect(isOutboxAvailable()).toBe(false);
    expect(getOutboxRepository()).toBe(unavailableOutboxRepository);
    expect(await getOutboxRepository().listEntries(SCOPE_A)).toEqual({ status: 'unavailable' });
    setOutboxRepository(createInMemoryOutboxRepository());
    expect(isOutboxAvailable()).toBe(true);
    setOutboxRepository(null);
    expect(isOutboxAvailable()).toBe(false);
  });
});

describe('the limits come from the one config file', () => {
  test('the approved values', () => {
    expect(OUTBOX_MAX_ATTEMPTS).toBe(8);
    expect(OUTBOX_MAX_UNSENT_ENTRIES).toBe(10);
    expect(OUTBOX_MAX_AGE_NOT_CREATED_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(OUTBOX_DONE_RETENTION_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  test('no other source file in the outbox feature or the migrations hard-codes them, and the cap in the repository is the config constant', () => {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, '..', 'src', 'features', 'outbox');
    for (const file of fs.readdirSync(dir).filter((f: string) => f.endsWith('.ts') && f !== 'outboxConfig.ts')) {
      const text: string = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(`${file}: ${/\b(2592000000|604800000|30\s*\*\s*24|7\s*\*\s*24)\b/.test(text)}`).toBe(`${file}: false`);
    }
    expect(fs.readFileSync(path.join(dir, 'sqlOutboxRepository.ts'), 'utf8')).toMatch(/OUTBOX_MAX_UNSENT_ENTRIES/);
  });
});
