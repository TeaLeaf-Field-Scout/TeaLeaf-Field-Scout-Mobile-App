import type { LocalDatabase, DatabaseValue } from '../storage/LocalDatabase';
import { isWorkspaceId } from './workspaceTypes';
import type { WorkspaceId, WorkspaceRefs } from './workspaceTypes';

/**
 * The bootstrap table of every workspace database, and the ONLY application
 * table A2′ creates. It binds the file to the workspace it belongs to, so a
 * swapped, copied or mis-named file is refused at unlock (identity check) and
 * never adopted.
 *
 * Stored inside the encrypted database, so the account and company references
 * are encrypted at rest. A later migration runner (A3′) starts from this table.
 *
 * `predecessor_generation` is set only on a database created after key loss.
 * It records that the file is a NEW, EMPTY successor; it never carries history.
 */

export const DB_IDENTITY_DDL = [
  `CREATE TABLE db_identity (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     workspace_id TEXT NOT NULL CHECK (length(workspace_id) = 32),
     account_ref TEXT NOT NULL CHECK (length(account_ref) > 0),
     company_ref TEXT NOT NULL CHECK (length(company_ref) > 0),
     generation INTEGER NOT NULL CHECK (generation >= 1),
     predecessor_generation INTEGER CHECK (predecessor_generation IS NULL OR predecessor_generation >= 1),
     created_at INTEGER NOT NULL
   )`,
  `CREATE TRIGGER db_identity_no_update BEFORE UPDATE ON db_identity
   BEGIN SELECT RAISE(ABORT, 'db_identity is immutable'); END`,
  `CREATE TRIGGER db_identity_no_delete BEFORE DELETE ON db_identity
   BEGIN SELECT RAISE(ABORT, 'db_identity is immutable'); END`,
] as const;

export interface DbIdentity extends WorkspaceRefs {
  workspaceId: WorkspaceId;
  generation: number;
  predecessorGeneration: number | null;
  createdAt: number;
}

export type IdentityRead =
  | { status: 'present'; identity: DbIdentity }
  | { status: 'absent_empty' } // no tables at all: a freshly created, not yet bootstrapped file
  | { status: 'absent_other_tables' } // tables exist but no identity: never adopted
  | { status: 'invalid' };

const str = (v: DatabaseValue | undefined) => (typeof v === 'string' ? v : undefined);
const int = (v: DatabaseValue | undefined) => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);

export async function readDbIdentity(db: LocalDatabase): Promise<IdentityRead> {
  const tables = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
  const names = tables.rows.map(r => r.name);
  if (!names.includes('db_identity')) {
    return names.length === 0 ? { status: 'absent_empty' } : { status: 'absent_other_tables' };
  }
  const result = await db.execute(
    'SELECT workspace_id, account_ref, company_ref, generation, predecessor_generation, created_at FROM db_identity',
  );
  if (result.rows.length !== 1) {
    return { status: 'invalid' };
  }
  const row = result.rows[0];
  const workspaceId = str(row.workspace_id);
  const accountRef = str(row.account_ref);
  const companyRef = str(row.company_ref);
  const generation = int(row.generation);
  const createdAt = int(row.created_at);
  const predecessor = row.predecessor_generation === null ? null : int(row.predecessor_generation);
  if (
    workspaceId === undefined ||
    !isWorkspaceId(workspaceId) ||
    accountRef === undefined ||
    companyRef === undefined ||
    generation === undefined ||
    createdAt === undefined ||
    predecessor === undefined
  ) {
    return { status: 'invalid' };
  }
  return {
    status: 'present',
    identity: { workspaceId, accountRef, companyRef, generation, predecessorGeneration: predecessor, createdAt },
  };
}

/** Writes the identity into an EMPTY database, atomically. Never called on a file that has tables. */
export async function writeDbIdentity(db: LocalDatabase, identity: DbIdentity): Promise<void> {
  await db.transaction(async tx => {
    for (const statement of DB_IDENTITY_DDL) {
      await tx.execute(statement);
    }
    await tx.execute(
      'INSERT INTO db_identity (id, workspace_id, account_ref, company_ref, generation, predecessor_generation, created_at) VALUES (1, ?, ?, ?, ?, ?, ?)',
      [
        identity.workspaceId,
        identity.accountRef,
        identity.companyRef,
        identity.generation,
        identity.predecessorGeneration,
        identity.createdAt,
      ],
    );
  });
}

export function identityMatches(identity: DbIdentity, expected: { workspaceId: WorkspaceId; generation: number } & WorkspaceRefs): boolean {
  return (
    identity.workspaceId === expected.workspaceId &&
    identity.generation === expected.generation &&
    identity.accountRef === expected.accountRef &&
    identity.companyRef === expected.companyRef
  );
}
