/**
 * Local database adapter boundary.
 *
 * Features depend on this interface only. The approved future implementation
 * is SQLite via @op-engineering/op-sqlite with SQLCipher, which is NOT
 * installed or configured in Phase 1. No schema, SQL or keys live here.
 */

export type DatabaseValue = string | number | boolean | null | ArrayBuffer;

export type DatabaseRow = Record<string, DatabaseValue>;

export interface DatabaseResult {
  rows: DatabaseRow[];
  rowsAffected: number;
}

export interface DatabaseTransaction {
  execute(statement: string, params?: DatabaseValue[]): Promise<DatabaseResult>;
}

export interface LocalDatabase {
  /** Whether a real database implementation is available. */
  readonly isConfigured: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  execute(statement: string, params?: DatabaseValue[]): Promise<DatabaseResult>;
  transaction<T>(work: (tx: DatabaseTransaction) => Promise<T>): Promise<T>;
}

export class DatabaseNotConfiguredError extends Error {
  constructor(message = 'Local database is not configured.') {
    super(message);
    this.name = 'DatabaseNotConfiguredError';
    Object.setPrototypeOf(this, DatabaseNotConfiguredError.prototype);
  }
}
