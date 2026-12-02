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
 *
 * CONTAINMENT (DB-0, permanent): op-sqlite 19.0.5 aborts the process when a
 * handle is garbage collected after it was used ("WorkerThread::shutdown()
 * called from its own thread"). Every handle opened here is therefore pushed
 * into a module-level array that is never cleared, closed or not. The driver
 * never uses prepareStatement, reactiveExecute or executeBatch (a test scans
 * for them). A handle is only ever closed by the caller when it ran no queued
 * work; the workspace connection is never closed (see WorkspaceManager).
 */

/** Every handle ever opened by this module. Never cleared, on purpose. */
const retainedHandles: DB[] = [];

/** How many handles are retained (diagnostics and tests). */
export function retainedHandleCount(): number {
  return retainedHandles.length;
}

function openRetained(options: Parameters<typeof open>[0]): DB {
  const db = open(options);
  retainedHandles.push(db);
  return db;
}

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
    return wrap(openRetained({ name, encryptionKey: rawKey, failOnCreate: true }));
  }

  openNew(name: string, rawKey: string): SqliteConnection {
    return wrap(openRetained({ name, encryptionKey: rawKey }));
  }

  async probeUnkeyed(name: string): Promise<FileProbe> {
    let db: DB;
    try {
      db = openRetained({ name, failOnCreate: true, readOnly: true });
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
