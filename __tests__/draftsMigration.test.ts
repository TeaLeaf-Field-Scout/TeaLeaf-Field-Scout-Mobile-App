// Native Keychain replaced by a recording fake (same as workspace.test.ts).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import type { DatabaseValue, LocalDatabase } from '../src/services/storage/LocalDatabase';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { assertMigrationList, migrationFingerprint, migrationStatementProblem, PRODUCTION_MIGRATIONS, runMigrations } from '../src/services/storage/migrations';
import type { Migration } from '../src/services/storage/migrations';
import { MIGRATION_001_DRAFTS_AND_PHOTOS } from '../src/services/storage/schema/migration001';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { makeDraft } from '../test-utils/draftStoreContract';
import { createKit, REFS_A } from '../test-utils/workspaceTestKit';
const makeDraftForStores = () => makeDraft(1, 2);
import type { Kit } from '../test-utils/workspaceTestKit';

beforeEach(() => {
  fakeKeychain.reset();
});

/** Version 1 alone: these tests are about the DB-2 migration, whatever the production list holds today. */
const V1_ONLY = [MIGRATION_001_DRAFTS_AND_PHOTOS];

const version = async (db: LocalDatabase) => Number(Object.values((await db.execute('PRAGMA user_version')).rows[0])[0]);
const names = async (db: LocalDatabase) =>
  (await db.execute("SELECT name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name")).rows.map(r => String(r.name));

/** The DB-1 schema: the identity table and its two triggers that make the row immutable. */
const DB_ONE_NAMES = ['db_identity', 'db_identity_no_delete', 'db_identity_no_update'];

/** A workspace created and unlocked by a DB-1 app: version 0, only db_identity. */
async function dbOneWorkspace(): Promise<{ kit: Kit; db: LocalDatabase }> {
  const kit = await createKit();
  const dbOne = kit.make({ migrations: [] });
  expect(await dbOne.createWorkspace(REFS_A)).toMatchObject({ ok: true });
  const unlocked = await dbOne.unlock(REFS_A);
  if (!unlocked.ok) throw new Error('unlock failed');
  return { kit, db: unlocked.database };
}

const draftSql = 'INSERT INTO capture_draft(id, step, capture_mode, assignment_id, session_json, session_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
const draftRow = (id: string, over: Partial<Record<string, DatabaseValue>> = {}): DatabaseValue[] => {
  const v = { id, step: 'photos', mode: 'specialized', assignment: null, json: '{}', version: 1, created: 1, updated: 1, ...over };
  return [v.id, v.step, v.mode, v.assignment, v.json, v.version, v.created, v.updated] as DatabaseValue[];
};
const photoSql = 'INSERT INTO observation_photo(id, draft_id, observation_id, report_assignment_id, position, file_name, size_bytes, width, height, mime, captured_at, file_state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
const photoRow = (id: string, over: Partial<Record<string, DatabaseValue>> = {}): DatabaseValue[] => {
  const v = { id, draft: 'draft-a', obs: null, rep: null, pos: 1, file: `${id}.jpg`, size: 10, w: 1, h: 1, mime: 'image/jpeg', at: 1, state: 'present', ...over };
  return [v.id, v.draft, v.obs, v.rep, v.pos, v.file, v.size, v.w, v.h, v.mime, v.at, v.state] as DatabaseValue[];
};

