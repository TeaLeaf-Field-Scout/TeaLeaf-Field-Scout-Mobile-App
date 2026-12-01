import initSqlJs from 'sql.js';
import type { Database, SqlJsStatic } from 'sql.js';
import type { DatabaseValue } from '../src/services/storage/LocalDatabase';
import type {
  FileProbe,
  SqliteConnection,
  SqliteDriver,
  SqliteQueryResult,
} from '../src/services/storage/sqliteDriver';

/**
 * Test double for the SQLite engine: real SQL semantics from sql.js (a JS
 * build of SQLite, in memory) plus a model of the SQLCipher behaviour that M2-0
 * verified on a device. It is a TEST DOUBLE: it proves the adapter's policy
 * and SQL logic, not that real SQLCipher encrypts. That evidence comes from the
 * M2-0 device runs and the on-device adapter run.
 *
 * Modelled behaviour (all observed in M2-0):
 * - a file is encrypted with one key; opening it with another key, no key, or
 *   a plaintext file with a key succeeds, and the FIRST QUERY fails with
 *   SQLite code 26 ("file is not a database");
 * - a missing file with failOnCreate fails with code 14 (message only);
 * - an empty or absent key creates / opens PLAINTEXT (the hazard the adapter
 *   must prevent). The fake lets the hazard happen so tests can prove the
 *   adapter never triggers it.
 */

interface FakeFile {
  db: Database;
  /** Raw key the file is encrypted with, or null for plaintext. */
  key: string | null;
  /**
   * True until the first write. A real SQLCipher file that was opened but never
   * written is 0 bytes: readable without a key (so an unkeyed probe calls it
   * "plaintext"), readable with ANY key, and keyed by whoever writes first.
   */
  empty?: boolean;
}

export interface DriverCall {
  kind: 'openExisting' | 'openNew' | 'probeUnkeyed';
  name: string;
  /** 'raw64' for x'<64 hex>', 'none', or 'other' (anything else, e.g. empty or malformed). */
  keyKind: 'raw64' | 'none' | 'other';
}

export interface FakeDriverOptions {
  /** Whether the engine reports SQLCipher. Default true. */
  sqlCipher?: boolean;
  /** Value of PRAGMA cipher_version; null models an engine that does not know it. */
  cipherVersion?: string | null;
  /** Value of PRAGMA cipher_plaintext_header_size. Default 0. */
  plaintextHeaderSize?: number;
  /** Rows returned by PRAGMA cipher_integrity_check. Default none. */
  integrityProblems?: number;
}

const RAW64 = /^x'[0-9a-f]{64}'$/;

function keyKindOf(key: string | undefined): DriverCall['keyKind'] {
  if (key === undefined) {
    return 'none';
  }
  return RAW64.test(key) ? 'raw64' : 'other';
}

function notADatabase(): Error {
  const error = new Error(
    '[op-sqlite] sqlite query error: file is not a database (code 26, extended code 26)',
  ) as Error & { code: number };
  error.code = 26;
  return error;
}

export class FakeSqlCipherDriver implements SqliteDriver {
  readonly files = new Map<string, FakeFile>();
  readonly calls: DriverCall[] = [];
  /** Statements executed, in order, across all connections (for ordering tests). */
  readonly log: string[] = [];
  /** Throws from the matching statement once (failure injection). */
  failOn: { match: RegExp; error: Error } | null = null;
  /** Every connection ever returned, to assert they get closed. */
  readonly connections: { closed: boolean }[] = [];

  constructor(
    private readonly SQL: SqlJsStatic,
    readonly options: FakeDriverOptions = {},
  ) {}

  isSqlCipher(): boolean {
    return this.options.sqlCipher ?? true;
  }

  openExisting(name: string, rawKey: string): SqliteConnection {
    this.calls.push({ kind: 'openExisting', name, keyKind: keyKindOf(rawKey) });
    const file = this.files.get(name);
    if (!file) {
      throw new Error(
        '[op-sqlite] could not open database: unable to open database file (code 14, extended code 14)',
      );
    }
    return this.connect(file, rawKey);
  }

  openNew(name: string, rawKey: string): SqliteConnection {
    this.calls.push({ kind: 'openNew', name, keyKind: keyKindOf(rawKey) });
    let file = this.files.get(name);
    if (!file) {
      // Real behaviour: an empty key creates a plaintext file.
      file = { db: new this.SQL.Database(), key: rawKey === '' ? null : rawKey, empty: true };
      this.files.set(name, file);
    }
    return this.connect(file, rawKey);
  }

  async probeUnkeyed(name: string): Promise<FileProbe> {
    this.calls.push({ kind: 'probeUnkeyed', name, keyKind: 'none' });
    const file = this.files.get(name);
    if (!file) {
      return 'absent';
    }
    return file.key === null || file.empty ? 'plaintext' : 'locked';
  }

