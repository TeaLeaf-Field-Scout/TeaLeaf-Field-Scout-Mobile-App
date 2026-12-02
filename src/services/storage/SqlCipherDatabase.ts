import {
  DatabaseError,
  SQLITE_CANTOPEN,
  SQLITE_NOTADB,
  sqliteCodeOf,
} from './databaseErrors';
import { DatabaseKey, redactKey } from './databaseKey';
import type {
  DatabaseResult,
  DatabaseTransaction,
  DatabaseValue,
  LocalDatabase,
} from './LocalDatabase';
import type { FileProbe, SqliteConnection, SqliteDriver } from './sqliteDriver';
import { assertStatementAllowed } from './statementGuard';

/**
 * Encrypted (SQLCipher) implementation of LocalDatabase.
 *
 * Security policy, all enforced here and independent of the SQLite engine:
 * 1. The key is validated (exactly 64 hex characters -> raw `x'<hex>'`) before
 *    every open. Missing, empty, malformed and wrongly sized keys are rejected
 *    before the file is touched.
 * 2. The engine must be SQLCipher; otherwise open fails (never plaintext).
 * 3. An existing database is opened only through `openExisting`
 *    (failOnCreate). `open()` can never create a file; creation is the
 *    separate, explicit `createEncryptedDatabase`.
 * 4. After opening, the connection is verified (see verifyEncryptedConnection).
 *    On any failure the connection is closed and the file is left untouched:
 *    this layer never deletes, truncates, renames or re-keys a file.
 * 5. Keys are never logged, stored on this object, or put in errors.
 */

/** PRAGMA application_id written into every database this app creates ("TLFS"). */
export const TEALEAF_APPLICATION_ID = 0x544c4653;

const DB_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.db$/;

export function assertValidDatabaseName(name: unknown): asserts name is string {
  if (typeof name !== 'string' || !DB_NAME.test(name) || name.includes('..')) {
    throw new DatabaseError(
      'INVALID_NAME',
      'The database name must be a plain file name ending in .db.',
    );
  }
}

function firstValue(rows: Record<string, DatabaseValue>[]): DatabaseValue | undefined {
  const row = rows[0];
  return row ? (Object.values(row)[0] as DatabaseValue) : undefined;
}

function toDriverParams(params: DatabaseValue[] | undefined): DatabaseValue[] {
  return (params ?? []).map(value => {
    if (value === undefined) {
      throw new DatabaseError('INVALID_PARAMETER', 'A statement parameter is undefined.');
    }
    if (typeof value === 'boolean') {
      return value ? 1 : 0;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new DatabaseError('INVALID_PARAMETER', 'A statement parameter is not a finite number.');
    }
    return value;
  });
}

async function run(
  conn: SqliteConnection,
  statement: string,
  params?: DatabaseValue[],
): Promise<DatabaseResult> {
  const driverParams = toDriverParams(params);
  try {
    const result = await conn.execute(statement, driverParams);
    return { rows: result.rows, rowsAffected: result.rowsAffected };
  } catch (error) {
    const code = sqliteCodeOf(error);
    if (code === SQLITE_NOTADB) {
      throw new DatabaseError(
        'LOCKED_OR_CORRUPT',
        'The database cannot be read with this key (wrong key or damaged file).',
        code,
      );
    }
    throw new DatabaseError('QUERY_FAILED', 'The database statement failed.', code);
  }
}

function closeQuietly(conn: SqliteConnection | null) {
  try {
    conn?.close();
  } catch {
    // Nothing useful to do; the failure being reported is the original one.
  }
}

/**
 * Checks run right after opening an encrypted database, in this order:
 * 1. `PRAGMA cipher_version` is a non-empty string (SQLCipher really is active).
 * 2. A read of sqlite_master succeeds. This is the actual key check: with a
 *    wrong key, no key, or a plaintext file the first read fails with
 *    SQLITE_NOTADB (26); open() itself does not fail.
 * 3. `cipher_plaintext_header_size` is 0 (no part of the header is exposed).
 * 4. `application_id` is this app's id (a different SQLCipher database is
 *    refused instead of adopted).
 * 5. Connection settings: foreign keys on, WAL, full synchronous.
 * Throws DatabaseError; the caller closes the connection.
 */
async function verifyEncryptedConnection(conn: SqliteConnection): Promise<void> {
  const version = firstValue((await run(conn, 'PRAGMA cipher_version')).rows);
  if (typeof version !== 'string' || version.length === 0) {
    throw new DatabaseError('CIPHER_UNAVAILABLE', 'SQLCipher did not report a cipher version.');
  }
  await run(conn, 'SELECT count(*) AS n FROM sqlite_master');
  const header = Number(firstValue((await run(conn, 'PRAGMA cipher_plaintext_header_size')).rows));
  if (header !== 0) {
    throw new DatabaseError('PLAINTEXT_DETECTED', 'The database exposes a plaintext header.');
  }
  const appId = Number(firstValue((await run(conn, 'PRAGMA application_id')).rows));
  if (appId !== TEALEAF_APPLICATION_ID) {
    throw new DatabaseError(
      'FOREIGN_DATABASE',
      'The file is not a TeaLeaf database (application id mismatch).',
    );
  }
  await applyConnectionSettings(conn);
}