describe('migration 1: the upgrade from the DB-1 schema', () => {
  test('a DB-1 database (version 0, db_identity only) is upgraded to version 1 and keeps its identity row', async () => {
    const { db } = await dbOneWorkspace();
    expect(await version(db)).toBe(0);
    expect(await names(db)).toEqual(DB_ONE_NAMES);
    const identityBefore = JSON.stringify((await db.execute('SELECT * FROM db_identity')).rows);

    expect(await runMigrations(db, V1_ONLY)).toEqual({ status: 'ok', from: 0, to: 1 });
    expect(await version(db)).toBe(1);
    expect(await names(db)).toEqual([...DB_ONE_NAMES, 'capture_draft', 'capture_draft_assignment', 'capture_draft_updated', 'observation_photo', 'observation_photo_draft_position'].sort());
    expect(JSON.stringify((await db.execute('SELECT * FROM db_identity')).rows)).toBe(identityBefore);
  });

  test('the DB-2 app unlocks a DB-1 workspace: migration applies, state stays ACTIVE, nothing is recreated', async () => {
    const { kit } = await dbOneWorkspace();
    const before = (await kit.registry.list()).map(r => ({ ...r }));
    const dbTwo = kit.make(); // default migrations: the production list
    const result = await dbTwo.unlock(REFS_A);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(await version(result.database)).toBe(PRODUCTION_MIGRATIONS.length); // 1 (drafts) + 2 (outbox)
    }
    const after = await kit.registry.list();
    expect(after).toHaveLength(before.length);
    expect(after[0].state).toBe('ACTIVE');
    expect(after[0].workspaceId).toBe(before[0].workspaceId);
  });

  test.each([0, 1, 2, 3, 4])('a failure at statement %i rolls everything back: version 0, no tables, identity intact, then a fixed list applies', async failAt => {
    const { db } = await dbOneWorkspace();
    const broken: Migration = {
      version: 1,
      statements: MIGRATION_001_DRAFTS_AND_PHOTOS.statements.map((statement, index) => (index === failAt ? 'INSERT INTO table_that_does_not_exist(x) VALUES (1)' : statement)),
    };
    expect(await runMigrations(db, [broken])).toEqual({ status: 'failed', version: 1 });
    expect(await version(db)).toBe(0);
    expect(await names(db)).toEqual(DB_ONE_NAMES);
    expect((await db.execute('SELECT count(*) AS n FROM db_identity')).rows).toEqual([{ n: 1 }]);
    expect(await runMigrations(db, V1_ONLY)).toEqual({ status: 'ok', from: 0, to: 1 });
  });

  test('migration 1 has exactly the five statements this test knows (a new statement needs a new test)', () => {
    expect(MIGRATION_001_DRAFTS_AND_PHOTOS.statements).toHaveLength(5);
  });

  test('a database newer than the app is refused and left alone', async () => {
    const { db } = await dbOneWorkspace();
    await runMigrations(db, [MIGRATION_001_DRAFTS_AND_PHOTOS, { version: 2, statements: ['ALTER TABLE capture_draft ADD COLUMN later TEXT'] }]);
    expect(await runMigrations(db, V1_ONLY)).toEqual({ status: 'newer', found: 2, supported: 1 });
    expect(await version(db)).toBe(2);
  });

  test('a later version keeps draft and photo rows (ALTER ... ADD COLUMN)', async () => {
    const { db } = await dbOneWorkspace();
    await runMigrations(db, V1_ONLY);
    await db.execute(draftSql, draftRow('draft-a'));
    await db.execute(photoSql, photoRow('p1'));
    expect(await runMigrations(db, [MIGRATION_001_DRAFTS_AND_PHOTOS, { version: 2, statements: ['ALTER TABLE capture_draft ADD COLUMN later TEXT'] }])).toEqual({ status: 'ok', from: 1, to: 2 });
    expect((await db.execute('SELECT id, later FROM capture_draft')).rows).toEqual([{ id: 'draft-a', later: null }]);
    expect((await db.execute('SELECT count(*) AS n FROM observation_photo')).rows).toEqual([{ n: 1 }]);
  });
});

