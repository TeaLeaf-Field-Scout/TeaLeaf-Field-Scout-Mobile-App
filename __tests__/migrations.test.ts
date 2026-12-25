// Native Keychain replaced by a recording fake (same as workspace.test.ts).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import type { LocalDatabase } from '../src/services/storage/LocalDatabase';
import {
  assertMigrationList,
  migrationFingerprint,
  migrationStatementProblem,
  PRODUCTION_MIGRATIONS,
  runMigrations,
} from '../src/services/storage/migrations';
import type { Migration } from '../src/services/storage/migrations';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { createKit, REFS_A } from '../test-utils/workspaceTestKit';

beforeEach(() => {
  fakeKeychain.reset();
});

// Synthetic, additive migrations (made-up table names).
const V1: Migration = {
  version: 1,
  statements: ['CREATE TABLE sample_a(id INTEGER PRIMARY KEY, note TEXT NOT NULL)', "INSERT INTO sample_a(id, note) VALUES (1, 'seed')"],
};
const V2: Migration = {
  version: 2,
  statements: ['CREATE TABLE sample_b(id INTEGER PRIMARY KEY, a_id INTEGER NOT NULL)', 'ALTER TABLE sample_a ADD COLUMN extra TEXT', 'CREATE INDEX sample_b_a ON sample_b(a_id)'],
};
const V3: Migration = { version: 3, statements: ['CREATE VIEW sample_v AS SELECT id FROM sample_a'] };
const ALL = [V1, V2, V3];

async function freshDatabase(): Promise<LocalDatabase> {
  const kit = await createKit();
  // A database at version 0 (the DB-1 schema): this manager runs no migration at all.
  const manager = kit.make({ migrations: [] });
  const created = await manager.createWorkspace(REFS_A);
  expect(created.ok).toBe(true);
  const unlocked = await manager.unlock(REFS_A);
  if (!unlocked.ok) {
    throw new Error('unlock failed');
  }
  return unlocked.database;
}

const version = async (db: LocalDatabase) => Number(Object.values((await db.execute('PRAGMA user_version')).rows[0])[0]);
const tables = async (db: LocalDatabase) =>
  (await db.execute("SELECT name FROM sqlite_master WHERE name LIKE 'sample_%' ORDER BY name")).rows.map(r => r.name);

