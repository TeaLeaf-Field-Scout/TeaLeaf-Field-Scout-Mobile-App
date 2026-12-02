/**
 * Typed failures of the encrypted local database layer.
 *
 * Messages are fixed strings chosen here. They never contain a key, key
 * material, SQL text or row data, so an error can be logged or shown safely.
 * `sqliteCode` carries the SQLite result code when SQLite produced the failure.
 */
export type DatabaseErrorCode =
  // Key problems (raised before any database file is touched).
  | 'KEY_MISSING'
  | 'KEY_EMPTY'
  | 'KEY_MALFORMED'
  | 'KEY_WRONG_LENGTH'
  | 'KEY_WEAK'
  | 'KEY_UNAVAILABLE'
  | 'RANDOM_UNAVAILABLE'
  // The build or runtime cannot provide SQLCipher.
  | 'CIPHER_UNAVAILABLE'
  // File-level outcomes.
  | 'INVALID_NAME'
  | 'NOT_FOUND'
  | 'ALREADY_EXISTS'
  | 'PLAINTEXT_DETECTED'
  | 'LOCKED_OR_CORRUPT'
  | 'FOREIGN_DATABASE'
  | 'OPEN_FAILED'
  | 'INTEGRITY_FAILED'
  // Use of an open database.
  | 'NOT_OPEN'
  | 'LOCKED'
  | 'STATEMENT_REJECTED'
  | 'INVALID_PARAMETER'
  | 'QUERY_FAILED'
  | 'TRANSACTION_CLOSED'
  | 'TRANSACTION_FAILED';

export class DatabaseError extends Error {
  readonly code: DatabaseErrorCode;
  /** SQLite primary result code, when SQLite produced the failure. */
  readonly sqliteCode?: number;

  constructor(code: DatabaseErrorCode, message: string, sqliteCode?: number) {
    super(message);
    this.name = 'DatabaseError';
    this.code = code;
    this.sqliteCode = sqliteCode;
    Object.setPrototypeOf(this, DatabaseError.prototype);
  }
}

/** SQLite result codes this layer branches on. */
export const SQLITE_CANTOPEN = 14;
export const SQLITE_NOTADB = 26;

/**
 * Reads the SQLite primary result code from an error thrown by the driver.
 * Open failures carry it only inside the message ("... (code 14, ...)"),
 * query failures also expose a numeric `code` property.
 */
export function sqliteCodeOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const withCode = error as { code?: unknown; message?: unknown };
  if (typeof withCode.code === 'number') {
    return withCode.code;
  }
  if (typeof withCode.message === 'string') {
    const match = /\(code (\d+)/.exec(withCode.message);
    if (match) {
      return Number(match[1]);
    }
  }
  return undefined;
}
