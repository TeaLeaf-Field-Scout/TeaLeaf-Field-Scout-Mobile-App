import type { DatabaseValue } from './LocalDatabase';

/**
 * The narrow port between the database adapter and a SQLite engine.
 *
 * It exists so the fail-closed policy (key validation, no plaintext, no
 * silent creation) lives in one engine-independent place, and so it can be
 * tested against a JS SQLite double. The real engine is OpSqliteDriver.
 *
 * The port makes creation structural: an existing database can only be opened
 * with `openExisting` (which must never create a file), and a new one only
 * with `openNew`. Keys arrive in SQLCipher raw syntax and are never empty.
 */

export interface SqliteQueryResult {
  rows: Record<string, DatabaseValue>[];
  rowsAffected: number;
}

export interface SqliteConnection {
  execute(statement: string, params?: DatabaseValue[]): Promise<SqliteQueryResult>;
  close(): void;
}

/**
 * What an UNKEYED, read-only look at a file found:
 * - absent: no such file
 * - plaintext: readable without a key (an unexpected plaintext, or empty, database)
 * - locked: exists but cannot be read without a key (the expected encrypted state)
 */
export type FileProbe = 'absent' | 'plaintext' | 'locked';

export interface SqliteDriver {
  /** Whether the running SQLite engine is SQLCipher. */
  isSqlCipher(): boolean;
  /** Opens an EXISTING database with a raw key; must fail instead of creating a file. */
  openExisting(name: string, rawKey: string): SqliteConnection;
  /** Creates a new keyed database file (the caller has already proven it is absent). */
  openNew(name: string, rawKey: string): SqliteConnection;
  /** The only unkeyed access: a read-only classification that never creates a file. */
  probeUnkeyed(name: string): Promise<FileProbe>;
}