describe('migration runner', () => {
  test('the production list is valid and holds migration 1 (drafts and photos, DB-2) and migration 2 (outbox)', () => {
    expect(PRODUCTION_MIGRATIONS.map(m => m.version)).toEqual([1, 2]);
    expect(() => assertMigrationList(PRODUCTION_MIGRATIONS)).not.toThrow();
    expect(PRODUCTION_MIGRATIONS[0].statements.join(' ')).toMatch(/capture_draft[\s\S]*observation_photo/);
  });

  test('with an empty list nothing changes and the version stays 0', async () => {
    const db = await freshDatabase();
    expect(await runMigrations(db, [])).toEqual({ status: 'ok', from: 0, to: 0 });
    expect(await version(db)).toBe(0);
  });

  test('from empty: every migration runs in order, user_version follows, seed rows exist', async () => {
    const db = await freshDatabase();
    expect(await runMigrations(db, ALL)).toEqual({ status: 'ok', from: 0, to: 3 });
    expect(await version(db)).toBe(3);
    expect(await tables(db)).toEqual(['sample_a', 'sample_b', 'sample_b_a', 'sample_v']);
    expect((await db.execute('SELECT id, note FROM sample_a')).rows).toEqual([{ id: 1, note: 'seed' }]);
  });

  test('running again is a no-op', async () => {
    const db = await freshDatabase();
    await runMigrations(db, ALL);
    expect(await runMigrations(db, ALL)).toEqual({ status: 'ok', from: 3, to: 3 });
    expect((await db.execute('SELECT count(*) AS n FROM sample_a')).rows).toEqual([{ n: 1 }]);
  });

  test.each([0, 1, 2])('upgrade from version %i keeps existing synthetic rows', async start => {
    const db = await freshDatabase();
    await runMigrations(db, ALL.slice(0, start));
    if (start >= 1) {
      await db.execute("INSERT INTO sample_a(id, note) VALUES (2, 'kept'), (3, 'kept too')");
    }
    if (start >= 2) {
      await db.execute('INSERT INTO sample_b(id, a_id) VALUES (10, 2)');
    }
    expect(await runMigrations(db, ALL)).toEqual({ status: 'ok', from: start, to: 3 });
    expect(await version(db)).toBe(3);
    if (start >= 1) {
      expect((await db.execute('SELECT id FROM sample_a ORDER BY id')).rows).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }].slice(0, 3));
    }
    if (start >= 2) {
      expect((await db.execute('SELECT id, a_id FROM sample_b')).rows).toEqual([{ id: 10, a_id: 2 }]);
    }
  });

  test.each([0, 1, 2])('a failure at statement %i of version 2 rolls back that version and keeps version 1', async failAt => {
    const db = await freshDatabase();
    await runMigrations(db, [V1]);
    await db.execute("INSERT INTO sample_a(id, note) VALUES (2, 'kept')");
    const broken: Migration = {
      version: 2,
      statements: V2.statements.map((statement, index) => (index === failAt ? 'INSERT INTO table_that_does_not_exist(x) VALUES (1)' : statement)),
    };
    expect(await runMigrations(db, [V1, broken])).toEqual({ status: 'failed', version: 2 });
    expect(await version(db)).toBe(1);
    expect(await tables(db)).toEqual(['sample_a']); // no leftover from the statements that did run
    expect((await db.execute('SELECT count(*) AS n FROM sample_a')).rows).toEqual([{ n: 2 }]);
    // A fixed migration then applies cleanly.
    expect(await runMigrations(db, [V1, V2])).toEqual({ status: 'ok', from: 1, to: 2 });
  });

  test('a database newer than the app is refused and changed in no way', async () => {
    const db = await freshDatabase();
    await runMigrations(db, ALL);
    const before = JSON.stringify((await db.execute('SELECT name, sql FROM sqlite_master ORDER BY name')).rows);
    expect(await runMigrations(db, [V1])).toEqual({ status: 'newer', found: 3, supported: 1 });
    expect(await version(db)).toBe(3);
    expect(JSON.stringify((await db.execute('SELECT name, sql FROM sqlite_master ORDER BY name')).rows)).toBe(before);
  });

  test('an invalid list is reported before anything runs', async () => {
    const db = await freshDatabase();
    expect(await runMigrations(db, [{ version: 2, statements: ['CREATE TABLE sample_x(a INTEGER)'] }])).toEqual({ status: 'invalid_list' });
    expect(await runMigrations(db, [{ version: 1, statements: ['DROP TABLE db_identity'] }])).toEqual({ status: 'invalid_list' });
    expect(await version(db)).toBe(0);
    expect((await db.execute('SELECT count(*) AS n FROM db_identity')).rows).toEqual([{ n: 1 }]);
  });
});

describe('migrations are additive only', () => {
  const rejected = [
    'DROP TABLE sample_a',
    'DELETE FROM sample_a',
    'TRUNCATE TABLE sample_a',
    'UPDATE sample_a SET note = 1',
    "INSERT OR REPLACE INTO sample_a(id, note) VALUES (1, 'x')",
    'REPLACE INTO sample_a(id, note) VALUES (1, 2)',
    'ALTER TABLE sample_a DROP COLUMN note',
    'ALTER TABLE sample_a RENAME TO sample_z',
    'CREATE TABLE sample_c(id INTEGER REFERENCES sample_a(id) ON DELETE CASCADE)',
    'PRAGMA user_version = 9',
    'PRAGMA key = 1',
    'BEGIN',
    'COMMIT',
    'ATTACH DATABASE x AS y',
    'VACUUM',
    'CREATE TABLE sample_c(a INTEGER); DROP TABLE sample_a',
    '',
    '   ',
  ];
  test.each(rejected)('rejects %j', statement => {
    expect(migrationStatementProblem(statement)).not.toBeNull();
    expect(() => assertMigrationList([{ version: 1, statements: [statement] }])).toThrow();
  });

  const accepted = [
    'CREATE TABLE sample_a(id INTEGER PRIMARY KEY, note TEXT)',
    'CREATE TABLE IF NOT EXISTS sample_a(id INTEGER PRIMARY KEY)',
    'CREATE UNIQUE INDEX sample_i ON sample_a(note)',
    'CREATE INDEX sample_i ON sample_a(note)',
    'CREATE VIEW sample_v AS SELECT id FROM sample_a',
    'ALTER TABLE sample_a ADD COLUMN extra TEXT',
    "INSERT INTO sample_a(id, note) VALUES (1, 'delete this later')", // the word inside a literal is data
    'CREATE TABLE sample_k(key TEXT PRIMARY KEY, value TEXT) ;',
  ];
  test.each(accepted)('accepts %j', statement => {
    expect(migrationStatementProblem(statement)).toBeNull();
  });

  test('versions must run 1, 2, 3 with no gap and no empty step', () => {
    expect(() => assertMigrationList([V1, V3])).toThrow();
    expect(() => assertMigrationList([{ version: 1, statements: [] }])).toThrow();
    expect(() => assertMigrationList(ALL)).not.toThrow();
  });
});

