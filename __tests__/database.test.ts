import { DatabaseError, sqliteCodeOf } from '../src/services/storage/databaseErrors';
import { DatabaseKey, generateDatabaseKey, redactKey } from '../src/services/storage/databaseKey';
import {
  createEncryptedDatabase,
  inspectDatabaseFile,
  SqlCipherDatabase,
  TEALEAF_APPLICATION_ID,
} from '../src/services/storage/SqlCipherDatabase';
import { assertStatementAllowed } from '../src/services/storage/statementGuard';
import type { LocalDatabase } from '../src/services/storage/LocalDatabase';
import { createFakeDriver, FakeSqlCipherDriver } from '../test-utils/FakeSqlCipherDriver';

// Fixed, NON-SECRET keys used only by these tests (64 hex = 32 bytes).
const KEY_A = '0123456789abcdef'.repeat(4);
const KEY_B = 'fedcba9876543210'.repeat(4);
const RAW_A = `x'${KEY_A}'`;
const RAW_B = `x'${KEY_B}'`;

async function expectDbError(promise: Promise<unknown> | (() => unknown), code: string) {
  let caught: unknown;
  try {
    await (typeof promise === 'function' ? promise() : promise);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(DatabaseError);
  expect((caught as DatabaseError).code).toBe(code);
  return caught as DatabaseError;
}

function dbFor(driver: FakeSqlCipherDriver, name = 'ws_test.db', ...key: [unknown?]) {
  const value = key.length > 0 ? key[0] : KEY_A; // an explicit undefined is a real test input
  return new SqlCipherDatabase({ name, driver, keyProvider: () => value });
}

/** Creates an encrypted, stamped database through the public creation path. */
async function created(driver: FakeSqlCipherDriver, name = 'ws_test.db', key = KEY_A) {
  await createEncryptedDatabase(driver, name, key);
  return dbFor(driver, name, key);
}

// ===========================================================================
describe('DatabaseKey validation', () => {
  test('accepts exactly 64 hex characters and produces the raw x\'<hex>\' form', () => {
    const key = DatabaseKey.fromHex(KEY_A);
    expect(key.toSqlcipherRawKey()).toBe(RAW_A);
    expect(key.exposeHex()).toBe(KEY_A);
  });

  test('normalises upper case (verified case-insensitive in M2-0)', () => {
    expect(DatabaseKey.fromHex(KEY_A.toUpperCase()).toSqlcipherRawKey()).toBe(RAW_A);
  });

  test.each([
    ['null', null, 'KEY_MISSING'],
    ['undefined', undefined, 'KEY_MISSING'],
    ['empty string', '', 'KEY_EMPTY'],
    ['a number', 123, 'KEY_MALFORMED'],
    ['an object', { key: KEY_A }, 'KEY_MALFORMED'],
    ['an array', [KEY_A], 'KEY_MALFORMED'],
    ['whitespace only', ' '.repeat(64), 'KEY_MALFORMED'],
    ['63 characters', KEY_A.slice(0, 63), 'KEY_WRONG_LENGTH'],
    ['62 characters (the M2-0 silent-creation case)', KEY_A.slice(0, 62), 'KEY_WRONG_LENGTH'],
    ['65 characters', KEY_A + 'a', 'KEY_WRONG_LENGTH'],
    ['96 characters (the M2-0 silent-creation case)', KEY_A + KEY_B.slice(0, 32), 'KEY_WRONG_LENGTH'],
    ['already in x\'...\' syntax', RAW_A, 'KEY_WRONG_LENGTH'],
    ['64 non-hex characters', 'g'.repeat(64), 'KEY_MALFORMED'],
    ['hex with an embedded space', KEY_A.slice(0, 31) + ' ' + KEY_A.slice(32), 'KEY_MALFORMED'],
    ['hex with a trailing newline (64 chars)', KEY_A.slice(0, 63) + '\n', 'KEY_MALFORMED'],
    ['all zero bytes', '0'.repeat(64), 'KEY_WEAK'],
    ['one repeated byte', 'ab'.repeat(32), 'KEY_WEAK'],
  ])('rejects %s', (_label, input, code) => {
    let caught: unknown;
    try {
      DatabaseKey.fromHex(input);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DatabaseError);
    expect((caught as DatabaseError).code).toBe(code);
  });

  test('an error never echoes the rejected key material', () => {
    const almost = KEY_A.slice(0, 63) + 'z';
    try {
      DatabaseKey.fromHex(almost);
    } catch (error) {
      expect((error as Error).message).not.toContain(almost);
      expect((error as Error).message).not.toContain(KEY_A.slice(0, 20));
    }
  });

  test('a key object never reveals itself through JSON, string, template or inspection', () => {
    const key = DatabaseKey.fromHex(KEY_A);
    const sinks = [
      JSON.stringify(key),
      JSON.stringify({ nested: { key } }),
      String(key),
      `${key}`,
      key + '',
      JSON.stringify(Object.keys(key)),
      JSON.stringify(Object.getOwnPropertyNames(key)),
      (key as unknown as Record<symbol, () => string>)[Symbol.for('nodejs.util.inspect.custom')](),
    ];
    for (const sink of sinks) {
      expect(sink).not.toContain(KEY_A);
      expect(sink).not.toContain(KEY_A.slice(0, 16));
    }
    expect(Object.keys(key)).toEqual([]);
  });

  test('redactKey strips the key in either case', () => {
    const key = DatabaseKey.fromHex(KEY_A);
    expect(redactKey(`a ${KEY_A} b ${KEY_A.toUpperCase()}`, key)).toBe('a [key] b [key]');
  });
});

describe('generateDatabaseKey', () => {
  const seeded = (seed: number) => (bytes: Uint8Array) => {
    let s = seed;
    for (let i = 0; i < bytes.length; i++) {
      s = (s * 48271) % 2147483647;
      bytes[i] = Math.floor(s / 8192) % 256;
    }
    return bytes;
  };

  test('uses exactly 32 bytes and yields a valid 64-hex raw key', () => {
    let requested = -1;
    const key = generateDatabaseKey(bytes => {
      requested = bytes.length;
      return seeded(7)(bytes);
    });
    expect(requested).toBe(32);
    expect(key.exposeHex()).toMatch(/^[0-9a-f]{64}$/);
    expect(key.toSqlcipherRawKey()).toMatch(/^x'[0-9a-f]{64}'$/);
  });

  test('different random output gives different keys', () => {
    expect(generateDatabaseKey(seeded(1)).exposeHex()).not.toBe(
      generateDatabaseKey(seeded(2)).exposeHex(),
    );
  });

  test('a broken random source (all zero or constant) is rejected', () => {
    expect(() => generateDatabaseKey(bytes => bytes)).toThrow(DatabaseError);
    expect(() => generateDatabaseKey(bytes => bytes.fill(0x41))).toThrow(DatabaseError);
  });

  test('fails closed when no secure random source exists', () => {
    const g = globalThis as { crypto?: unknown };
    const saved = g.crypto;
    g.crypto = undefined;
    try {
      let caught: unknown;
      try {
        generateDatabaseKey();
      } catch (error) {
        caught = error;
      }
      expect((caught as DatabaseError).code).toBe('RANDOM_UNAVAILABLE');
    } finally {
      g.crypto = saved;
    }
  });
});

describe('sqliteCodeOf', () => {
  test('reads the numeric code, or the code inside an open-failure message', () => {
    expect(sqliteCodeOf({ code: 26 })).toBe(26);
    expect(sqliteCodeOf(new Error('could not open (code 14, extended code 14)'))).toBe(14);
    expect(sqliteCodeOf(new Error('nothing'))).toBeUndefined();
    expect(sqliteCodeOf(null)).toBeUndefined();
  });
});

// ===========================================================================
describe('Explicit encrypted database creation', () => {
  test('creates an encrypted, stamped database and verifies it by reopening with the key', async () => {
    const driver = await createFakeDriver();
    await createEncryptedDatabase(driver, 'ws_new.db', KEY_A);

    expect(driver.files.has('ws_new.db')).toBe(true);
    expect(driver.keyOf('ws_new.db')).toBe(RAW_A); // encrypted with the raw key, not plaintext
    const appId = driver.dbOf('ws_new.db').exec('PRAGMA application_id')[0].values[0][0];
    expect(appId).toBe(TEALEAF_APPLICATION_ID);

    // The creation path itself proved readability: openNew, then openExisting.
    expect(driver.calls.map(c => c.kind)).toEqual(['probeUnkeyed', 'openNew', 'openExisting']);
    // ...and every connection it opened was closed again.
    expect(driver.connections.every(c => c.closed)).toBe(true);
  });

  test('rejects missing, empty, malformed and wrongly sized keys before touching any file', async () => {
    const driver = await createFakeDriver();
    const bad: [unknown, string][] = [
      [undefined, 'KEY_MISSING'],
      [null, 'KEY_MISSING'],
      ['', 'KEY_EMPTY'],
      [KEY_A.slice(0, 62), 'KEY_WRONG_LENGTH'],
      [KEY_A + KEY_B.slice(0, 32), 'KEY_WRONG_LENGTH'],
      ['z'.repeat(64), 'KEY_MALFORMED'],
      [RAW_A, 'KEY_WRONG_LENGTH'],
    ];
    for (const [key, code] of bad) {
      await expectDbError(createEncryptedDatabase(driver, 'ws_bad.db', key), code);
    }
    expect(driver.calls).toEqual([]);
    expect(driver.files.size).toBe(0); // proof: no plaintext (or any) file was created
  });

  test('refuses when the engine is not SQLCipher (never creates plaintext)', async () => {
    const driver = await createFakeDriver({ sqlCipher: false });
    await expectDbError(createEncryptedDatabase(driver, 'ws_x.db', KEY_A), 'CIPHER_UNAVAILABLE');
    expect(driver.calls).toEqual([]);
    expect(driver.files.size).toBe(0);
  });

  test('refuses to overwrite an existing encrypted or plaintext file, leaving it untouched', async () => {
    const driver = await createFakeDriver();
    driver.seedEncrypted('ws_enc.db', RAW_B, db => db.run('CREATE TABLE keep (v)'));
    driver.seedPlaintext('ws_plain.db', db => db.run('CREATE TABLE keep (v)'));
    const encBefore = driver.dbOf('ws_enc.db');
    const plainBefore = driver.dbOf('ws_plain.db');

    await expectDbError(createEncryptedDatabase(driver, 'ws_enc.db', KEY_A), 'ALREADY_EXISTS');
    await expectDbError(createEncryptedDatabase(driver, 'ws_plain.db', KEY_A), 'ALREADY_EXISTS');

    expect(driver.dbOf('ws_enc.db')).toBe(encBefore);
    expect(driver.keyOf('ws_enc.db')).toBe(RAW_B); // not re-keyed
    expect(driver.dbOf('ws_plain.db')).toBe(plainBefore);
    expect(driver.keyOf('ws_plain.db')).toBeNull();
    expect(driver.calls.every(c => c.kind === 'probeUnkeyed')).toBe(true); // never opened
  });

  test.each(['', 'x', 'no_extension', '../escape.db', 'dir/file.db', 'a\\b.db', '.hidden.db', 'a..b.db', 'spaced name.db', 'a'.repeat(70) + '.db'])(
    'rejects the invalid database name %p',
    async name => {
      const driver = await createFakeDriver();
      await expectDbError(createEncryptedDatabase(driver, name, KEY_A), 'INVALID_NAME');
      expect(driver.calls).toEqual([]);
    },
  );

  test('a failure after the file exists keeps the partial file (never deletes) and closes the connection', async () => {
    const driver = await createFakeDriver();
    driver.failOn = { match: /application_id\s*=/i, error: new Error('disk full') };
    await expectDbError(createEncryptedDatabase(driver, 'ws_partial.db', KEY_A), 'QUERY_FAILED');
    expect(driver.files.has('ws_partial.db')).toBe(true); // preserved
    expect(driver.connections.every(c => c.closed)).toBe(true);
    // Retrying the same name does not overwrite it.
    await expectDbError(createEncryptedDatabase(driver, 'ws_partial.db', KEY_A), 'ALREADY_EXISTS');
  });

  test('inspectDatabaseFile classifies absent / locked / plaintext without creating anything', async () => {
    const driver = await createFakeDriver();
    driver.seedEncrypted('enc.db', RAW_A);
    driver.seedPlaintext('plain.db');
    expect(await inspectDatabaseFile(driver, 'missing.db')).toBe('absent');
    expect(await inspectDatabaseFile(driver, 'enc.db')).toBe('locked');
    expect(await inspectDatabaseFile(driver, 'plain.db')).toBe('plaintext');
    expect(driver.files.has('missing.db')).toBe(false);
    await expectDbError(inspectDatabaseFile(driver, '../x.db'), 'INVALID_NAME');
  });
});

// ===========================================================================
describe('SqlCipherDatabase open: correct key, wrong key, fail-closed', () => {
  test('opens with the correct key and reads data written earlier', async () => {
    const driver = await createFakeDriver();
    const first = await created(driver);
    await first.open();
    await first.execute('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');
    await first.execute('INSERT INTO t (v) VALUES (?)', ['hello']);
    await first.close();

    const second = dbFor(driver);
    await second.open();
    const result = await second.execute('SELECT v FROM t');
    expect(result.rows).toEqual([{ v: 'hello' }]);
    await second.close();
  });

  test('opens through openExisting only, with a raw x\'<64 hex> key', async () => {
    const driver = await createFakeDriver();
    const db = await created(driver);
    driver.calls.length = 0;
    await db.open();
    expect(driver.calls).toEqual([{ kind: 'openExisting', name: 'ws_test.db', keyKind: 'raw64' }]);
    await db.close();
  });

  test('a wrong key fails with LOCKED_OR_CORRUPT, closes the connection and preserves the file', async () => {
    const driver = await createFakeDriver();
    const good = await created(driver);
    await good.open();
    await good.execute('CREATE TABLE t (v TEXT)');
    await good.execute('INSERT INTO t VALUES (?)', ['keep me']);
    await good.close();
    const fileBefore = driver.dbOf('ws_test.db');

    const wrong = dbFor(driver, 'ws_test.db', KEY_B);
    const error = await expectDbError(wrong.open(), 'LOCKED_OR_CORRUPT');
    expect(error.sqliteCode).toBe(26);
    expect(driver.connections[driver.connections.length - 1].closed).toBe(true);
    await expectDbError(wrong.execute('SELECT 1'), 'NOT_OPEN');

    // File and its key untouched; the right key still reads the data.
    expect(driver.dbOf('ws_test.db')).toBe(fileBefore);
    expect(driver.keyOf('ws_test.db')).toBe(RAW_A);
    const again = dbFor(driver);
    await again.open();
    expect((await again.execute('SELECT v FROM t')).rows).toEqual([{ v: 'keep me' }]);
    await again.close();
  });

  test.each([
    ['undefined', undefined, 'KEY_MISSING'],
    ['null', null, 'KEY_MISSING'],
    ['empty', '', 'KEY_EMPTY'],
    ['truncated', KEY_A.slice(0, 62), 'KEY_WRONG_LENGTH'],
    ['too long', KEY_A + 'ab', 'KEY_WRONG_LENGTH'],
    ['non-hex', 'q'.repeat(64), 'KEY_MALFORMED'],
    ['x-syntax instead of bare hex', RAW_A, 'KEY_WRONG_LENGTH'],
  ])('rejects a %s key before opening anything', async (_label, key, code) => {
    const driver = await createFakeDriver();
    await created(driver);
    driver.calls.length = 0;
    await expectDbError(dbFor(driver, 'ws_test.db', key).open(), code);
    expect(driver.calls).toEqual([]);
  });

  test('a key provider that throws gives KEY_UNAVAILABLE, a DatabaseError is passed through', async () => {
    const driver = await createFakeDriver();
    await created(driver);
    const throwing = new SqlCipherDatabase({
      name: 'ws_test.db',
      driver,
      keyProvider: () => {
        throw new Error('keystore exploded');
      },
    });
    await expectDbError(throwing.open(), 'KEY_UNAVAILABLE');
    const passthrough = new SqlCipherDatabase({
      name: 'ws_test.db',
      driver,
      keyProvider: async () => {
        throw new DatabaseError('KEY_MISSING', 'gone');
      },
    });
    driver.calls.length = 0;
    await expectDbError(passthrough.open(), 'KEY_MISSING');
    await expectDbError(throwing.open(), 'KEY_UNAVAILABLE');
    expect(driver.calls.filter(c => c.kind === 'openExisting')).toHaveLength(0);
  });

  test('a missing file fails with NOT_FOUND and open() never creates it', async () => {
    const driver = await createFakeDriver();
    await expectDbError(dbFor(driver, 'ws_missing.db').open(), 'NOT_FOUND');
    expect(driver.files.size).toBe(0);
    expect(driver.calls.map(c => c.kind)).toEqual(['openExisting']);
  });

  test('plaintext database creation is rejected: a plaintext file is detected, never used', async () => {
    const driver = await createFakeDriver();
    driver.seedPlaintext('ws_plain.db', db => db.run('CREATE TABLE secret (v)'));
    const db = dbFor(driver, 'ws_plain.db');
    await expectDbError(db.open(), 'PLAINTEXT_DETECTED');
    await expectDbError(db.execute('SELECT * FROM secret'), 'NOT_OPEN');
    expect(driver.keyOf('ws_plain.db')).toBeNull(); // left as found (not re-keyed, not deleted)
  });

  test('the adapter never reaches the unkeyed or empty-key paths: every open carries a raw64 key', async () => {
    const driver = await createFakeDriver();
    const db = await created(driver);
    await db.open();
    await db.close();
    await dbFor(driver, 'ws_test.db', KEY_B).open().catch(() => undefined);
    await dbFor(driver, 'nope.db').open().catch(() => undefined);
    await createEncryptedDatabase(driver, 'ws_two.db', KEY_B);
    for (const call of driver.calls) {
      if (call.kind !== 'probeUnkeyed') {
        expect(call.keyKind).toBe('raw64');
      }
    }
    // No file anywhere is plaintext.
    for (const name of driver.files.keys()) {
      expect(driver.keyOf(name)).not.toBeNull();
    }
  });

  test('refuses when the engine is not SQLCipher', async () => {
    const driver = await createFakeDriver({ sqlCipher: false });
    await expectDbError(dbFor(driver).open(), 'CIPHER_UNAVAILABLE');
    expect(driver.calls).toEqual([]);
  });

  test('refuses when the engine reports no cipher_version, closing the connection', async () => {
    const good = await createFakeDriver();
    await created(good);
    const noVersion = await createFakeDriver({ cipherVersion: null });
    noVersion.seedEncrypted('ws_test.db', RAW_A);
    await expectDbError(dbFor(noVersion).open(), 'CIPHER_UNAVAILABLE');
    expect(noVersion.connections.every(c => c.closed)).toBe(true);
  });

  test('refuses a database that exposes a plaintext header', async () => {
    const driver = await createFakeDriver({ plaintextHeaderSize: 32 });
    driver.seedEncrypted('ws_test.db', RAW_A);
    await expectDbError(dbFor(driver).open(), 'PLAINTEXT_DETECTED');
    expect(driver.connections.every(c => c.closed)).toBe(true);
  });

  test('refuses an encrypted database that is not a TeaLeaf database (application id)', async () => {
    const driver = await createFakeDriver();
    driver.seedEncrypted('other.db', RAW_A, db => db.run('PRAGMA application_id = 12345'));
    await expectDbError(dbFor(driver, 'other.db').open(), 'FOREIGN_DATABASE');
    expect(driver.connections.every(c => c.closed)).toBe(true);
  });

  test('a freshly written empty file without our stamp is refused, not adopted', async () => {
    const driver = await createFakeDriver();
    driver.seedEncrypted('empty.db', RAW_A, db => db.run('PRAGMA application_id = 0'));
    await expectDbError(dbFor(driver, 'empty.db').open(), 'FOREIGN_DATABASE');
  });

  test('applies the connection settings after a successful verification', async () => {
    const driver = await createFakeDriver();
    const db = await created(driver);
    driver.log.length = 0;
    await db.open();
    expect(driver.log).toEqual([
      'PRAGMA cipher_version',
      'SELECT count(*) AS n FROM sqlite_master',
      'PRAGMA cipher_plaintext_header_size',
      'PRAGMA application_id',
      'PRAGMA foreign_keys = ON',
      'PRAGMA journal_mode = WAL',
      'PRAGMA synchronous = FULL',
    ]);
    await db.close();
  });

  test('concurrent open() calls share one open; repeated open is a no-op', async () => {
    const driver = await createFakeDriver();
    const db = await created(driver);
    driver.calls.length = 0;
    await Promise.all([db.open(), db.open(), db.open()]);
    await db.open();
    expect(driver.calls.filter(c => c.kind === 'openExisting')).toHaveLength(1);
    await db.close();
  });

  test('close is idempotent and operations afterwards fail with NOT_OPEN', async () => {
    const driver = await createFakeDriver();
    const db = await created(driver);
    await db.open();
    await db.close();
    await db.close();
    expect(driver.connections.every(c => c.closed)).toBe(true);
    await expectDbError(db.execute('SELECT 1'), 'NOT_OPEN');
    await expectDbError(db.transaction(async () => 1), 'NOT_OPEN');
    // And the database can be opened again.
    await db.open();
    expect((await db.execute('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
    await db.close();
  });

  test('operations before open fail with NOT_OPEN', async () => {
    const driver = await createFakeDriver();
    const db = dbFor(driver);
    await expectDbError(db.execute('SELECT 1'), 'NOT_OPEN');
    await expectDbError(db.integrityCheck(), 'NOT_OPEN');
  });

  test('is a configured LocalDatabase', async () => {
    const driver = await createFakeDriver();
    const db: LocalDatabase = dbFor(driver);
    expect(db.isConfigured).toBe(true);
  });
});

// ===========================================================================
describe('execute, parameters and statement guard', () => {
  async function opened() {
    const driver = await createFakeDriver();
    const db = await created(driver);
    await db.open();
    await db.execute('CREATE TABLE t (id INTEGER PRIMARY KEY, flag INTEGER, n REAL, v TEXT, b BLOB)');
    return { driver, db };
  }

  test('maps booleans to 0/1 and round-trips text, numbers, null and blobs', async () => {
    const { db } = await opened();
    const blob = new Uint8Array([1, 2, 3, 250]).buffer;
    const insert = await db.execute('INSERT INTO t (flag, n, v, b) VALUES (?, ?, ?, ?)', [true, 1.5, null, blob]);
    expect(insert.rowsAffected).toBe(1);
    const rows = (await db.execute('SELECT flag, n, v, b FROM t')).rows;
    expect(rows[0].flag).toBe(1);
    expect(rows[0].n).toBe(1.5);
    expect(rows[0].v).toBeNull();
    expect(Array.from(new Uint8Array(rows[0].b as ArrayBuffer))).toEqual([1, 2, 3, 250]);
    await db.execute('UPDATE t SET flag = ?', [false]);
    expect((await db.execute('SELECT flag FROM t')).rows[0].flag).toBe(0);
  });

  test('rejects undefined and non-finite parameters', async () => {
    const { db } = await opened();
    await expectDbError(db.execute('SELECT ?', [undefined as never]), 'INVALID_PARAMETER');
    await expectDbError(db.execute('SELECT ?', [NaN]), 'INVALID_PARAMETER');
    await expectDbError(db.execute('SELECT ?', [Infinity]), 'INVALID_PARAMETER');
  });

  test('a failing statement gives QUERY_FAILED with the SQLite code and no SQL text', async () => {
    const { db } = await opened();
    const error = await expectDbError(db.execute('SELECT * FROM no_such_table'), 'QUERY_FAILED');
    expect(error.sqliteCode).toBe(1);
    expect(error.message).not.toContain('no_such_table');
    await db.execute('INSERT INTO t (id) VALUES (1)');
    const dup = await expectDbError(db.execute('INSERT INTO t (id) VALUES (1)'), 'QUERY_FAILED');
    expect(dup.sqliteCode).toBe(19);
  });

  test.each([
    'PRAGMA key = "x"',
    "pragma rekey = 'x'",
    'PRAGMA hexkey = "00"',
    'PRAGMA main.rekey = 1',
    'PRAGMA cipher_page_size = 512',
    'PRAGMA cipher_plaintext_header_size = 32',
    'PRAGMA cipher_migrate',
    'PRAGMA kdf_iter = 1',
    "ATTACH DATABASE 'x.db' AS other KEY ''",
    '  attach database "y.db" as o',
    'DETACH DATABASE other',
    'BEGIN',
    'begin immediate',
    'COMMIT',
    'END',
    'ROLLBACK',
    'SAVEPOINT s',
    'RELEASE s',
    "VACUUM INTO 'copy.db'",
    '-- note\n ATTACH DATABASE "z" AS z',
    '/* c */ PRAGMA key = "x"',
    '',
    '   ',
  ])('rejects %p', async statement => {
    const { db } = await opened();
    await expectDbError(db.execute(statement), 'STATEMENT_REJECTED');
  });

  test.each(['SELECT 1', 'PRAGMA user_version', 'PRAGMA foreign_keys', 'VACUUM', "INSERT INTO t (v) VALUES ('attach; commit')"])(
    'allows %p',
    statement => {
      expect(() => assertStatementAllowed(statement)).not.toThrow();
    },
  );

  test('the guard also applies inside a transaction', async () => {
    const { db } = await opened();
    await expectDbError(db.transaction(tx => tx.execute('COMMIT')), 'STATEMENT_REJECTED');
    // The rejected statement rolled the transaction back; the database still works.
    expect((await db.execute('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
  });

  test('assertStatementAllowed rejects non-strings', () => {
    expect(() => assertStatementAllowed(42)).toThrow(DatabaseError);
  });
});

// ===========================================================================
describe('Transactions', () => {
  async function opened() {
    const driver = await createFakeDriver();
    const db = await created(driver);
    await db.open();
    await db.execute('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT NOT NULL)');
    return { driver, db };
  }
  const count = async (db: SqlCipherDatabase) =>
    Number((await db.execute('SELECT count(*) AS n FROM t')).rows[0].n);

  test('commits and returns the typed result of the work function', async () => {
    const { db } = await opened();
    const result: { inserted: number; label: string } = await db.transaction(async tx => {
      const a = await tx.execute('INSERT INTO t (v) VALUES (?)', ['a']);
      const b = await tx.execute('INSERT INTO t (v) VALUES (?)', ['b']);
      return { inserted: a.rowsAffected + b.rowsAffected, label: 'ok' };
    });
    expect(result).toEqual({ inserted: 2, label: 'ok' });
    expect(await count(db)).toBe(2);
  });

  test('a thrown error rolls everything back and rethrows the original error', async () => {
    const { db } = await opened();
    await db.execute('INSERT INTO t (v) VALUES (?)', ['before']);
    const original = new Error('business rule failed');
    let caught: unknown;
    try {
      await db.transaction(async tx => {
        await tx.execute('INSERT INTO t (v) VALUES (?)', ['x']);
        await tx.execute('INSERT INTO t (v) VALUES (?)', ['y']);
        throw original;
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(original);
    expect(await count(db)).toBe(1); // only the row from before
  });

  test('a failing statement inside the transaction rolls back earlier writes', async () => {
    const { db } = await opened();
    const error = await expectDbError(
      db.transaction(async tx => {
        await tx.execute('INSERT INTO t (v) VALUES (?)', ['kept?']);
        await tx.execute('INSERT INTO t (v) VALUES (NULL)'); // NOT NULL violation
      }),
      'QUERY_FAILED',
    );
    expect(error.sqliteCode).toBe(19);
    expect(await count(db)).toBe(0);
  });

  test('the database remains usable after a rollback, and a later transaction commits', async () => {
    const { db } = await opened();
    await db.transaction(async () => {
      throw new Error('boom');
    }).catch(() => undefined);
    await db.transaction(async tx => {
      await tx.execute('INSERT INTO t (v) VALUES (?)', ['after']);
    });
    expect(await count(db)).toBe(1);
  });

  test('begins with BEGIN IMMEDIATE and ends with COMMIT or ROLLBACK', async () => {
    const { driver, db } = await opened();
    driver.log.length = 0;
    await db.transaction(async tx => {
      await tx.execute('SELECT 1');
    });
    await db.transaction(async () => {
      throw new Error('x');
    }).catch(() => undefined);
    expect(driver.log).toEqual(['BEGIN IMMEDIATE', 'SELECT 1', 'COMMIT', 'BEGIN IMMEDIATE', 'ROLLBACK']);
  });

  test('the transaction object cannot be used after the transaction finished', async () => {
    const { db } = await opened();
    let leaked: { execute: (s: string) => Promise<unknown> } | undefined;
    await db.transaction(async tx => {
      leaked = tx;
    });
    await expectDbError((leaked as { execute: (s: string) => Promise<unknown> }).execute('SELECT 1'), 'TRANSACTION_CLOSED');
  });

  test('concurrent transactions and statements run one at a time, in order', async () => {
    const { driver, db } = await opened();
    driver.log.length = 0;
    const slow = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
    await Promise.all([
      db.transaction(async tx => {
        await tx.execute('SELECT 1 AS first_a');
        await slow(15);
        await tx.execute('SELECT 2 AS first_b');
      }),
      db.execute('SELECT 3 AS plain'),
      db.transaction(async tx => {
        await tx.execute('SELECT 4 AS second');
      }),
    ]);
    expect(driver.log).toEqual([
      'BEGIN IMMEDIATE',
      'SELECT 1 AS first_a',
      'SELECT 2 AS first_b',
      'COMMIT',
      'SELECT 3 AS plain',
      'BEGIN IMMEDIATE',
      'SELECT 4 AS second',
      'COMMIT',
    ]);
  });

  test('a failed COMMIT is rolled back and reported as TRANSACTION_FAILED', async () => {
    const { driver, db } = await opened();
    driver.failOn = { match: /^COMMIT$/, error: Object.assign(new Error('disk I/O error'), { code: 10 }) };
    const error = await expectDbError(
      db.transaction(async tx => {
        await tx.execute('INSERT INTO t (v) VALUES (?)', ['x']);
      }),
      'TRANSACTION_FAILED',
    );
    expect(error.sqliteCode).toBe(10);
    expect(driver.log[driver.log.length - 1]).toBe('ROLLBACK');
    expect(await count(db)).toBe(0);
  });

  test('a failed BEGIN is TRANSACTION_FAILED and the work function never runs', async () => {
    const { driver, db } = await opened();
    driver.failOn = { match: /^BEGIN/, error: Object.assign(new Error('locked'), { code: 5 }) };
    let ran = false;
    const error = await expectDbError(
      db.transaction(async () => {
        ran = true;
      }),
      'TRANSACTION_FAILED',
    );
    expect(error.sqliteCode).toBe(5);
    expect(ran).toBe(false);
  });

  test('if ROLLBACK itself fails the connection is closed (state unknown) and the original error is kept', async () => {
    const { driver, db } = await opened();
    driver.failOn = { match: /^ROLLBACK$/, error: new Error('cannot rollback') };
    const original = new Error('work failed');
    let caught: unknown;
    try {
      await db.transaction(async () => {
        throw original;
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(original);
    expect(driver.connections[driver.connections.length - 1].closed).toBe(true);
    await expectDbError(db.execute('SELECT 1'), 'NOT_OPEN');
  });

  test('uncommitted work is not durable: closing and reopening never shows it', async () => {
    const { db } = await opened();
    await db.transaction(async tx => {
      await tx.execute('INSERT INTO t (v) VALUES (?)', ['committed']);
    });
    await db.transaction(async tx => {
      await tx.execute('INSERT INTO t (v) VALUES (?)', ['lost']);
      throw new Error('crash simulation');
    }).catch(() => undefined);
    await db.close();
    await db.open();
    expect((await db.execute('SELECT v FROM t')).rows).toEqual([{ v: 'committed' }]);
  });
});

// ===========================================================================
describe('Integrity checks', () => {
  test('a healthy database passes the deep checks', async () => {
    const driver = await createFakeDriver();
    const db = await created(driver);
    await db.open();
    expect(await db.integrityCheck()).toEqual({ ok: true, cipherProblems: 0, quickCheck: 'ok' });
  });

  test('reported cipher integrity problems make the report not ok', async () => {
    const driver = await createFakeDriver({ integrityProblems: 2 });
    driver.seedEncrypted('ws_test.db', RAW_A);
    const db = dbFor(driver);
    await db.open();
    const report = await db.integrityCheck();
    expect(report.ok).toBe(false);
    expect(report.cipherProblems).toBe(2);
  });
});
