import type { LocalDatabase } from './LocalDatabase';
import { MIGRATION_001_DRAFTS_AND_PHOTOS } from './schema/migration001';
import { MIGRATION_002_OUTBOX } from './schema/migration002';

/**
 * Migration runner: `PRAGMA user_version` plus an ordered list of
 * `{ version, statements }`. No library.
 *
 * Rules (each covered by tests):
 * - One transaction per version; `user_version` is set inside it, so a failure
 *   rolls back both the statements and the version.
 * - NEVER destructive. Only these statements are accepted: CREATE TABLE,
 *   CREATE [UNIQUE] INDEX, CREATE VIEW, ALTER TABLE ... ADD COLUMN, INSERT.
 *   DROP, DELETE, TRUNCATE, UPDATE, REPLACE and `INSERT OR REPLACE` are rejected
 *   before anything runs. A change that needs a rebuild creates a new table,
 *   copies, verifies the counts, and keeps the old table.
 * - A database NEWER than the list is refused: nothing is changed, nothing is
 *   written, and the caller must not use it.
 * - Released migrations are immutable: `migrationFingerprint` lets a test pin
 *   each one.
 * - The runner owns `user_version` and the transaction; a migration may not
 *   touch either.
 *
 * Version 0 is a database with only `db_identity`. Version 1 is DB-2 (drafts and
 * photos). The debug dev entry has its own synthetic list, which is never part of
 * a release bundle.
 */

export interface Migration {
  /** 1, 2, 3 ... with no gaps. */
  version: number;
  statements: readonly string[];
}

export type MigrationResult =
  | { status: 'ok'; from: number; to: number }
  | { status: 'newer'; found: number; supported: number }
  | { status: 'failed'; version: number }
  | { status: 'invalid_list' };

/** The migrations of the production schema, in order. Each phase adds only its own tables. */
export const PRODUCTION_MIGRATIONS: readonly Migration[] = [MIGRATION_001_DRAFTS_AND_PHOTOS, MIGRATION_002_OUTBOX];

const ALLOWED = [
  /^create\s+table\s/i,
  /^create\s+(unique\s+)?index\s/i,
  /^create\s+view\s/i,
  /^alter\s+table\s+\S+\s+add\s+column\s/i,
  /^insert\s+into\s/i,
];
const FORBIDDEN_WORDS = /\b(drop|delete|truncate|update|replace|attach|detach|begin|commit|rollback|savepoint|release|vacuum|user_version)\b/i;

/** Why a statement is not acceptable in a migration, or null when it is. */
export function migrationStatementProblem(statement: string): string | null {
  const text = statement.trim();
  if (!ALLOWED.some(rule => rule.test(text))) {
    return 'only CREATE TABLE/INDEX/VIEW, ALTER TABLE ADD COLUMN and INSERT are allowed';
  }
  // String literals and quoted names are removed before the word check, so a value like 'delete' is fine.
  const bare = text.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]/g, "''");
  if (FORBIDDEN_WORDS.test(bare)) {
    return 'destructive or runner-owned keyword';
  }
  if (bare.includes(';') && bare.trim().replace(/;$/, '').includes(';')) {
    return 'one statement per entry';
  }
  return null;
}

/** Throws if the list is not contiguous from 1 or holds an unacceptable statement. */
export function assertMigrationList(list: readonly Migration[]): void {
  list.forEach((migration, index) => {
    if (migration.version !== index + 1 || !Number.isInteger(migration.version)) {
      throw new Error('Migration versions must be 1, 2, 3 ... with no gaps.');
    }
    if (migration.statements.length === 0) {
      throw new Error(`Migration ${migration.version} has no statements.`);
    }
    for (const statement of migration.statements) {
      const problem = migrationStatementProblem(statement);
      if (problem) {
        throw new Error(`Migration ${migration.version} is not additive: ${problem}.`);
      }
    }
  });
}

/* eslint-disable no-bitwise -- FNV-1a hashing */
/** Deterministic fingerprint (FNV-1a, two seeds) of one migration, to pin released ones in a test. */
export function migrationFingerprint(migration: Migration): string {
  const text = `${migration.version}\n${migration.statements.join('\n;\n')}`;
  const hash = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return hash(2166136261) + hash(374761393);
}
/* eslint-enable no-bitwise */

async function readVersion(db: LocalDatabase): Promise<number | null> {
  const row = (await db.execute('PRAGMA user_version')).rows[0];
  const value = row ? Number(Object.values(row)[0]) : NaN;
  return Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * Brings the database to the newest version in the list. Run after unlock and
 * the identity check. Returns a result; it only throws for an invalid list
 * (a programming error caught by tests, never by a user's data).
 */
export async function runMigrations(
  db: LocalDatabase,
  list: readonly Migration[] = PRODUCTION_MIGRATIONS,
): Promise<MigrationResult> {
  try {
    assertMigrationList(list);
  } catch {
    return { status: 'invalid_list' };
  }
  const supported = list.length;
  const start = await readVersion(db).catch(() => null);
  if (start === null) {
    return { status: 'failed', version: 0 };
  }
  if (start > supported) {
    return { status: 'newer', found: start, supported };
  }
  for (const migration of list.slice(start)) {
    try {
      await db.transaction(async tx => {
        for (const statement of migration.statements) {
          await tx.execute(statement);
        }
        await tx.execute(`PRAGMA user_version = ${migration.version}`);
      });
    } catch {
      return { status: 'failed', version: migration.version };
    }
    if ((await readVersion(db).catch(() => null)) !== migration.version) {
      return { status: 'failed', version: migration.version };
    }
  }
  return { status: 'ok', from: start, to: supported };
}