describe('released migrations are immutable', () => {
  // Every migration that ships in PRODUCTION_MIGRATIONS must be pinned here by its fingerprint.
  // Editing a released migration changes its fingerprint and fails this test; add a NEW version instead.
  // Migration 1 is pinned from DB-2 on. Until DB-2 is accepted it may still change (debug builds only, no real data): then update this pin.
  const RELEASED_FINGERPRINTS: Record<number, string> = { 1: 'bcc6e90aa3fd3406', 2: '566a5ab2e259330e' };

  test('every production migration is pinned and unchanged', () => {
    expect(PRODUCTION_MIGRATIONS.map(m => [m.version, migrationFingerprint(m)])).toEqual(
      Object.entries(RELEASED_FINGERPRINTS).map(([v, f]) => [Number(v), f]),
    );
  });

  test('the fingerprint is stable and changes with any statement', () => {
    expect(migrationFingerprint(V1)).toBe(migrationFingerprint({ ...V1, statements: [...V1.statements] }));
    expect(migrationFingerprint(V1)).not.toBe(migrationFingerprint({ ...V1, statements: [V1.statements[0], "INSERT INTO sample_a(id, note) VALUES (1, 'seeD')"] }));
    expect(migrationFingerprint(V1)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('the workspace manager runs migrations after unlock and the identity check', () => {
  test('unlock applies the list; a second unlock reuses the connection and changes nothing', async () => {
    const kit = await createKit();
    const manager = kit.make({ migrations: ALL });
    expect(await manager.createWorkspace(REFS_A)).toMatchObject({ ok: true });
    const first = await manager.unlock(REFS_A);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(await version(first.database)).toBe(3);
    }
    expect(await manager.unlock(REFS_A)).toMatchObject({ ok: true });
  });

  test('a database newer than the app is refused with DATABASE_NEWER, kept locked and not used', async () => {
    const kit = await createKit();
    expect(await kit.make({ migrations: ALL }).createWorkspace(REFS_A)).toMatchObject({ ok: true });
    expect(await kit.make({ migrations: ALL }).unlock(REFS_A)).toMatchObject({ ok: true }); // now at version 3
    const older = kit.make({ migrations: [V1] });
    expect(await older.unlock(REFS_A)).toMatchObject({ ok: false, reason: 'DATABASE_NEWER' });
    expect(older.activeWorkspace()).toBeNull();
    const state = (await kit.registry.list())[0].state;
    expect(state).toBe('ACTIVE'); // the workspace state is not damaged by a too-old app
  });

  test('a failing migration returns MIGRATION_FAILED, leaves the version, and a fixed list then succeeds', async () => {
    const kit = await createKit();
    expect(await kit.make({ migrations: [] }).createWorkspace(REFS_A)).toMatchObject({ ok: true });
    const broken: Migration = { version: 1, statements: ['CREATE TABLE sample_a(id INTEGER)', 'INSERT INTO missing(x) VALUES (1)'] };
    const manager = kit.make({ migrations: [broken] });
    expect(await manager.unlock(REFS_A)).toMatchObject({ ok: false, reason: 'MIGRATION_FAILED' });
    const fixed = kit.make({ migrations: [{ version: 1, statements: ['CREATE TABLE sample_a(id INTEGER)'] }] });
    const result = await fixed.unlock(REFS_A);
    expect(result).toMatchObject({ ok: true });
    if (result.ok) {
      expect(await version(result.database)).toBe(1);
    }
  });
});
