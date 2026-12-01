import {
  DatabaseNotConfiguredError,
  DatabaseResult,
  DatabaseTransaction,
  LocalDatabase,
} from './LocalDatabase';

/**
 * Phase 1 stand-in: every operation rejects with DatabaseNotConfiguredError.
 * It never creates files, tables or fake persistence.
 */
export class UnavailableDatabase implements LocalDatabase {
  readonly isConfigured = false;

  open(): Promise<void> {
    return Promise.reject(new DatabaseNotConfiguredError());
  }

  close(): Promise<void> {
    return Promise.reject(new DatabaseNotConfiguredError());
  }

  execute(): Promise<DatabaseResult> {
    return Promise.reject(new DatabaseNotConfiguredError());
  }

  transaction<T>(_work: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    return Promise.reject(new DatabaseNotConfiguredError());
  }
}