async function applyConnectionSettings(conn: SqliteConnection): Promise<void> {
  await run(conn, 'PRAGMA foreign_keys = ON');
  await run(conn, 'PRAGMA journal_mode = WAL');
  await run(conn, 'PRAGMA synchronous = FULL');
}

function mapOpenError(error: unknown, key: DatabaseKey): DatabaseError {
  if (error instanceof DatabaseError) {
    return error;
  }
  const code = sqliteCodeOf(error);
  if (code === SQLITE_CANTOPEN) {
    return new DatabaseError('NOT_FOUND', 'The database file does not exist.', code);
  }
  const raw = typeof (error as { message?: unknown })?.message === 'string'
    ? (error as { message: string }).message
    : '';
  // Never forward driver text unredacted; it is not expected to hold the key.
  return new DatabaseError(
    'OPEN_FAILED',
    `The database could not be opened.${raw ? ` (${redactKey(raw, key).slice(0, 160)})` : ''}`,
    code,
  );
}

async function resolveKey(provider: () => Promise<unknown> | unknown): Promise<DatabaseKey> {
  let value: unknown;
  try {
    value = await provider();
  } catch (error) {
    if (error instanceof DatabaseError) {
      throw error;
    }
    throw new DatabaseError('KEY_UNAVAILABLE', 'The database key could not be retrieved.');
  }
  return DatabaseKey.fromHex(value);
}

function requireCipher(driver: SqliteDriver) {
  if (!driver.isSqlCipher()) {
    throw new DatabaseError(
      'CIPHER_UNAVAILABLE',
      'The SQLite engine is not SQLCipher; refusing to use an unencrypted database.',
    );
  }
}

/** Looks at a file with no key, read-only, without ever creating it. */
export async function inspectDatabaseFile(driver: SqliteDriver, name: string): Promise<FileProbe> {
  assertValidDatabaseName(name);
  return driver.probeUnkeyed(name);
}

/**
 * The ONLY way to create a database. Refuses (ALREADY_EXISTS) if any file of
 * that name exists, so it can never overwrite or re-key anything. The new file
 * is encrypted with the given key from its first byte, stamped with the
 * application id, then closed, reopened with the key and re-verified.
 *
 * If a step fails after the file exists, the partial file is left in place
 * (never deleted); retrying the same name then reports ALREADY_EXISTS, so the
 * caller must choose a new name (a new generation).
 */
export async function createEncryptedDatabase(
  driver: SqliteDriver,
  name: string,
  keyInput: unknown,
): Promise<void> {
  assertValidDatabaseName(name);
  const key = DatabaseKey.fromHex(keyInput);
  requireCipher(driver);

  if ((await driver.probeUnkeyed(name)) !== 'absent') {
    throw new DatabaseError('ALREADY_EXISTS', 'A database with this name already exists.');
  }

  let conn: SqliteConnection | null = null;
  try {
    conn = driver.openNew(name, key.toSqlcipherRawKey());
    const version = firstValue((await run(conn, 'PRAGMA cipher_version')).rows);
    if (typeof version !== 'string' || version.length === 0) {
      throw new DatabaseError('CIPHER_UNAVAILABLE', 'SQLCipher did not report a cipher version.');
    }
    await run(conn, `PRAGMA application_id = ${TEALEAF_APPLICATION_ID}`);
    await applyConnectionSettings(conn);
  } catch (error) {
    closeQuietly(conn);
    throw error instanceof DatabaseError ? error : mapOpenError(error, key);
  }
  closeQuietly(conn);

  // Prove the file is encrypted and readable with this key.
  let check: SqliteConnection | null = null;
  try {
    check = driver.openExisting(name, key.toSqlcipherRawKey());
    await verifyEncryptedConnection(check);
  } catch (error) {
    throw error instanceof DatabaseError ? error : mapOpenError(error, key);
  } finally {
    closeQuietly(check);
  }
}

export interface SqlCipherDatabaseOptions {
  /** Plain file name, e.g. `ws_ab12.db`. The file must already exist. */
  name: string;
  driver: SqliteDriver;
  /**
   * Supplies the 64-hex key for each open (e.g. from the Keychain). Called on
   * every open; the key is not kept by this object.
   */
  keyProvider: () => Promise<unknown> | unknown;
}

export interface IntegrityReport {
  ok: boolean;
  /** Number of problems reported by cipher_integrity_check. */
  cipherProblems: number;
  /** Result of quick_check ('ok' when healthy). */
  quickCheck: string;
}

function lockedError(): DatabaseError {
  return new DatabaseError('LOCKED', 'The database is locked.');
}

export class SqlCipherDatabase implements LocalDatabase {
  readonly isConfigured = true;

