import { DatabaseError } from '../src/services/storage/databaseErrors';
import type { DatabaseTransaction, LocalDatabase } from '../src/services/storage/LocalDatabase';
import { createKit, REFS_A } from './workspaceTestKit';

/**
 * The real adapter over sql.js with the production migrations applied (so the DB-2 tables exist), wrapped so a test can
 * inject a failing transaction. TESTS ONLY. The caller must mock `react-native-keychain` with the fake.
 */
export class FaultyDatabase implements LocalDatabase {
  readonly isConfigured = true;
  failNext: 'storageFull' | 'failed' | null = null;
  constructor(readonly inner: LocalDatabase) {}
  open = () => this.inner.open();
  close = () => this.inner.close();
  execute: LocalDatabase['execute'] = (statement, params) => this.inner.execute(statement, params);
  transaction<T>(work: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    if (this.failNext) {
      const kind = this.failNext;
      this.failNext = null;
      return Promise.reject(new DatabaseError('TRANSACTION_FAILED', 'injected', kind === 'storageFull' ? 13 : 1));
    }
    return this.inner.transaction(work);
  }
}

export async function realDatabase() {
  const kit = await createKit();
  const created = await kit.manager.createWorkspace(REFS_A);
  if (!created.ok) {
    throw new Error('create failed');
  }
  const unlocked = await kit.manager.unlock(REFS_A); // default migrations: version 1 is applied
  if (!unlocked.ok) {
    throw new Error('unlock failed');
  }
  return { kit, db: new FaultyDatabase(unlocked.database) };
}