describe('migration 1: the rules the tables enforce', () => {
  async function ready(): Promise<LocalDatabase> {
    const { db } = await dbOneWorkspace();
    await runMigrations(db, V1_ONLY);
    return db;
  }
  const rejects = async (db: LocalDatabase, sql: string, params: DatabaseValue[]) => {
    await expect(db.execute(sql, params)).rejects.toBeDefined();
  };

  test('capture_draft: capture_mode and session_version are checked', async () => {
    const db = await ready();
    await db.execute(draftSql, draftRow('draft-a', { mode: 'normal' }));
    await rejects(db, draftSql, draftRow('draft-b', { mode: 'other' }));
    await rejects(db, draftSql, draftRow('draft-c', { version: 0 }));
    await rejects(db, draftSql, draftRow('draft-a')); // primary key
  });

  test('the assignment index is NOT unique: two drafts may share an assignment (decision D2-9)', async () => {
    const db = await ready();
    await db.execute(draftSql, draftRow('draft-a', { assignment: 'ASG-SYN-1' }));
    await db.execute(draftSql, draftRow('draft-b', { assignment: 'ASG-SYN-1' }));
    expect((await db.execute("SELECT count(*) AS n FROM capture_draft WHERE assignment_id = 'ASG-SYN-1'")).rows).toEqual([{ n: 2 }]);
  });

  test('observation_photo: exactly one owner column must be set', async () => {
    const db = await ready();
    await db.execute(draftSql, draftRow('draft-a'));
    await db.execute(photoSql, photoRow('p1')); // draft owner
    await db.execute(photoSql, photoRow('p2', { draft: null, obs: 'obs-synthetic-1' })); // observation owner (DB-3 shape)
    await db.execute(photoSql, photoRow('p3', { draft: null, rep: 'ASG-SYN-2' })); // report owner (DB-5 shape)
    await rejects(db, photoSql, photoRow('p4', { draft: null })); // no owner
    await rejects(db, photoSql, photoRow('p5', { obs: 'obs-synthetic-1' })); // two owners
  });

  test('observation_photo: file_name is unique; (draft_id, position) is unique; file_state is checked', async () => {
    const db = await ready();
    await db.execute(draftSql, draftRow('draft-a'));
    await db.execute(draftSql, draftRow('draft-b'));
    await db.execute(photoSql, photoRow('p1'));
    await rejects(db, photoSql, photoRow('p2', { file: 'p1.jpg', pos: 2 })); // same file
    await rejects(db, photoSql, photoRow('p3', { pos: 1 })); // same draft and position
    await db.execute(photoSql, photoRow('p4', { draft: 'draft-b', pos: 1 })); // same position, another draft
    await rejects(db, photoSql, photoRow('p5', { pos: 2, state: 'gone' }));
  });

  test('a photo needs its draft (foreign key), and a draft with photos cannot be deleted before them (no cascade)', async () => {
    const db = await ready();
    await rejects(db, photoSql, photoRow('p1', { draft: 'draft-missing' }));
    await db.execute(draftSql, draftRow('draft-a'));
    await db.execute(photoSql, photoRow('p1'));
    await rejects(db, 'DELETE FROM capture_draft WHERE id = ?', ['draft-a']);
    await db.execute('DELETE FROM observation_photo WHERE draft_id = ?', ['draft-a']);
    await db.execute('DELETE FROM capture_draft WHERE id = ?', ['draft-a']);
    expect((await db.execute('SELECT count(*) AS n FROM capture_draft')).rows).toEqual([{ n: 0 }]);
  });

  test('the schema stores no company column, no photo bytes and no minimum or maximum photo count', async () => {
    const db = await ready();
    const columns = (
      await db.execute("SELECT m.name AS tbl, p.name AS col, p.type AS type FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table' AND m.name IN ('capture_draft', 'observation_photo')")
    ).rows;
    const text = JSON.stringify(columns).toLowerCase();
    expect(text).not.toMatch(/company/);
    expect(text).not.toMatch(/"type":"blob"|"col":"(bytes|data|image|content)"/);
    expect(text).not.toMatch(/min_photo|max_photo|required|photo_count/);
    expect(columns.filter(c => c.tbl === 'observation_photo' && /path|uri/.test(String(c.col)))).toEqual([]); // names only
  });
});

/**
 * CHECK A (2026-12-02): DB-3 will add nullable columns to the version-1 tables with ALTER TABLE ... ADD COLUMN (correction
 * drafts, server image ids). This proves the validator and the runner accept that on the version-1 tables, that the version-1
 * fingerprint pin is unaffected, and that the draft stores keep working on the changed tables.
 */
