import { isSQLCipher, open } from '@op-engineering/op-sqlite';
import type { DB } from '@op-engineering/op-sqlite';
import { DatabaseError, SQLITE_CANTOPEN, SQLITE_NOTADB, sqliteCodeOf } from './databaseErrors';
import type { DatabaseValue } from './LocalDatabase';
import type { FileProbe, SqliteConnection, SqliteDriver, SqliteQueryResult } from './sqliteDriver';

/**
 * SqliteDriver backed by @op-engineering/op-sqlite 19.0.5 with SQLCipher
 * (enabled by `"op-sqlite": {"sqlcipher": true}` in package.json).
 *
 * Verified on device in M2-0: `encryptionKey` takes SQLCipher raw syntax
 * `x'<64 hex>'`; an empty or missing key silently opens PLAINTEXT SQLite and a
 * missing file is created unless `failOnCreate` is set. This driver therefore
 * never passes an empty key (the adapter validates keys first) and sets
 * `failOnCreate: true` for every open of an existing database. The files live
 * in the app-private databases directory (op-sqlite default location).
 */

function rowsOf(result: unknown): Record<string, DatabaseValue>[] {
  const rows = (result as { rows?: unknown })?.rows;
  if (Array.isArray(rows)) {
    return rows as Record<string, DatabaseValue>[];
  }
  const legacy = (rows as { _array?: unknown } | undefined)?._array;
  return Array.isArray(legacy) ? (legacy as Record<string, DatabaseValue>[]) : [];
}

function wrap(db: DB): SqliteConnection {
  return {
    async execute(statement, params): Promise<SqliteQueryResult> {
      const result = await db.execute(statement, params as never);
      return {
        rows: rowsOf(result),
        rowsAffected: typeof result?.rowsAffected === 'number' ? result.rowsAffected : 0,
      };
    },
    close() {
      db.close();
    },
  };
}

export class OpSqliteDriver implements SqliteDriver {
  isSqlCipher(): boolean {
    return isSQLCipher();
  }

  openExisting(name: string, rawKey: string): SqliteConnection {
    return wrap(open({ name, encryptionKey: rawKey, failOnCreate: true }));
  }

  openNew(name: string, rawKey: string): SqliteConnection {
    return wrap(open({ name, encryptionKey: rawKey }));
  }

  async probeUnkeyed(name: string): Promise<FileProbe> {
    let db: DB;
    try {
      db = open({ name, failOnCreate: true, readOnly: true });
    } catch (error) {
      if (sqliteCodeOf(error) === SQLITE_CANTOPEN) {
        return 'absent';
      }
      throw new DatabaseError('OPEN_FAILED', 'The database file could not be inspected.');
    }
    try {
      await db.execute('SELECT count(*) AS n FROM sqlite_master');
      return 'plaintext';
    } catch (error) {
      if (sqliteCodeOf(error) === SQLITE_NOTADB) {
        return 'locked';
      }
      throw new DatabaseError('OPEN_FAILED', 'The database file could not be inspected.');
    } finally {
      try {
        db.close();
      } catch {
        // The probe result is what matters.
      }
    }
  }
}
