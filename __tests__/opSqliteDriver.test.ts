// The native module is replaced with a recording fake: this test checks how
// OpSqliteDriver calls op-sqlite (flags, key forms, error mapping), not SQLite.
const mockOpen = jest.fn();
const mockIsSQLCipher = jest.fn();
jest.mock('@op-engineering/op-sqlite', () => ({
  open: (...args: unknown[]) => mockOpen(...args),
  isSQLCipher: () => mockIsSQLCipher(),
}));

import { OpSqliteDriver, retainedHandleCount } from '../src/services/storage/OpSqliteDriver';

// Minimal local typings for Node built-ins (`@types/node` is not a dependency).
declare const __dirname: string;
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string; relative(from: string, to: string): string };
const fs = require('fs');
const path = require('path');

const RAW = `x'${'0123456789abcdef'.repeat(4)}'`;

function fakeDb(execute: jest.Mock) {
  return { execute, close: jest.fn() };
}

beforeEach(() => {
  mockOpen.mockReset();
  mockIsSQLCipher.mockReset();
});

describe('OpSqliteDriver', () => {
  test('reports whether the engine is SQLCipher', () => {
    mockIsSQLCipher.mockReturnValue(true);
    expect(new OpSqliteDriver().isSqlCipher()).toBe(true);
    mockIsSQLCipher.mockReturnValue(false);
    expect(new OpSqliteDriver().isSqlCipher()).toBe(false);
  });

  test('openExisting always passes failOnCreate and the raw key', () => {
    mockOpen.mockReturnValue(fakeDb(jest.fn()));
    new OpSqliteDriver().openExisting('ws_a.db', RAW);
    expect(mockOpen).toHaveBeenCalledWith({ name: 'ws_a.db', encryptionKey: RAW, failOnCreate: true });
  });

  test('openNew passes the raw key and does not set failOnCreate', () => {
    mockOpen.mockReturnValue(fakeDb(jest.fn()));
    new OpSqliteDriver().openNew('ws_a.db', RAW);
    expect(mockOpen).toHaveBeenCalledWith({ name: 'ws_a.db', encryptionKey: RAW });
  });

  test('the connection normalises rows (array or legacy _array) and rowsAffected, and closes', async () => {
    const execute = jest
      .fn()
      .mockResolvedValueOnce({ rows: [{ a: 1 }], rowsAffected: 0 })
      .mockResolvedValueOnce({ rows: { _array: [{ b: 2 }] } })
      .mockResolvedValueOnce({ rows: undefined, rowsAffected: 3 });
    const db = fakeDb(execute);
    mockOpen.mockReturnValue(db);
    const conn = new OpSqliteDriver().openExisting('ws_a.db', RAW);
    expect(await conn.execute('S', [1])).toEqual({ rows: [{ a: 1 }], rowsAffected: 0 });
    expect(execute).toHaveBeenCalledWith('S', [1]);
    expect(await conn.execute('S')).toEqual({ rows: [{ b: 2 }], rowsAffected: 0 });
    expect(await conn.execute('S')).toEqual({ rows: [], rowsAffected: 3 });
    conn.close();
    expect(db.close).toHaveBeenCalledTimes(1);
  });

  describe('containment: every handle is retained, closed or not', () => {
    test('each successful open adds one handle and closing never removes it', async () => {
      const before = retainedHandleCount();
      mockOpen.mockImplementation(() => fakeDb(jest.fn().mockResolvedValue({ rows: [], rowsAffected: 0 })));
      const driver = new OpSqliteDriver();
      const a = driver.openExisting('ws_a.db', RAW);
      const b = driver.openNew('ws_b.db', RAW);
      expect(retainedHandleCount()).toBe(before + 2);
      a.close();
      b.close();
      expect(retainedHandleCount()).toBe(before + 2);
      await driver.probeUnkeyed('ws_c.db'); // opens and closes a probe handle
      expect(retainedHandleCount()).toBe(before + 3);
    });

    test('an open that throws creates no handle to retain', async () => {
      const before = retainedHandleCount();
      mockOpen.mockImplementation(() => {
        throw new Error('unable to open database file (code 14)');
      });
      expect(() => new OpSqliteDriver().openExisting('ws_a.db', RAW)).toThrow();
      await expect(new OpSqliteDriver().probeUnkeyed('ws_a.db')).resolves.toBe('absent');
      expect(retainedHandleCount()).toBe(before);
    });

    test('1,000 open and close cycles keep all 1,000 handles', () => {
      const before = retainedHandleCount();
      mockOpen.mockImplementation(() => fakeDb(jest.fn()));
      const driver = new OpSqliteDriver();
      for (let i = 0; i < 1000; i++) {
        driver.openNew('ws_a.db', RAW).close();
      }
      expect(retainedHandleCount()).toBe(before + 1000);
    });
  });

  describe('probeUnkeyed', () => {
    test('absent when the file cannot be opened (code 14); never creates and never reads a key', async () => {
      mockOpen.mockImplementation(() => {
        throw new Error('[op-sqlite] could not open database: unable to open database file (code 14, extended code 14)');
      });
      expect(await new OpSqliteDriver().probeUnkeyed('ws_a.db')).toBe('absent');
      expect(mockOpen).toHaveBeenCalledWith({ name: 'ws_a.db', failOnCreate: true, readOnly: true });
    });

    test('locked when the keyless read fails with code 26 (the encrypted state)', async () => {
      const db = fakeDb(jest.fn().mockRejectedValue(Object.assign(new Error('file is not a database'), { code: 26 })));
      mockOpen.mockReturnValue(db);
      expect(await new OpSqliteDriver().probeUnkeyed('ws_a.db')).toBe('locked');
      expect(db.close).toHaveBeenCalled();
    });

    test('plaintext when the keyless read succeeds', async () => {
      const db = fakeDb(jest.fn().mockResolvedValue({ rows: [{ n: 0 }], rowsAffected: 0 }));
      mockOpen.mockReturnValue(db);
      expect(await new OpSqliteDriver().probeUnkeyed('ws_a.db')).toBe('plaintext');
      expect(db.close).toHaveBeenCalled();
    });

    test('other failures are reported as OPEN_FAILED, not guessed', async () => {
      mockOpen.mockImplementation(() => {
        throw new Error('unexpected');
      });
      await expect(new OpSqliteDriver().probeUnkeyed('x.db')).rejects.toMatchObject({ code: 'OPEN_FAILED' });
      const db = fakeDb(jest.fn().mockRejectedValue(Object.assign(new Error('io'), { code: 10 })));
      mockOpen.mockReturnValue(db);
      await expect(new OpSqliteDriver().probeUnkeyed('x.db')).rejects.toMatchObject({ code: 'OPEN_FAILED' });
      expect(db.close).toHaveBeenCalled();
    });
  });
});