describe('a later additive step on the version-1 tables (synthetic version 2, the shape DB-3 will use)', () => {
  const SYNTHETIC_V2: Migration = {
    version: 2,
    statements: [
      'ALTER TABLE capture_draft ADD COLUMN observation_id TEXT',
      'ALTER TABLE capture_draft ADD COLUMN correction_id TEXT',
      'ALTER TABLE capture_draft ADD COLUMN correction_version INTEGER',
      'ALTER TABLE capture_draft ADD COLUMN base_revision INTEGER',
      'ALTER TABLE observation_photo ADD COLUMN server_image_id TEXT',
      'CREATE INDEX capture_draft_correction ON capture_draft(correction_id, correction_version)',
    ],
  };
  const list = [MIGRATION_001_DRAFTS_AND_PHOTOS, SYNTHETIC_V2];

  test('the validator accepts every statement, and the two-step list is valid', () => {
    for (const statement of SYNTHETIC_V2.statements) {
      expect(migrationStatementProblem(statement)).toBeNull();
    }
    expect(() => assertMigrationList(list)).not.toThrow();
  });

  test('the version-1 fingerprint pin is unchanged and still catches an edit to version 1', () => {
    expect(migrationFingerprint(PRODUCTION_MIGRATIONS[0])).toBe('bcc6e90aa3fd3406');
    expect(migrationFingerprint(list[0])).toBe('bcc6e90aa3fd3406'); // a later step does not move it
    const edited: Migration = { ...MIGRATION_001_DRAFTS_AND_PHOTOS, statements: [...MIGRATION_001_DRAFTS_AND_PHOTOS.statements.slice(0, 4), 'CREATE INDEX capture_draft_assignment ON capture_draft(assignment_id, step)'] };
    expect(migrationFingerprint(edited)).not.toBe('bcc6e90aa3fd3406');
  });

  test('applies on a version-1 database that holds drafts and photos: rows kept, new columns NULL, constraints still hold', async () => {
    const { db } = await dbOneWorkspace();
    await runMigrations(db, V1_ONLY);
    await db.execute(draftSql, draftRow('draft-a', { assignment: 'ASG-SYN-1' }));
    await db.execute(photoSql, photoRow('p1'));
    expect(await runMigrations(db, list)).toEqual({ status: 'ok', from: 1, to: 2 });
    expect(await version(db)).toBe(2);
    expect((await db.execute('SELECT id, assignment_id, observation_id, correction_id, correction_version, base_revision FROM capture_draft')).rows).toEqual([
      { id: 'draft-a', assignment_id: 'ASG-SYN-1', observation_id: null, correction_id: null, correction_version: null, base_revision: null },
    ]);
    expect((await db.execute('SELECT id, server_image_id FROM observation_photo')).rows).toEqual([{ id: 'p1', server_image_id: null }]);
    // The version-1 rules still hold: exactly one owner, unique file name.
    await expect(db.execute(photoSql, photoRow('p2', { draft: null }))).rejects.toBeDefined();
    await expect(db.execute(photoSql, photoRow('p3', { file: 'p1.jpg', pos: 2 }))).rejects.toBeDefined();
    // And a correction draft's columns can be written.
    await db.execute('UPDATE capture_draft SET observation_id = ?, correction_id = ?, correction_version = ?, base_revision = ? WHERE id = ?', ['obs-synthetic-1', 'COR-SYN-1', 2, 1, 'draft-a']);
    expect((await db.execute('SELECT correction_version FROM capture_draft')).rows).toEqual([{ correction_version: 2 }]);
  });

  test('the DB-2 draft stores keep working on the changed tables (save, load, remove, discard)', async () => {
    const { db } = await dbOneWorkspace();
    await runMigrations(db, list);
    const stores = new SqlDraftStores(() => db);
    const draft = makeDraftForStores();
    expect(await stores.draftStore.save(draft)).toEqual({ status: 'saved', removedFiles: [] });
    expect(await stores.draftStore.load(draft.id)).toEqual({ status: 'found', draft });
    expect(await stores.photoStore.remove(draft.photos[0].id)).toEqual({ status: 'saved', fileName: draft.photos[0].fileName });
    expect(await stores.draftStore.discard(draft.id)).toMatchObject({ status: 'saved' });
    expect(await stores.draftStore.list()).toEqual({ status: 'loaded', drafts: [], unreadable: [] });
  });

  test('a NOT NULL column without a default passes the validator but fails in SQLite on a table with rows: reported as failed, version 1 and the row intact', async () => {
    const { db } = await dbOneWorkspace();
    await runMigrations(db, V1_ONLY);
    await db.execute(draftSql, draftRow('draft-a')); // with rows present SQLite refuses a NOT NULL column that has no default
    const bad: Migration = { version: 2, statements: ['ALTER TABLE capture_draft ADD COLUMN later TEXT NOT NULL'] };
    expect(migrationStatementProblem(bad.statements[0])).toBeNull(); // the validator checks the shape, not SQLite's own rule
    expect(await runMigrations(db, [MIGRATION_001_DRAFTS_AND_PHOTOS, bad])).toEqual({ status: 'failed', version: 2 });
    expect(await version(db)).toBe(1);
    expect((await db.execute('SELECT count(*) AS n FROM capture_draft')).rows).toEqual([{ n: 1 }]);
  });
});