  // ---- seeding helpers for tests (these model files that already exist) ----

  /** Creates an encrypted file directly, as if made by a previous session. */
  seedEncrypted(name: string, rawKey: string, setup?: (db: Database) => void): void {
    const db = new this.SQL.Database();
    db.run(`PRAGMA application_id = ${0x544c4653}`);
    setup?.(db);
    this.files.set(name, { db, key: rawKey, empty: false });
  }

  seedPlaintext(name: string, setup?: (db: Database) => void): void {
    const db = new this.SQL.Database();
    db.run(`PRAGMA application_id = ${0x544c4653}`);
    setup?.(db);
    this.files.set(name, { db, key: null, empty: false });
  }

  /** The underlying SQLite database, for assertions about what was persisted. */
  dbOf(name: string): Database {
    return (this.files.get(name) as FakeFile).db;
  }

  /**
   * Models the process dying: every connection is dropped and SQLite rolls back
   * whatever transaction was open (as recovery does on the next open).
   */
  simulateProcessDeath(): void {
    for (const c of this.connections) {
      c.closed = true;
    }
    for (const file of this.files.values()) {
      try {
        file.db.run('ROLLBACK');
      } catch {
        // no transaction was open
      }
    }
  }

  keyOf(name: string): string | null {
    return (this.files.get(name) as FakeFile).key;
  }

  private connect(file: FakeFile, rawKey: string): SqliteConnection {
    const wasEmpty = () => file.empty === true;
    const record = { closed: false };
    this.connections.push(record);
    const conn: SqliteConnection = {
      execute: async (statement, params) => {
        if (record.closed) {
          throw new Error('[op-sqlite] database is closed');
        }
        this.log.push(statement);
        if (this.failOn && this.failOn.match.test(statement)) {
          const { error } = this.failOn;
          this.failOn = null;
          throw error;
        }
        // PRAGMA cipher_version does not touch the file, so it works with any key (as on device).
        const unlocked = wasEmpty() || (file.key !== null && file.key === rawKey);
        if (!unlocked && !/^\s*pragma\s+cipher_version/i.test(statement)) {
          throw notADatabase();
        }
        if (wasEmpty() && /^\s*(create|insert|update|delete|pragma\s+\w+\s*=)/i.test(statement)) {
          // The first write materialises the file and fixes its key.
          file.empty = false;
          file.key = rawKey;
        }
        return this.run(file.db, statement, params);
      },
      close: () => {
        record.closed = true;
      },
    };
    return conn;
  }

  private run(db: Database, statement: string, params?: DatabaseValue[]): SqliteQueryResult {
    const pragma = /^\s*pragma\s+(\w+)/i.exec(statement)?.[1].toLowerCase();
    if (pragma === 'cipher_version') {
      const v = this.options.cipherVersion === undefined ? '4.19.0 community' : this.options.cipherVersion;
      return { rows: v === null ? [] : [{ cipher_version: v }], rowsAffected: 0 };
    }
    if (pragma === 'cipher_plaintext_header_size') {
      return { rows: [{ cipher_plaintext_header_size: this.options.plaintextHeaderSize ?? 0 }], rowsAffected: 0 };
    }
    if (pragma === 'cipher_integrity_check') {
      const rows = Array.from({ length: this.options.integrityProblems ?? 0 }, (_, i) => ({
        cipher_integrity_check: `problem ${i}`,
      }));
      return { rows, rowsAffected: 0 };
    }

    const binds = (params ?? []).map(p => (p instanceof ArrayBuffer ? new Uint8Array(p) : p));
    try {
      const stmt = db.prepare(statement);
      stmt.bind(binds as never);
      const rows: Record<string, DatabaseValue>[] = [];
      const hasColumns = stmt.getColumnNames().length > 0;
      while (stmt.step()) {
        const row = stmt.getAsObject() as Record<string, unknown>;
        for (const k of Object.keys(row)) {
          if (row[k] instanceof Uint8Array) {
            const u8 = row[k] as Uint8Array;
            row[k] = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
          }
        }
        rows.push(row as Record<string, DatabaseValue>);
      }
      stmt.free();
      return { rows, rowsAffected: hasColumns ? 0 : db.getRowsModified() };
    } catch (cause) {
      const message = String((cause as Error).message);
      const error = new Error(`[op-sqlite] sqlite query error: ${message}`) as Error & { code: number };
      error.code = /constraint/i.test(message) ? 19 : 1;
      throw error;
    }
  }
}

let sqlPromise: Promise<SqlJsStatic> | null = null;

export async function createFakeDriver(options?: FakeDriverOptions): Promise<FakeSqlCipherDriver> {
  sqlPromise = sqlPromise ?? initSqlJs();
  return new FakeSqlCipherDriver(await sqlPromise, options);
}