describe('Database layer source hygiene', () => {
  const dir = path.join(__dirname, '..', 'src', 'services', 'storage');
  const files: { name: string; text: string }[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() && /\.ts$/.test(entry.name)) {
      files.push({ name: entry.name, text: fs.readFileSync(path.join(dir, entry.name), 'utf8') });
    }
  }
  // Comments and strings are not code; strip them for the pattern checks.
  const code = (text: string) =>
    text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('no storage file logs (keys must never reach the console)', () => {
    for (const { name, text } of files) {
      expect({ name, hit: /\bconsole\s*\./.test(code(text)) }).toEqual({ name, hit: false });
    }
  });

  test('keys are never generated with Math.random', () => {
    for (const { name, text } of files) {
      expect({ name, hit: /Math\.random/.test(code(text)) }).toEqual({ name, hit: false });
    }
  });

  test('only OpSqliteDriver imports the native database module', () => {
    const importers = files.filter(f => /from\s+['"]@op-engineering\/op-sqlite['"]/.test(f.text)).map(f => f.name);
    expect(importers).toEqual(['OpSqliteDriver.ts']);
  });

  // Whole of src: nothing else may import the engine or use the calls the containment forbids.
  const srcFiles: { name: string; text: string }[] = [];
  const walk = (folder: string) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '__tests__') {
          walk(full);
        }
      } else if (/\.tsx?$/.test(entry.name)) {
        srcFiles.push({ name: path.relative(path.join(__dirname, '..'), full), text: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(path.join(__dirname, '..', 'src'));

  test('src has files to scan (the scan itself is alive)', () => {
    expect(srcFiles.length).toBeGreaterThan(100);
  });

  test('nothing in src imports op-sqlite except OpSqliteDriver', () => {
    const importers = srcFiles
      .filter(f => /@op-engineering\/op-sqlite/.test(code(f.text).replace(/\/\*[\s\S]*?\*\//g, '')))
      .map(f => f.name.replace(/\\/g, '/'));
    expect(importers).toEqual(['src/services/storage/OpSqliteDriver.ts']);
  });

  test('no prepareStatement, reactiveExecute or executeBatch anywhere in src', () => {
    for (const { name, text } of srcFiles) {
      expect({ name, hit: /\b(prepareStatement|reactiveExecute|executeBatch)\b/.test(code(text)) }).toEqual({ name, hit: false });
    }
  });

  test('the workspace layer never closes the workspace connection on lock', () => {
    const manager = srcFiles.find(f => /WorkspaceManager\.ts$/.test(f.name));
    const lock = /private async doLock\(\)[\s\S]*?\n {2}\}\n/.exec(manager?.text ?? '')?.[0] ?? '';
    expect(lock).not.toBe('');
    expect(/\.close\(\)/.test(code(lock))).toBe(false);
  });

  test('the engine-independent layer never passes an empty or missing key to a driver open call', () => {
    const adapter = files.find(f => f.name === 'SqlCipherDatabase.ts')?.text ?? '';
    const calls = code(adapter).match(/driver\.open(?:Existing|New)\([^)]*\)/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call).toMatch(/toSqlcipherRawKey\(\)/);
    }
  });
});