  private conn: SqliteConnection | null = null;
  private opening: Promise<void> | null = null;
  // Containment (DB-0): a locked database stays OPEN but refuses every call.
  private locked = false;
  // Serialises statements and transactions on the single connection.
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: SqlCipherDatabaseOptions) {}

  open(): Promise<void> {
    if (this.conn) {
      return Promise.resolve();
    }
    if (!this.opening) {
      this.opening = this.doOpen().finally(() => {
        this.opening = null;
      });
    }
    return this.opening;
  }

  private async doOpen(): Promise<void> {
    const { name, driver, keyProvider } = this.options;
    assertValidDatabaseName(name);
    const key = await resolveKey(keyProvider);
    requireCipher(driver);

    let conn: SqliteConnection;
    try {
      conn = driver.openExisting(name, key.toSqlcipherRawKey());
    } catch (error) {
      throw mapOpenError(error, key);
    }

    try {
      await verifyEncryptedConnection(conn);
    } catch (error) {
      closeQuietly(conn);
      if (error instanceof DatabaseError && error.code === 'LOCKED_OR_CORRUPT') {
        // Tell "wrong key / damaged" apart from "this is actually plaintext".
        if ((await driver.probeUnkeyed(name)) === 'plaintext') {
          throw new DatabaseError(
            'PLAINTEXT_DETECTED',
            'The file is a plaintext database, not an encrypted one.',
            error.sqliteCode,
          );
        }
      }
      throw error instanceof DatabaseError ? error : mapOpenError(error, key);
    }
    this.conn = conn;
  }

  /** True while a connection is held (locked or not). */
  isOpen(): boolean {
    return this.conn !== null;
  }

  /**
   * Refuses every new call from now on but does NOT close the connection
   * (DB-0 containment: a workspace connection is never closed during the
   * app's life). Work already queued finishes first; the returned promise
   * resolves when the queue is drained.
   */
  async lock(): Promise<void> {
    this.locked = true;
    await this.enqueue(async () => undefined);
  }

  /** Allows calls again. The caller has re-checked access (gate and key) first. */
  resume(): void {
    this.locked = false;
  }

  /**
   * Closes the connection. Only for a database that never ran workspace work
   * (a failed unlock, a verification). The workspace connection is locked, not
   * closed. The driver keeps the handle either way.
   */
  async close(): Promise<void> {
    if (this.opening) {
      await this.opening.catch(() => undefined);
    }
    await this.enqueue(async () => {
      closeQuietly(this.conn);
      this.conn = null;
    });
  }

  execute(statement: string, params?: DatabaseValue[]): Promise<DatabaseResult> {
    if (this.locked) {
      return Promise.reject(lockedError());
    }
    return this.enqueue(async () => {
      assertStatementAllowed(statement);
      return run(this.requireConn(), statement, params);
    });
  }

  transaction<T>(work: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    if (this.locked) {
      return Promise.reject(lockedError());
    }
    return this.enqueue(async () => {
      const conn = this.requireConn();
      await this.control(conn, 'BEGIN IMMEDIATE');
      let active = true;
      const tx: DatabaseTransaction = {
        execute: async (statement, params) => {
          if (!active) {
            throw new DatabaseError(
              'TRANSACTION_CLOSED',
              'The transaction has already finished.',
            );
          }
          assertStatementAllowed(statement);
          return run(conn, statement, params);
        },
      };

      let result: T;
      try {
        result = await work(tx);
      } catch (error) {
        active = false;
        await this.rollback(conn);
        throw error;
      }
      active = false;
      try {
        await conn.execute('COMMIT');
      } catch (error) {
        await this.rollback(conn);
        throw new DatabaseError(
          'TRANSACTION_FAILED',
          'The transaction could not be committed and was rolled back.',
          sqliteCodeOf(error),
        );
      }
      return result;
    });
  }

  /**
   * Deep checks, for startup or diagnostics (not run on every open because
   * they scan the whole file): `cipher_integrity_check` must return no rows and
   * `quick_check` must return 'ok'.
   */
  integrityCheck(): Promise<IntegrityReport> {
    if (this.locked) {
      return Promise.reject(lockedError());
    }
    return this.enqueue(async () => {
      const conn = this.requireConn();
      const cipher = (await run(conn, 'PRAGMA cipher_integrity_check')).rows;
      const quick = String(firstValue((await run(conn, 'PRAGMA quick_check')).rows));
      return { ok: cipher.length === 0 && quick === 'ok', cipherProblems: cipher.length, quickCheck: quick };
    });
  }

  private requireConn(): SqliteConnection {
    if (!this.conn) {
      throw new DatabaseError('NOT_OPEN', 'The database is not open.');
    }
    return this.conn;
  }

  private async control(conn: SqliteConnection, statement: string) {
    try {
      await conn.execute(statement);
    } catch (error) {
      throw new DatabaseError(
        'TRANSACTION_FAILED',
        'The transaction could not be started.',
        sqliteCodeOf(error),
      );
    }
  }

  /** If even ROLLBACK fails the connection state is unknown: close it. */
  private async rollback(conn: SqliteConnection) {
    try {
      await conn.execute('ROLLBACK');
    } catch {
      closeQuietly(conn);
      this.conn = null;
    }
  }

  private enqueue<R>(task: () => Promise<R>): Promise<R> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }
}
