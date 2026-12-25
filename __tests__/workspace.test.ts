// Native Keychain replaced by a recording fake (behaviour observed on a device in M2-0).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { DatabaseError } from '../src/services/storage/databaseErrors';
import { DatabaseKey } from '../src/services/storage/databaseKey';
import { readDbIdentity } from '../src/services/workspace/dbIdentity';
import { KeychainKeyStore } from '../src/services/workspace/KeychainKeyStore';
import { DenyAllGate, RegistryUnavailableError } from '../src/services/workspace/ports';
import { WorkspaceManager } from '../src/services/workspace/WorkspaceManager';
import {
  assertValidRecord,
  assertValidRefs,
  assertWorkspaceId,
  databaseNameFor,
  generateWorkspaceId,
  isWorkspaceId,
  keyServiceFor,
  metaServiceFor,
  parseService,
  WorkspaceError,
} from '../src/services/workspace/workspaceTypes';
import type { WorkspaceId, WorkspaceRecord } from '../src/services/workspace/workspaceTypes';
import { fakeKeychain, keychainModule } from '../test-utils/fakeKeychain';
import {
  CrashPlan,
  crashingDriver,
  crashingKeyStore,
  crashingRegistry,
  createKit,
  InMemoryWorkspaceRegistry,
  REFS_A,
  REFS_B,
  REFS_OTHER_ACCOUNT,
  ScriptedGate,
  seededFill,
  SimulatedCrash,
} from '../test-utils/workspaceTestKit';
import type { Kit } from '../test-utils/workspaceTestKit';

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
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

beforeEach(() => {
  fakeKeychain.reset();
});

// ---------------------------------------------------------------- helpers
function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  expect(result.ok).toBe(true);
  return result as Extract<T, { ok: true }>;
}
function fail<T extends { ok: boolean }>(result: T): Extract<T, { ok: false }> {
  expect(result.ok).toBe(false);
  return result as Extract<T, { ok: false }>;
}

function dump(kit: Kit, name: string): string {
  const db = kit.driver.dbOf(name);
  const parts = [JSON.stringify(db.exec('SELECT type, name, sql FROM sqlite_master'))];
  try {
    parts.push(JSON.stringify(db.exec('SELECT * FROM db_identity')));
  } catch {
    // no identity table
  }
  return parts.join('|');
}

/** Identity, key and content of every file, to prove nothing was recreated, re-keyed or changed. */
function filesState(kit: Kit) {
  return new Map(
    [...kit.driver.files.entries()].map(([name, file]) => [
      name,
      { identity: file.db, key: file.key, empty: file.empty, dump: dump(kit, name) },
    ]),
  );
}

function expectFilesUnchanged(kit: Kit, before: ReturnType<typeof filesState>) {
  const after = filesState(kit);
  expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
  for (const [name, was] of before) {
    const now = after.get(name)!;
    expect(now.identity).toBe(was.identity);
    expect(now.key).toBe(was.key);
    expect(now.dump).toBe(was.dump);
  }
}

const keyHexOf = (id: WorkspaceId, generation = 1) =>
  fakeKeychain.items.get(keyServiceFor(id, generation))!.password;

async function createWorkspace(kit: Kit, refs = REFS_A) {
  return ok(await kit.manager.createWorkspace(refs));
}

const SECRET_TEXT = [REFS_A.accountRef, REFS_A.companyRef, REFS_B.companyRef, REFS_OTHER_ACCOUNT.accountRef];

/** Fails if any secret (references, key hex) appears in the serialised value. */
function expectNoLeak(value: unknown, extra: string[] = []) {
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
  for (const secret of [...SECRET_TEXT, ...extra]) {
    expect(text).not.toContain(secret);
  }
}

function allKeyHexes(): string[] {
  return [...fakeKeychain.items.entries()].filter(([s]) => s.includes('.key.g')).map(([, v]) => v.password);
}

// ===========================================================================
describe('Identifiers, references and records', () => {
  test('generateWorkspaceId: 32 lower-case hex from the secure source, never from references', () => {
    const id = generateWorkspaceId(seededFill(5));
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(generateWorkspaceId(seededFill(6))).not.toBe(id);
    expect(isWorkspaceId(id)).toBe(true);
  });

  test('generateWorkspaceId rejects a broken random source and a missing one', () => {
    expect(() => generateWorkspaceId(bytes => bytes)).toThrow(DatabaseError);
    expect(() => generateWorkspaceId(bytes => bytes.fill(0x41))).toThrow(DatabaseError);
    const g = globalThis as { crypto?: unknown };
    const saved = g.crypto;
    g.crypto = undefined;
    try {
      expect(() => generateWorkspaceId()).toThrow(DatabaseError);
    } finally {
      g.crypto = saved;
    }
  });

  test.each([
    ['empty account', { accountRef: '', companyRef: 'c' }],
    ['empty company', { accountRef: 'a', companyRef: '' }],
    ['leading space', { accountRef: ' a', companyRef: 'c' }],
    ['trailing space', { accountRef: 'a', companyRef: 'c ' }],
    ['control character', { accountRef: 'a\u0001b', companyRef: 'c' }],
    ['newline', { accountRef: 'a', companyRef: 'c\nd' }],
    ['too long', { accountRef: 'a'.repeat(257), companyRef: 'c' }],
    ['not a string', { accountRef: 42 as unknown as string, companyRef: 'c' }],
    ['null', { accountRef: null as unknown as string, companyRef: 'c' }],
  ])('rejects an invalid reference: %s', (_label, refs) => {
    let caught: unknown;
    try {
      assertValidRefs(refs);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(WorkspaceError);
    expect((caught as WorkspaceError).code).toBe('INVALID_REF');
    expect((caught as Error).message).not.toContain('a\u0001b');
  });

  test('accepts opaque references of any ordinary shape, including unicode and 256 characters', () => {
    expect(() => assertValidRefs({ accountRef: 'ශ්‍රී-account', companyRef: 'c'.repeat(256) })).not.toThrow();
  });

  test('assertWorkspaceId rejects anything that is not 32 lower-case hex', () => {
    for (const bad of ['', 'ABCDEF0123456789ABCDEF0123456789', 'g'.repeat(32), 'a'.repeat(31), 'a'.repeat(33), 'x\'' + 'a'.repeat(30) + '\'', null, 5]) {
      expect(() => assertWorkspaceId(bad)).toThrow(WorkspaceError);
    }
  });

  test('service and file names contain only the random id and the generation', () => {
    const id = generateWorkspaceId(seededFill(9));
    expect(metaServiceFor(id)).toBe(`tealeaf.ws.${id}.meta`);
    expect(keyServiceFor(id, 3)).toBe(`tealeaf.ws.${id}.key.g3`);
    expect(databaseNameFor(id, 2)).toBe(`ws_${id}-g2.db`);
    expect(parseService(metaServiceFor(id))).toEqual({ kind: 'meta', workspaceId: id });
    expect(parseService(keyServiceFor(id, 12))).toEqual({ kind: 'key', workspaceId: id, generation: 12 });
    for (const foreign of ['', 'com.other.app', `tealeaf.ws.${id}.key.g0`, `tealeaf.ws.${id}.key.g`, `tealeaf.ws.${id}.other`, `tealeaf.ws.XYZ.meta`, `tealeaf.ws.${id}.meta.x`]) {
      expect(parseService(foreign)).toBeUndefined();
    }
  });

  test('record validation: exact shape and ranges, no free text, no extra fields', () => {
    const good: WorkspaceRecord = {
      workspaceId: 'a'.repeat(32),
      generation: 1,
      state: 'ACTIVE',
      unsyncedCount: 0,
      lastUsedAt: 1,
    };
    expect(() => assertValidRecord(good)).not.toThrow();
    const bad: unknown[] = [
      null,
      [],
      'x',
      { ...good, company: 'North Estate' },
      { ...good, accountRef: 'x' },
      { ...good, workspaceId: 'a'.repeat(31) },
      { ...good, workspaceId: 'A'.repeat(32) },
      { ...good, generation: 0 },
      { ...good, generation: 10000 },
      { ...good, generation: 1.5 },
      { ...good, state: 'ACTIVE ' },
      { ...good, state: 'ENDED' },
      { ...good, unsyncedCount: -1 },
      { ...good, unsyncedCount: 1_000_001 },
      { ...good, unsyncedCount: NaN },
      { ...good, lastUsedAt: -1 },
      { ...good, lastUsedAt: 8.64e15 + 1 },
      { ...good, lastUsedAt: '1' },
      { workspaceId: good.workspaceId },
      JSON.parse('{"__proto__": {"polluted": true}, "workspaceId": "' + 'a'.repeat(32) + '"}'),
    ];
    for (const record of bad) {
      expect(() => assertValidRecord(record)).toThrow(WorkspaceError);
    }
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  test('the in-memory registry validates, and removes only a CREATING intent', async () => {
    const registry = new InMemoryWorkspaceRegistry();
    const record: WorkspaceRecord = { workspaceId: 'b'.repeat(32), generation: 1, state: 'ACTIVE', unsyncedCount: 0, lastUsedAt: 5 };
    await registry.put(record);
    await expect(registry.removeCreatingIntent(record.workspaceId, 1)).rejects.toThrow(WorkspaceError);
    expect(await registry.list()).toEqual([record]);
    await expect(registry.put({ ...record, extra: 1 } as unknown as WorkspaceRecord)).rejects.toThrow(WorkspaceError);
    await registry.put({ ...record, generation: 2, state: 'CREATING' });
    await registry.removeCreatingIntent(record.workspaceId, 2);
    expect(await registry.list()).toEqual([record]);
  });
});

// ===========================================================================
describe('KeychainKeyStore: distinct outcomes, no overwrite, no delete', () => {
  const id = generateWorkspaceId(seededFill(21));
  const key = () => DatabaseKey.fromHex('0123456789abcdef'.repeat(4));

  test('missing, present, corrupted value: three different outcomes for a key', async () => {
    const store = new KeychainKeyStore();
    expect(await store.readKey(id, 1)).toEqual({ status: 'missing' });
    expect(await store.hasKey(id, 1)).toEqual({ status: 'missing' });
    expect(await store.writeKey(id, 1, key())).toEqual({ status: 'written' });
    const read = await store.readKey(id, 1);
    expect(read.status).toBe('present');
    expect((read as { value: DatabaseKey }).value.exposeHex()).toBe('0123456789abcdef'.repeat(4));
    expect(await store.hasKey(id, 1)).toEqual({ status: 'present', value: true });
    fakeKeychain.corruptValue(keyServiceFor(id, 1), { username: 'key', password: 'not-a-key' });
    expect(await store.readKey(id, 1)).toEqual({ status: 'corrupted', reason: 'VALUE_INVALID' });
    fakeKeychain.corruptValue(keyServiceFor(id, 1), { username: 'key', password: '' });
    expect(await store.readKey(id, 1)).toEqual({ status: 'corrupted', reason: 'VALUE_INVALID' });
    fakeKeychain.corruptValue(keyServiceFor(id, 1), { username: 'key', password: 'x\'' + '0123456789abcdef'.repeat(4) + '\'' });
    expect(await store.readKey(id, 1)).toEqual({ status: 'corrupted', reason: 'VALUE_INVALID' });
  });

  test('a corrupted STORE and an unavailable store are reported for every operation, and are different', async () => {
    const store = new KeychainKeyStore();
    await store.writeKey(id, 1, key());
    await store.writeMeta(id, REFS_A);
    for (const [mode, expected] of [
      ['corrupted', { status: 'corrupted', reason: 'STORE_CORRUPTED' }],
      ['unavailable', { status: 'unavailable', reason: 'STORE_ERROR' }],
    ] as const) {
      fakeKeychain.mode = mode;
      expect(await store.readKey(id, 1)).toEqual(expected);
      expect(await store.hasKey(id, 1)).toEqual(expected);
      expect(await store.readMeta(id)).toEqual(expected);
      expect(await store.list()).toEqual(expected);
      expect(await store.writeKey(generateWorkspaceId(seededFill(22)), 1, key())).toEqual(expected);
      expect(await store.writeMeta(generateWorkspaceId(seededFill(23)), REFS_A)).toEqual(expected);
    }
    fakeKeychain.mode = 'ok';
    expect((await store.readKey(id, 1)).status).toBe('present');
  });

  test('never overwrites: a second write reports "exists" and leaves the original untouched', async () => {
    const store = new KeychainKeyStore();
    expect(await store.writeKey(id, 1, key())).toEqual({ status: 'written' });
    const other = DatabaseKey.fromHex('fedcba9876543210'.repeat(4));
    expect(await store.writeKey(id, 1, other)).toEqual({ status: 'exists' });
    expect(await store.writeMeta(id, REFS_A)).toEqual({ status: 'written' });
    expect(await store.writeMeta(id, REFS_B)).toEqual({ status: 'exists' });
    expect(fakeKeychain.overwriteCount).toBe(0);
    expect(fakeKeychain.items.get(keyServiceFor(id, 1))!.password).toBe('0123456789abcdef'.repeat(4));
    expect(fakeKeychain.items.get(metaServiceFor(id))).toEqual({ username: REFS_A.accountRef, password: REFS_A.companyRef });
    expect(fakeKeychain.setCalls).toEqual([keyServiceFor(id, 1), metaServiceFor(id)]);
  });

  test('simultaneous writes to one item: exactly one succeeds, nothing is overwritten', async () => {
    const store = new KeychainKeyStore();
    const results = await Promise.all([
      store.writeKey(id, 1, key()),
      store.writeKey(id, 1, DatabaseKey.fromHex('fedcba9876543210'.repeat(4))),
      store.writeKey(id, 1, DatabaseKey.fromHex('00112233445566778899aabbccddeeff'.repeat(2))),
    ]);
    expect(results.map(r => r.status).sort()).toEqual(['exists', 'exists', 'written']);
    expect(fakeKeychain.overwriteCount).toBe(0);
  });

  test('a write that the native layer reports as failed is "unavailable", not success', async () => {
    const store = new KeychainKeyStore();
    const original = keychainModule.setGenericPassword;
    keychainModule.setGenericPassword = (async () => false) as unknown as typeof original;
    try {
      expect(await store.writeKey(id, 1, key())).toEqual({ status: 'unavailable', reason: 'STORE_ERROR' });
    } finally {
      keychainModule.setGenericPassword = original;
    }
  });

  test('a write whose read-back differs is "corrupted", not success', async () => {
    const store = new KeychainKeyStore();
    const original = keychainModule.setGenericPassword;
    keychainModule.setGenericPassword = (async (u: string, _p: string, o?: { service?: string }) => {
      fakeKeychain.items.set(o?.service ?? 'default', { username: u, password: 'tampered' });
      return { service: o?.service, storage: 'fake' };
    }) as unknown as typeof original;
    try {
      expect(await store.writeKey(id, 1, key())).toEqual({ status: 'corrupted', reason: 'VALUE_INVALID' });
    } finally {
      keychainModule.setGenericPassword = original;
    }
  });

  test('mapping values: stored encrypted as username/password, validated when read', async () => {
    const store = new KeychainKeyStore();
    await store.writeMeta(id, REFS_A);
    expect(await store.readMeta(id)).toEqual({ status: 'present', value: REFS_A });
    fakeKeychain.corruptValue(metaServiceFor(id), { username: '', password: 'c' });
    expect(await store.readMeta(id)).toEqual({ status: 'corrupted', reason: 'VALUE_INVALID' });
    fakeKeychain.corruptValue(metaServiceFor(id), { username: 'a\u0000', password: 'c' });
    expect(await store.readMeta(id)).toEqual({ status: 'corrupted', reason: 'VALUE_INVALID' });
    await expect(store.writeMeta(id, { accountRef: '', companyRef: 'c' })).rejects.toBeInstanceOf(WorkspaceError);
  });

  test('list: recognises this app only, counts unrecognised names, ignores other apps entirely', async () => {
    const store = new KeychainKeyStore();
    await store.writeMeta(id, REFS_A);
    await store.writeKey(id, 1, key());
    await store.writeKey(id, 2, DatabaseKey.fromHex('fedcba9876543210'.repeat(4)));
    fakeKeychain.items.set('com.other.service', { username: 'u', password: 'p' });
    fakeKeychain.items.set('tealeaf.ws.not-a-workspace', { username: 'u', password: 'p' });
    const listing = await store.list();
    expect(listing).toEqual({
      status: 'present',
      value: {
        metaIds: [id],
        keys: [
          { workspaceId: id, generation: 1 },
          { workspaceId: id, generation: 2 },
        ],
        unrecognised: 1,
      },
    });
  });

  test('hasKey and list never read a value (no key is decrypted for an existence check)', async () => {
    const store = new KeychainKeyStore();
    await store.writeKey(id, 1, key());
    fakeKeychain.readCalls = [];
    await store.hasKey(id, 1);
    await store.list();
    expect(fakeKeychain.readCalls).toEqual([]);
  });

  test('results never contain key material or references', async () => {
    const store = new KeychainKeyStore();
    const outputs = [
      await store.writeMeta(id, REFS_A),
      await store.writeKey(id, 1, key()),
      await store.readMeta(id),
      await store.list(),
      await store.hasKey(id, 1),
    ];
    const keyOutcome = await store.readKey(id, 1);
    expect(JSON.stringify(keyOutcome)).not.toContain('0123456789abcdef');
    expect(String((keyOutcome as { value: DatabaseKey }).value)).not.toContain('0123456789abcdef');
    expectNoLeak(outputs.slice(0, 1).concat(outputs.slice(1, 2), outputs.slice(3)), ['0123456789abcdef']);
  });

  test('the class has no delete, reset, clear or overwrite method', () => {
    const names = Object.getOwnPropertyNames(KeychainKeyStore.prototype);
    expect(names.filter(n => /delete|remove|reset|clear|purge|overwrite|replace/i.test(n))).toEqual([]);
    expect(fakeKeychain.resetCalls).toBe(0);
  });
});

// ===========================================================================
describe('Creating a workspace', () => {
  test('creates identity, mapping, key, encrypted database, bootstrap identity and a registry entry', async () => {
    const kit = await createKit();
    const created = await createWorkspace(kit);
    const id = created.workspaceId;
    expect(created).toMatchObject({ generation: 1, resumed: false });
    expect(isWorkspaceId(id)).toBe(true);

    expect((await kit.registry.list())).toEqual([
      { workspaceId: id, generation: 1, state: 'ACTIVE', unsyncedCount: 0, lastUsedAt: kit.now.value },
    ]);
    expect([...fakeKeychain.items.keys()].sort()).toEqual([keyServiceFor(id, 1), metaServiceFor(id)].sort());
    expect(fakeKeychain.items.get(metaServiceFor(id))).toEqual({ username: REFS_A.accountRef, password: REFS_A.companyRef });
    expect(keyHexOf(id)).toMatch(/^[0-9a-f]{64}$/);

    const name = databaseNameFor(id, 1);
    expect(kit.driver.keyOf(name)).toBe(`x'${keyHexOf(id)}'`); // encrypted, raw key form
    const identity = kit.driver.dbOf(name).exec(
      'SELECT workspace_id, account_ref, company_ref, generation, predecessor_generation, created_at FROM db_identity',
    )[0].values[0];
    expect(identity).toEqual([id, REFS_A.accountRef, REFS_A.companyRef, 1, null, kit.now.value]);
    expect(fakeKeychain.overwriteCount).toBe(0);
    expect(fakeKeychain.resetCalls).toBe(0);
  });

  test('db_identity is the ONLY application table created', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const tables = kit.driver
      .dbOf(databaseNameFor(workspaceId, 1))
      .exec("SELECT name FROM sqlite_master WHERE type = 'table'")[0].values.flat();
    expect(tables).toEqual(['db_identity']);
  });

  test('db_identity cannot be changed or deleted through SQL', async () => {
    const kit = await createKit();
    await createWorkspace(kit);
    const unlocked = ok(await kit.manager.unlock(REFS_A));
    await expect(unlocked.database.execute("UPDATE db_identity SET account_ref = 'x'")).rejects.toMatchObject({ code: 'QUERY_FAILED' });
    await expect(unlocked.database.execute('DELETE FROM db_identity')).rejects.toMatchObject({ code: 'QUERY_FAILED' });
    const read = await readDbIdentity(unlocked.database);
    expect(read.status).toBe('present');
  });

  test('keeps references out of service names, file names, the registry and every result', async () => {
    const kit = await createKit();
    const created = await createWorkspace(kit);
    const secrets = [...allKeyHexes()];
    expectNoLeak([...fakeKeychain.items.keys()], secrets);
    expectNoLeak([...kit.driver.files.keys()], secrets);
    expectNoLeak((await kit.registry.list()), secrets);
    expectNoLeak(created, secrets);
    expectNoLeak(kit.driver.calls, secrets);
    expectNoLeak(kit.gate.requests.map(r => ({ purpose: r.purpose, workspaceId: r.workspaceId })), secrets);
  });

  test('opens the database only with the raw x\'<64 hex> key, never without or empty', async () => {
    const kit = await createKit();
    await createWorkspace(kit);
    await kit.manager.unlock(REFS_A);
    for (const call of kit.driver.calls) {
      if (call.kind !== 'probeUnkeyed') {
        expect(call.keyKind).toBe('raw64');
      }
    }
    for (const name of kit.driver.files.keys()) {
      expect(kit.driver.keyOf(name)).not.toBeNull();
    }
  });

  test('the same pair twice does not create a second workspace', async () => {
    const kit = await createKit();
    const first = await createWorkspace(kit);
    const again = fail(await kit.manager.createWorkspace(REFS_A));
    expect(again).toMatchObject({ reason: 'WORKSPACE_EXISTS', workspaceId: first.workspaceId });
    expect((await kit.registry.list())).toHaveLength(1);
    expect(fakeKeychain.items.size).toBe(2);
  });

  test('a different company, or a different account, gets its own workspace, key and file', async () => {
    const kit = await createKit();
    const a = await createWorkspace(kit, REFS_A);
    const b = await createWorkspace(kit, REFS_B);
    const c = await createWorkspace(kit, REFS_OTHER_ACCOUNT);
    const ids = [a, b, c].map(r => r.workspaceId);
    expect(new Set(ids).size).toBe(3);
    expect(new Set(ids.map(i => keyHexOf(i))).size).toBe(3);
    expect(kit.driver.files.size).toBe(3);
    expect((await kit.registry.list())).toHaveLength(3);
  });

  test('refuses to create without an allowed gate decision and writes nothing', async () => {
    const kit = await createKit();
    kit.gate.decision = { allowed: false, reason: 'NO_POLICY' };
    const failure = fail(await kit.manager.createWorkspace(REFS_A));
    expect(failure).toMatchObject({ reason: 'ACCESS_DENIED', gate: 'NO_POLICY' });
    expect(fakeKeychain.items.size).toBe(0);
    expect(fakeKeychain.setCalls).toEqual([]);
    expect((await kit.registry.list())).toEqual([]);
    expect(kit.driver.files.size).toBe(0);
    expect(kit.gate.requests.map(r => [r.purpose, r.workspaceId])).toEqual([['create', null]]);
  });

  test('invalid references throw before anything is touched', async () => {
    const kit = await createKit();
    await expect(kit.manager.createWorkspace({ accountRef: '', companyRef: 'c' })).rejects.toBeInstanceOf(WorkspaceError);
    await expect(kit.manager.unlock({ accountRef: 'a', companyRef: '' })).rejects.toBeInstanceOf(WorkspaceError);
    await expect(kit.manager.startNewGeneration({ accountRef: ' a', companyRef: 'c' })).rejects.toBeInstanceOf(WorkspaceError);
    expect(fakeKeychain.setCalls).toEqual([]);
    expect(kit.driver.calls).toEqual([]);
    expect(kit.gate.requests).toEqual([]);
  });
});

// ===========================================================================
describe('Offline-access gate: default deny-all, evaluated before any key is read', () => {
  test('DenyAllGate denies every request with NO_POLICY', async () => {
    expect(await new DenyAllGate().check()).toEqual({ allowed: false, reason: 'NO_POLICY' });
  });

  test('a manager built without a gate denies create and unlock, and reads/writes no key', async () => {
    const kit = await createKit();
    const created = await createWorkspace(kit);
    const writesBefore = fakeKeychain.setCalls.length;
    const filesBefore = filesState(kit);
    fakeKeychain.readCalls = [];

    const noGate = new WorkspaceManager({ keyStore: kit.keyStore, registry: kit.registry, driver: kit.driver });
    expect(fail(await noGate.createWorkspace(REFS_B))).toMatchObject({ reason: 'ACCESS_DENIED', gate: 'NO_POLICY' });
    expect(fail(await noGate.unlock(REFS_A))).toMatchObject({ reason: 'ACCESS_DENIED', gate: 'NO_POLICY', workspaceId: created.workspaceId });
    expect(await noGate.startNewGeneration(REFS_A)).toMatchObject({ ok: false });

    expect(fakeKeychain.readCalls.filter(s => s.includes('.key.'))).toEqual([]);
    expect(fakeKeychain.setCalls.length).toBe(writesBefore);
    expect((await kit.registry.list())).toHaveLength(1);
    expect((await kit.registry.list())[0].state).toBe('ACTIVE'); // NO_POLICY is never persisted as a state
    expectFilesUnchanged(kit, filesBefore);
  });

  test('a denied unlock never reads the key (only mapping items are read)', async () => {
    const kit = await createKit();
    await createWorkspace(kit);
    kit.gate.decision = { allowed: false, reason: 'REVOKED' };
    fakeKeychain.readCalls = [];
    const opensBefore = kit.driver.calls.filter(c => c.kind === 'openExisting').length;
    expect(fail(await kit.manager.unlock(REFS_A)).reason).toBe('ACCESS_DENIED');
    expect(fakeKeychain.readCalls.every(s => s.endsWith('.meta'))).toBe(true);
    expect(kit.driver.calls.filter(c => c.kind === 'openExisting')).toHaveLength(opensBefore); // no database opened
  });

  test('EXPIRED and REVOKED are persisted as states; NO_POLICY is not; allowing again restores ACTIVE', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const state = async () => (await kit.registry.list()).find(r => r.workspaceId === workspaceId)!.state;

    kit.gate.decision = { allowed: false, reason: 'EXPIRED' };
    expect(fail(await kit.manager.unlock(REFS_A))).toMatchObject({ gate: 'EXPIRED' });
    expect(await state()).toBe('ACCESS_EXPIRED');
    kit.gate.decision = { allowed: false, reason: 'NO_POLICY' };
    await kit.manager.unlock(REFS_A);
    expect(await state()).toBe('ACCESS_EXPIRED');
    kit.gate.decision = { allowed: false, reason: 'REVOKED' };
    await kit.manager.unlock(REFS_A);
    expect(await state()).toBe('ACCESS_REVOKED');
    kit.gate.decision = { allowed: true };
    ok(await kit.manager.unlock(REFS_A));
    expect(await state()).toBe('ACTIVE');
    expect(fakeKeychain.overwriteCount).toBe(0);
  });

  test('the gate sees the purpose of each request', async () => {
    const kit = await createKit();
    await createWorkspace(kit);
    await kit.manager.unlock(REFS_A);
    expect(kit.gate.requests.map(r => r.purpose)).toEqual(['create', 'unlock']);
    expect(kit.gate.requests[1].workspaceId).toMatch(/^[0-9a-f]{32}$/);
  });
});

// ===========================================================================
describe('Unlock, lock and switching', () => {
  test('unlock returns a working encrypted database; lock refuses use but never closes it; unlock again reuses the same connection', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const unlocked = ok(await kit.manager.unlock(REFS_A));
    expect(unlocked.workspaceId).toBe(workspaceId);
    expect(unlocked.generation).toBe(1);
    expect(kit.manager.activeWorkspace()).toEqual({ workspaceId, generation: 1 });
    expect((await unlocked.database.execute('SELECT workspace_id FROM db_identity')).rows).toEqual([{ workspace_id: workspaceId }]);

    await kit.manager.lock();
    expect(kit.manager.activeWorkspace()).toBeNull();
    // Containment (DB-0): locked, not closed. Every call is refused; the key store is not read.
    await expect(unlocked.database.execute('SELECT 1')).rejects.toMatchObject({ code: 'LOCKED' });
    await expect(unlocked.database.transaction(async () => 1)).rejects.toMatchObject({ code: 'LOCKED' });
    fakeKeychain.readCalls = [];
    await unlocked.database.open();
    await expect(unlocked.database.execute('SELECT 1')).rejects.toMatchObject({ code: 'LOCKED' });
    expect(fakeKeychain.readCalls).toEqual([]);
    expect(kit.driver.connections.filter(c => !c.closed)).toHaveLength(1); // the workspace connection is still open

    const connectionsBefore = kit.driver.connections.length;
    const again = ok(await kit.manager.unlock(REFS_A));
    expect(again.database).toBe(unlocked.database); // the same object: no new connection
    expect(kit.driver.connections).toHaveLength(connectionsBefore);
    expect((await again.database.execute('SELECT workspace_id FROM db_identity')).rows).toEqual([{ workspace_id: workspaceId }]);
  });

  test('lock waits for queued work and never drops it', async () => {
    const kit = await createKit();
    await createWorkspace(kit);
    const { database } = ok(await kit.manager.unlock(REFS_A));
    await database.execute('CREATE TABLE t(v INTEGER)');
    const pending = [1, 2, 3].map(v => database.execute('INSERT INTO t(v) VALUES (?)', [v]));
    await kit.manager.lock(); // queued before the lock: finishes first
    await Promise.all(pending);
    ok(await kit.manager.unlock(REFS_A));
    expect((await database.execute('SELECT count(*) AS n FROM t')).rows).toEqual([{ n: 3 }]);
  });

  test('an unreadable registry fails closed: no unlock, no creation, nothing opened', async () => {
    const kit = await createKit();
    await createWorkspace(kit);
    const broken = new WorkspaceManager({
      keyStore: new KeychainKeyStore(),
      registry: { list: () => Promise.reject(new RegistryUnavailableError('UNREADABLE')), get: () => Promise.reject(new RegistryUnavailableError('UNREADABLE')), put: () => Promise.reject(new RegistryUnavailableError('UNREADABLE')), removeCreatingIntent: () => Promise.reject(new RegistryUnavailableError('UNREADABLE')) },
      driver: kit.driver,
      gate: new ScriptedGate(),
    });
    const opens = kit.driver.connections.length;
    expect(await broken.unlock(REFS_A)).toEqual({ ok: false, reason: 'REGISTRY_UNAVAILABLE' });
    expect(await broken.createWorkspace(REFS_B)).toEqual({ ok: false, reason: 'REGISTRY_UNAVAILABLE' });
    expect(kit.driver.connections).toHaveLength(opens);
  });

  test('unlock updates last-used time and keeps the unsynced count', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    await kit.registry.put({ ...(await kit.registry.list())[0], unsyncedCount: 7 });
    kit.now.value += 5000;
    ok(await kit.manager.unlock(REFS_A));
    expect((await kit.registry.get(workspaceId, 1))).toMatchObject({ unsyncedCount: 7, lastUsedAt: kit.now.value, state: 'ACTIVE' });
  });

  test('a second workspace is refused with RESTART_REQUIRED (D2-2): the first stays unlocked and usable, nothing is changed, and it unlocks again after a lock', async () => {
    const kit = await createKit();
    const a = await createWorkspace(kit, REFS_A);
    const b = await createWorkspace(kit, REFS_B);
    const first = ok(await kit.manager.unlock(REFS_A));
    const refused = fail(await kit.manager.unlock(REFS_B));
    expect(refused).toMatchObject({ reason: 'RESTART_REQUIRED', workspaceId: b.workspaceId });
    expect(kit.manager.activeWorkspace()).toEqual({ workspaceId: a.workspaceId, generation: 1 });
    expect((await first.database.execute('SELECT company_ref FROM db_identity')).rows).toEqual([{ company_ref: REFS_A.companyRef }]);
    // Locked, the process still refuses B (the first connection stays open until the process ends) and still allows A.
    await kit.manager.lock();
    expect(fail(await kit.manager.unlock(REFS_B))).toMatchObject({ reason: 'RESTART_REQUIRED' });
    expect(kit.manager.activeWorkspace()).toBeNull();
    ok(await kit.manager.unlock(REFS_A));
    expect(a.workspaceId).not.toBe(b.workspaceId);
  });

  test('workspace A\'s key cannot open workspace B\'s file', async () => {
    const kit = await createKit();
    const a = await createWorkspace(kit, REFS_A);
    const b = await createWorkspace(kit, REFS_B);
    const wrong = new KeychainKeyStore();
    const keyA = await wrong.readKey(a.workspaceId, 1);
    const conn = kit.driver.openExisting(databaseNameFor(b.workspaceId, 1), `x'${(keyA as { value: DatabaseKey }).value.exposeHex()}'`);
    await expect(conn.execute('SELECT count(*) FROM sqlite_master')).rejects.toMatchObject({ code: 26 });
  });

  test('an unknown pair, or another account\'s company, has no workspace', async () => {
    const kit = await createKit();
    await createWorkspace(kit, REFS_A);
    expect(fail(await kit.manager.unlock(REFS_B))).toMatchObject({ reason: 'NO_WORKSPACE' });
    expect(fail(await kit.manager.unlock(REFS_OTHER_ACCOUNT))).toMatchObject({ reason: 'NO_WORKSPACE' });
  });

  test('a database whose identity does not match is refused, closed and left untouched', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const name = databaseNameFor(workspaceId, 1);
    const db = kit.driver.dbOf(name);
    db.run('DROP TRIGGER db_identity_no_update');
    db.run("UPDATE db_identity SET company_ref = 'tampered'");
    const before = filesState(kit);
    const failure = fail(await kit.manager.unlock(REFS_A));
    expect(failure).toMatchObject({ reason: 'IDENTITY_MISMATCH', workspaceId });
    expect((await kit.registry.get(workspaceId, 1))!.state).toBe('UNREADABLE');
    expect(kit.manager.activeWorkspace()).toBeNull();
    expect(kit.driver.connections[kit.driver.connections.length - 1].closed).toBe(true);
    expectFilesUnchanged(kit, before);
    // And it never silently recovers: still refused on the next attempt.
    expect(fail(await kit.manager.unlock(REFS_A)).reason).toBe('UNREADABLE');
  });

  test('a file swapped for another workspace\'s file is UNREADABLE and nothing is changed', async () => {
    const kit = await createKit();
    const a = await createWorkspace(kit, REFS_A);
    const b = await createWorkspace(kit, REFS_B);
    kit.driver.files.set(databaseNameFor(a.workspaceId, 1), kit.driver.files.get(databaseNameFor(b.workspaceId, 1))!);
    const before = filesState(kit);
    expect(fail(await kit.manager.unlock(REFS_A))).toMatchObject({ reason: 'UNREADABLE', detail: 'LOCKED_OR_CORRUPT' });
    expectFilesUnchanged(kit, before);
  });

  test('a plaintext file under the workspace name is never used or replaced', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const name = databaseNameFor(workspaceId, 1);
    kit.driver.seedPlaintext(name, db => db.run('CREATE TABLE secret (v)'));
    const before = filesState(kit);
    expect(fail(await kit.manager.unlock(REFS_A))).toMatchObject({ reason: 'UNREADABLE', detail: 'PLAINTEXT_DETECTED' });
    expectFilesUnchanged(kit, before);
    expect(kit.driver.keyOf(name)).toBeNull(); // still the plaintext file, not re-keyed
  });

  test('a missing database file with a stored key is UNREADABLE and is never recreated', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    kit.driver.files.delete(databaseNameFor(workspaceId, 1));
    const callsBefore = kit.driver.calls.length;
    expect(fail(await kit.manager.unlock(REFS_A))).toMatchObject({ reason: 'UNREADABLE', detail: 'NOT_FOUND' });
    expect(kit.driver.files.size).toBe(0);
    expect(kit.driver.calls.slice(callsBefore).some(c => c.kind === 'openNew')).toBe(false);
  });

  test('operations on one workspace are serialised', async () => {
    const kit = await createKit();
    await createWorkspace(kit, REFS_A);
    await createWorkspace(kit, REFS_B);
    const results = await Promise.all([kit.manager.unlock(REFS_A), kit.manager.unlock(REFS_A), kit.manager.lock(), kit.manager.unlock(REFS_A)]);
    expect(results[0]).toMatchObject({ ok: true });
    expect(results[1]).toMatchObject({ ok: true });
    expect(kit.manager.activeWorkspace()).not.toBeNull();
    // The workspace stays open for the life of the process (DB-0 containment); the other workspace was never opened here.
    expect(kit.driver.connections.filter(c => !c.closed).length).toBe(1);
  });
});

// ===========================================================================
describe('Key states: missing, unavailable and corrupted stay distinct and never trigger recreation', () => {
  test('a missing key locks the workspace; the database and WAL-bearing file are untouched; nothing is recreated', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    fakeKeychain.items.delete(keyServiceFor(workspaceId, 1));
    const filesBefore = filesState(kit);
    const callsBefore = kit.driver.calls.length;
    const writesBefore = fakeKeychain.setCalls.length;

    expect(fail(await kit.manager.unlock(REFS_A))).toMatchObject({ reason: 'LOCKED_KEY_MISSING', workspaceId });
    expect((await kit.registry.get(workspaceId, 1))!.state).toBe('LOCKED_KEY_MISSING');
    // The caller cannot get a replacement by asking to create again.
    expect(fail(await kit.manager.createWorkspace(REFS_A))).toMatchObject({ reason: 'WORKSPACE_EXISTS', workspaceId });

    expectFilesUnchanged(kit, filesBefore);
    expect(fakeKeychain.setCalls.length).toBe(writesBefore);
    expect(kit.driver.calls.slice(callsBefore).filter(c => c.kind === 'openNew')).toEqual([]);
    expect(fakeKeychain.resetCalls).toBe(0);
  });

  test('an invalid stored key value is "corrupted" (not missing), and is never rewritten', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    fakeKeychain.corruptValue(keyServiceFor(workspaceId, 1), { username: 'key', password: 'garbage' });
    const items = fakeKeychain.snapshot();
    const filesBefore = filesState(kit);
    expect(fail(await kit.manager.unlock(REFS_A))).toMatchObject({ reason: 'KEY_STORE_CORRUPTED', workspaceId });
    expect(fakeKeychain.snapshot()).toEqual(items);
    expectFilesUnchanged(kit, filesBefore);
  });

  test('a corrupted store and an unavailable store give different reasons, change nothing, and recover when readable', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const registryBefore = (await kit.registry.list());
    const items = fakeKeychain.snapshot();
    const filesBefore = filesState(kit);
    const writes = fakeKeychain.setCalls.length;
    const callsBefore = kit.driver.calls.length;

    fakeKeychain.mode = 'corrupted';
    for (const attempt of [
      () => kit.manager.unlock(REFS_A),
      () => kit.manager.createWorkspace(REFS_A),
      () => kit.manager.createWorkspace(REFS_B),
      () => kit.manager.startNewGeneration(REFS_A),
    ]) {
      expect(fail(await attempt()).reason).toBe('KEY_STORE_CORRUPTED');
    }
    fakeKeychain.mode = 'unavailable';
    for (const attempt of [
      () => kit.manager.unlock(REFS_A),
      () => kit.manager.createWorkspace(REFS_A),
      () => kit.manager.startNewGeneration(REFS_A),
    ]) {
      expect(fail(await attempt()).reason).toBe('KEY_STORE_UNAVAILABLE');
    }
    expect((await kit.manager.reconcile()).store).toBe('unavailable');
    fakeKeychain.mode = 'corrupted';
    expect((await kit.manager.reconcile()).store).toBe('corrupted');

    fakeKeychain.mode = 'ok';
    expect((await kit.registry.list())).toEqual(registryBefore);
    expect(fakeKeychain.snapshot()).toEqual(items);
    expect(fakeKeychain.setCalls.length).toBe(writes);
    expectFilesUnchanged(kit, filesBefore);
    expect(kit.driver.calls.slice(callsBefore)).toEqual([]);
    // Once the store is readable again everything works.
    expect(ok(await kit.manager.unlock(REFS_A)).workspaceId).toBe(workspaceId);
  });

  test('missing, unavailable and corrupted are three different reasons for the same workspace', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const reasons: string[] = [];

    const saved = fakeKeychain.items.get(keyServiceFor(workspaceId, 1))!;
    fakeKeychain.items.delete(keyServiceFor(workspaceId, 1));
    reasons.push(fail(await kit.manager.unlock(REFS_A)).reason);
    fakeKeychain.items.set(keyServiceFor(workspaceId, 1), saved);

    fakeKeychain.mode = 'unavailable';
    reasons.push(fail(await kit.manager.unlock(REFS_A)).reason);
    fakeKeychain.mode = 'corrupted';
    reasons.push(fail(await kit.manager.unlock(REFS_A)).reason);
    fakeKeychain.mode = 'ok';

    expect(reasons).toEqual(['LOCKED_KEY_MISSING', 'KEY_STORE_UNAVAILABLE', 'KEY_STORE_CORRUPTED']);
  });

  test('a key found again (for example restored) returns the workspace to ACTIVE without data loss', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const saved = fakeKeychain.items.get(keyServiceFor(workspaceId, 1))!;
    fakeKeychain.items.delete(keyServiceFor(workspaceId, 1));
    await kit.manager.unlock(REFS_A);
    expect((await kit.registry.get(workspaceId, 1))!.state).toBe('LOCKED_KEY_MISSING');
    fakeKeychain.items.set(keyServiceFor(workspaceId, 1), saved);
    const unlocked = ok(await kit.manager.unlock(REFS_A));
    expect(unlocked.workspaceId).toBe(workspaceId);
    expect((await kit.registry.get(workspaceId, 1))!.state).toBe('ACTIVE');
  });
});

// ===========================================================================
describe('Mapping states: a failed or ambiguous lookup is never permission to create', () => {
  test('MAPPING_MISSING: an existing database without its mapping is detected, reported and protected', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit, REFS_A);
    const metaItem = fakeKeychain.items.get(metaServiceFor(workspaceId))!;
    fakeKeychain.items.delete(metaServiceFor(workspaceId));
    const filesBefore = filesState(kit);
    const writes = fakeKeychain.setCalls.length;

    const report = await kit.manager.reconcile();
    expect(report.blockers).toContainEqual({ code: 'MAPPING_MISSING', workspaceId });
    expect((await kit.registry.get(workspaceId, 1))!.state).toBe('MAPPING_MISSING');

    // Neither the same pair nor any other pair can create while it is unmapped.
    expect(fail(await kit.manager.createWorkspace(REFS_A))).toMatchObject({ reason: 'CREATION_BLOCKED' });
    expect(fail(await kit.manager.createWorkspace(REFS_B))).toMatchObject({ reason: 'CREATION_BLOCKED' });
    const unlocked = fail(await kit.manager.unlock(REFS_A));
    expect(unlocked.reason).toBe('NO_WORKSPACE');
    expect(unlocked.blockers).toContainEqual({ code: 'MAPPING_MISSING', workspaceId });

    expectFilesUnchanged(kit, filesBefore);
    expect(fakeKeychain.setCalls.length).toBe(writes);
    expect((await kit.registry.list())).toHaveLength(1);

    // Restoring the mapping unblocks everything; nothing was lost.
    fakeKeychain.items.set(metaServiceFor(workspaceId), metaItem);
    expect((await kit.manager.reconcile()).blockers).toEqual([]);
    expect(ok(await kit.manager.unlock(REFS_A)).workspaceId).toBe(workspaceId);
    expect(ok(await kit.manager.createWorkspace(REFS_B)).workspaceId).not.toBe(workspaceId);
  });

  test('MAPPING_CONFLICT: two mappings for one pair are reported, neither is chosen, nothing is created', async () => {
    const kit = await createKit();
    const first = await createWorkspace(kit, REFS_A);
    const second = generateWorkspaceId(seededFill(77));
    fakeKeychain.items.set(metaServiceFor(second), { username: REFS_A.accountRef, password: REFS_A.companyRef });
    fakeKeychain.items.set(keyServiceFor(second, 1), { username: 'key', password: 'fedcba9876543210'.repeat(4) });
    await kit.registry.put({ workspaceId: second, generation: 1, state: 'ACTIVE', unsyncedCount: 0, lastUsedAt: 1 });
    const filesBefore = filesState(kit);

    const report = await kit.manager.reconcile();
    expect(report.blockers).toEqual(
      expect.arrayContaining([
        { code: 'MAPPING_CONFLICT', workspaceId: first.workspaceId },
        { code: 'MAPPING_CONFLICT', workspaceId: second },
      ]),
    );
    expect((await kit.registry.get(first.workspaceId, 1))!.state).toBe('MAPPING_CONFLICT');
    expect(fail(await kit.manager.unlock(REFS_A)).reason).toBe('MAPPING_CONFLICT');
    expect(fail(await kit.manager.createWorkspace(REFS_A)).reason).toBe('MAPPING_CONFLICT');
    expect(fail(await kit.manager.startNewGeneration(REFS_A)).reason).toBe('MAPPING_CONFLICT');
    expect((await kit.registry.list())).toHaveLength(2);
    expectFilesUnchanged(kit, filesBefore);
  });

  test('restart without a registry (the in-memory registry is lost): everything is orphaned, blocked and preserved', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    const filesBefore = filesState(kit);
    const items = fakeKeychain.snapshot();

    // A new process with an empty registry: this is why the persistent registry (A4′) exists.
    const restarted = kit.make({ registry: new InMemoryWorkspaceRegistry() });
    const report = await restarted.reconcile();
    expect(report.blockers).toEqual(
      expect.arrayContaining([
        { code: 'ORPHAN_MAPPING', workspaceId },
        { code: 'ORPHAN_KEY', workspaceId },
      ]),
    );
    expect(fail(await restarted.createWorkspace(REFS_A)).reason).toBe('ORPHAN_MAPPING');
    expect(fail(await restarted.createWorkspace(REFS_B)).reason).toBe('CREATION_BLOCKED');
    expect(fail(await restarted.unlock(REFS_A)).reason).toBe('ORPHAN_MAPPING');
    expectFilesUnchanged(kit, filesBefore);
    expect(fakeKeychain.snapshot()).toEqual(items);
  });

  test('an unreadable mapping value blocks creation (it could be the pair being asked for)', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit, REFS_A);
    fakeKeychain.corruptValue(metaServiceFor(workspaceId), { username: '', password: '' });
    const report = await kit.manager.reconcile();
    expect(report.blockers).toContainEqual({ code: 'MAPPING_UNREADABLE', workspaceId });
    expect(fail(await kit.manager.createWorkspace(REFS_A)).reason).toBe('CREATION_BLOCKED');
    expect(fail(await kit.manager.createWorkspace(REFS_B)).reason).toBe('CREATION_BLOCKED');
  });

  test('an unrecognised item with this app\'s prefix blocks creation; other apps\' items are ignored', async () => {
    const kit = await createKit();
    fakeKeychain.items.set('com.other.app.token', { username: 'u', password: 'p' });
    expect(ok(await kit.manager.createWorkspace(REFS_A)).generation).toBe(1);
    fakeKeychain.items.set('tealeaf.ws.mystery', { username: 'u', password: 'p' });
    expect(fail(await kit.manager.createWorkspace(REFS_B)).reason).toBe('CREATION_BLOCKED');
    expect(fakeKeychain.items.get('tealeaf.ws.mystery')).toEqual({ username: 'u', password: 'p' }); // untouched
  });

  test('a genuinely new workspace, with no previous database or mapping, may be created', async () => {
    const kit = await createKit();
    expect((await kit.manager.reconcile()).blockers).toEqual([]);
    expect(ok(await kit.manager.createWorkspace(REFS_A)).resumed).toBe(false);
  });
});

// ===========================================================================
describe('Key loss: an explicit new generation that is never "recovered history"', () => {
  async function lostKeyKit() {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    // Put real data in generation 1.
    const unlocked = ok(await kit.manager.unlock(REFS_A));
    await unlocked.database.execute('CREATE TABLE precious (v TEXT)');
    await unlocked.database.execute("INSERT INTO precious VALUES ('generation-one-data')");
    await kit.manager.lock();
    fakeKeychain.items.delete(keyServiceFor(workspaceId, 1));
    return { kit, workspaceId };
  }

  test('only a workspace whose key is missing may start a new generation', async () => {
    const kit = await createKit();
    const { workspaceId } = await createWorkspace(kit);
    expect(fail(await kit.manager.startNewGeneration(REFS_A))).toMatchObject({ reason: 'NOT_ELIGIBLE', workspaceId });
    expect(fail(await kit.manager.startNewGeneration(REFS_B))).toMatchObject({ reason: 'NO_WORKSPACE' });
    expect(kit.driver.files.size).toBe(1);
  });

  test('creates a NEW empty database and key; the old file, rows and registry entry are preserved', async () => {
    const { kit, workspaceId } = await lostKeyKit();
    const oldName = databaseNameFor(workspaceId, 1);
    const oldBefore = {
      identity: kit.driver.dbOf(oldName),
      key: kit.driver.keyOf(oldName),
      dump: dump(kit, oldName),
      rows: JSON.stringify(kit.driver.dbOf(oldName).exec('SELECT * FROM precious')),
    };

    const result = ok(await kit.manager.startNewGeneration(REFS_A));
    expect(result).toEqual({ ok: true, workspaceId, generation: 2, previousGeneration: 1, recoveredHistory: false });

    // Old generation: same file object, same key, same content, still no key in the store.
    expect(kit.driver.dbOf(oldName)).toBe(oldBefore.identity);
    expect(kit.driver.keyOf(oldName)).toBe(oldBefore.key);
    expect(dump(kit, oldName)).toBe(oldBefore.dump);
    expect(JSON.stringify(kit.driver.dbOf(oldName).exec('SELECT * FROM precious'))).toBe(oldBefore.rows);
    expect(fakeKeychain.items.has(keyServiceFor(workspaceId, 1))).toBe(false);

    // New generation: new file, new key, no history, labelled as a successor.
    const newName = databaseNameFor(workspaceId, 2);
    expect(newName).not.toBe(oldName);
    expect(kit.driver.keyOf(newName)).toBe(`x'${keyHexOf(workspaceId, 2)}'`);
    expect(kit.driver.keyOf(newName)).not.toBe(oldBefore.key);
    expect(() => kit.driver.dbOf(newName).exec('SELECT * FROM precious')).toThrow();
    const row = kit.driver.dbOf(newName).exec('SELECT generation, predecessor_generation FROM db_identity')[0].values[0];
    expect(row).toEqual([2, 1]);

    expect((await kit.registry.get(workspaceId, 1))!.state).toBe('SUPERSEDED');
    expect((await kit.registry.get(workspaceId, 2))!.state).toBe('ACTIVE');
    expect(fakeKeychain.overwriteCount).toBe(0);
    expect(kit.gate.requests.map(r => r.purpose)).toEqual(['create', 'unlock', 'new_generation']);
  });

  test('after a new generation, unlock opens the new empty database', async () => {
    const { kit, workspaceId } = await lostKeyKit();
    ok(await kit.manager.startNewGeneration(REFS_A));
    const unlocked = ok(await kit.manager.unlock(REFS_A));
    expect(unlocked.generation).toBe(2);
    expect(unlocked.workspaceId).toBe(workspaceId);
    // New and empty: the current schema (db_identity plus the DB-2 tables, migrations 1 and 2) and no data rows except the identity row.
    const tables = (await unlocked.database.execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).rows;
    expect(tables).toEqual([{ name: 'capture_draft' }, { name: 'db_identity' }, { name: 'observation_photo' }, { name: 'outbox_entry' }, { name: 'outbox_operation' }]);
    expect((await unlocked.database.execute('SELECT (SELECT count(*) FROM capture_draft) AS d, (SELECT count(*) FROM observation_photo) AS p')).rows).toEqual([{ d: 0, p: 0 }]);
  });

  test('a denied gate writes nothing', async () => {
    const { kit } = await lostKeyKit();
    await kit.manager.reconcile(); // records the lost key as LOCKED_KEY_MISSING
    const items = fakeKeychain.snapshot();
    const filesBefore = filesState(kit);
    const registryBefore = (await kit.registry.list());
    kit.gate.decision = { allowed: false, reason: 'NO_POLICY' };
    expect(fail(await kit.manager.startNewGeneration(REFS_A))).toMatchObject({ reason: 'ACCESS_DENIED' });
    expect(fakeKeychain.snapshot()).toEqual(items);
    expectFilesUnchanged(kit, filesBefore);
    expect((await kit.registry.list())).toEqual(registryBefore);
  });

  test('an existing file for the next generation is never overwritten or keyed', async () => {
    const { kit, workspaceId } = await lostKeyKit();
    const nextName = databaseNameFor(workspaceId, 2);
    kit.driver.seedEncrypted(nextName, `x'${'ab12'.repeat(16)}'`, db => db.run('CREATE TABLE other (v)'));
    const before = filesState(kit);
    const failure = fail(await kit.manager.startNewGeneration(REFS_A));
    expect(failure.reason).toBe('LOCKED_KEY_MISSING');
    expectFilesUnchanged(kit, before);
    expect(fakeKeychain.items.has(keyServiceFor(workspaceId, 2))).toBe(false);
  });

  test('a locked workspace is never given a new generation by createWorkspace', async () => {
    const { kit, workspaceId } = await lostKeyKit();
    expect(fail(await kit.manager.createWorkspace(REFS_A))).toMatchObject({ reason: 'WORKSPACE_EXISTS', workspaceId });
    expect(kit.driver.files.size).toBe(1);
  });
});

// ===========================================================================
describe('Crash safety: an interruption after every step leaves a recoverable, non-destructive state', () => {
  function wired(kit: Kit, plan: CrashPlan) {
    return kit.make({
      keyStore: crashingKeyStore(kit.keyStore, plan),
      registry: crashingRegistry(kit.registry, plan),
      driver: crashingDriver(kit.driver, plan),
    });
  }

  async function crashOutcome(run: () => Promise<{ ok: boolean }>) {
    try {
      return { crashed: false, result: await run() };
    } catch (error) {
      if (error instanceof SimulatedCrash) {
        return { crashed: true, result: null };
      }
      throw error;
    }
  }

  test('creation: every interruption point recovers to exactly one valid ACTIVE workspace', async () => {
    const dry = await createKit();
    const dryPlan = new CrashPlan();
    ok(await wired(dry, dryPlan).createWorkspace(REFS_A));
    const total = dryPlan.count;
    expect(total).toBeGreaterThanOrEqual(8);

    for (let n = 1; n <= total; n++) {
      fakeKeychain.reset();
      const kit = await createKit();
      const plan = new CrashPlan(n);
      const outcome = await crashOutcome(() => wired(kit, plan).createWorkspace(REFS_A));
      // Either the "process" died (crash propagated) or the layer below turned it into a failure result.
      expect(outcome.crashed || outcome.result?.ok === false).toBe(true);
      kit.driver.simulateProcessDeath();

      const filesAtDeath = filesState(kit);
      const itemsAtDeath = fakeKeychain.snapshot();
      const recovered = kit.make();
      await recovered.reconcile();
      const attempt = await recovered.createWorkspace(REFS_A);
      expect({ n, attempt }).toMatchObject({ n, attempt: { ok: true } });
      const result = ok(attempt);

      // Nothing that existed was lost, replaced or re-keyed; no key was ever overwritten or reset.
      for (const [name, was] of filesAtDeath) {
        const now = kit.driver.files.get(name)!;
        expect({ n, name, same: now.db === was.identity }).toEqual({ n, name, same: true });
      }
      for (const [service, item] of Object.entries(itemsAtDeath)) {
        expect({ n, service, item: fakeKeychain.items.get(service) }).toEqual({ n, service, item });
      }
      expect(fakeKeychain.overwriteCount).toBe(0);
      expect(fakeKeychain.resetCalls).toBe(0);

      // Exactly one usable workspace for the pair, and it unlocks with a valid identity.
      const active = (await kit.registry.list()).filter(r => r.state === 'ACTIVE');
      expect({ n, count: active.length }).toEqual({ n, count: 1 });
      expect((await kit.registry.list()).filter(r => r.state === 'CREATING')).toEqual([]);
      const unlocked = ok(await recovered.unlock(REFS_A));
      expect(unlocked.workspaceId).toBe(active[0].workspaceId);
      expect(unlocked.workspaceId).toBe(result.workspaceId);
      const identity = await readDbIdentity(unlocked.database);
      expect(identity.status).toBe('present');
      await recovered.lock();
      // No second workspace, mapping or key was left behind for the pair.
      expect([...fakeKeychain.items.keys()].filter(s => s.endsWith('.meta')).length).toBe(1);
    }
  });

  test('new generation: every interruption point recovers to generation 2 ACTIVE, generation 1 preserved', async () => {
    async function prepared() {
      fakeKeychain.reset();
      const kit = await createKit();
      const { workspaceId } = await createWorkspace(kit);
      const unlocked = ok(await kit.manager.unlock(REFS_A));
      await unlocked.database.execute('CREATE TABLE precious (v TEXT)');
      await unlocked.database.execute("INSERT INTO precious VALUES ('old')");
      await kit.manager.lock();
      fakeKeychain.items.delete(keyServiceFor(workspaceId, 1));
      return { kit, workspaceId };
    }

    const dry = await prepared();
    const dryPlan = new CrashPlan();
    ok(await wired(dry.kit, dryPlan).startNewGeneration(REFS_A));
    const total = dryPlan.count;

    for (let n = 1; n <= total; n++) {
      const { kit, workspaceId } = await prepared();
      const oldName = databaseNameFor(workspaceId, 1);
      const oldDb = kit.driver.dbOf(oldName);
      const oldKey = kit.driver.keyOf(oldName);
      const oldRows = JSON.stringify(oldDb.exec('SELECT * FROM precious'));

      const outcome = await crashOutcome(() => wired(kit, new CrashPlan(n)).startNewGeneration(REFS_A));
      expect(outcome.crashed || outcome.result?.ok === false).toBe(true);
      kit.driver.simulateProcessDeath();

      const recovered = kit.make();
      await recovered.reconcile();
      // The very last bookkeeping write may be what was interrupted: then the new
      // generation already exists and reconcile has repaired the old row.
      if ((await kit.registry.get(workspaceId, 2))?.state !== 'ACTIVE') {
        const attempt = await recovered.startNewGeneration(REFS_A);
        expect({ n, attempt }).toMatchObject({ n, attempt: { ok: true } });
        const result = ok(attempt);
        expect(result.recoveredHistory).toBe(false);
        expect(result.generation).toBe(2);
      }

      expect(kit.driver.dbOf(oldName)).toBe(oldDb);
      expect(kit.driver.keyOf(oldName)).toBe(oldKey);
      expect(JSON.stringify(oldDb.exec('SELECT * FROM precious'))).toBe(oldRows);
      expect(fakeKeychain.items.has(keyServiceFor(workspaceId, 1))).toBe(false);
      expect((await kit.registry.get(workspaceId, 1))!.state).toBe('SUPERSEDED');
      expect((await kit.registry.get(workspaceId, 2))!.state).toBe('ACTIVE');
      expect(fakeKeychain.overwriteCount).toBe(0);
      expect(fakeKeychain.resetCalls).toBe(0);
      expect(ok(await recovered.unlock(REFS_A)).generation).toBe(2);
    }
  });

  test('an interrupted creation with its mapping lost is blocked and preserved, never recreated', async () => {
    const kit = await createKit();
    const plan = new CrashPlan();
    // Stop after the key is written: registry row, mapping and key exist, no database file yet.
    const stopAfterKey = kit.make({
      keyStore: {
        ...crashingKeyStore(kit.keyStore, plan),
        writeKey: async (id, g, key) => {
          await kit.keyStore.writeKey(id, g, key);
          throw new SimulatedCrash(99);
        },
      },
    });
    await expect(stopAfterKey.createWorkspace(REFS_A)).rejects.toBeInstanceOf(SimulatedCrash);
    const [row] = (await kit.registry.list());
    expect(row.state).toBe('CREATING');
    // The mapping vanishes (for example a store fault) while the key survives.
    const keys = fakeKeychain.snapshot();
    fakeKeychain.items.delete(metaServiceFor(row.workspaceId));
    const report = await kit.manager.reconcile();
    expect((await kit.registry.get(row.workspaceId, 1))!.state).toBe('MAPPING_MISSING');
    expect(report.blockers).toContainEqual({ code: 'MAPPING_MISSING', workspaceId: row.workspaceId });
    expect(fail(await kit.manager.createWorkspace(REFS_A)).reason).toBe('CREATION_BLOCKED');
    expect(fakeKeychain.items.get(keyServiceFor(row.workspaceId, 1))).toEqual(keys[keyServiceFor(row.workspaceId, 1)]);
  });

  test('an empty intent (nothing was created) is the only thing ever removed', async () => {
    const kit = await createKit();
    await kit.registry.put({ workspaceId: generateWorkspaceId(seededFill(31)), generation: 1, state: 'CREATING', unsyncedCount: 0, lastUsedAt: 1 });
    const report = await kit.manager.reconcile();
    expect(report.droppedIntents).toBe(1);
    expect((await kit.registry.list())).toEqual([]);
    expect(kit.registry.removed).toHaveLength(1);
  });

  test('a file created but never written (process died) is completed only when a keyed open proves it is empty', async () => {
    const kit = await createKit();
    const plan = new CrashPlan();
    // Die when the stamp is about to be written: key stored, file exists but is empty.
    let stampTick = 0;
    const dying = kit.make({
      driver: {
        isSqlCipher: () => kit.driver.isSqlCipher(),
        openExisting: (n, k) => kit.driver.openExisting(n, k),
        probeUnkeyed: n => kit.driver.probeUnkeyed(n),
        openNew: (n, k) => {
          const conn = kit.driver.openNew(n, k);
          return {
            execute: async (s, p) => {
              if (/application_id\s*=/i.test(s) && ++stampTick === 1) {
                plan.tick();
                throw new SimulatedCrash(1);
              }
              return conn.execute(s, p);
            },
            close: () => conn.close(),
          };
        },
      },
    });
    await dying.createWorkspace(REFS_A);
    kit.driver.simulateProcessDeath();
    const [row] = (await kit.registry.list());
    const name = databaseNameFor(row.workspaceId, 1);
    expect(kit.driver.files.get(name)!.empty).toBe(true); // 0 bytes: never written
    expect(await kit.driver.probeUnkeyed(name)).toBe('plaintext'); // looks "readable without a key"

    const recovered = kit.make();
    await recovered.reconcile();
    expect(ok(await recovered.createWorkspace(REFS_A)).resumed).toBe(true);
    expect(kit.driver.files.get(name)!.empty).toBe(false);
    expect(kit.driver.keyOf(name)).toBe(`x'${keyHexOf(row.workspaceId)}'`);
  });

  test('a readable file with content under an intent is NOT adopted: it is refused and left untouched', async () => {
    const kit = await createKit();
    const workspaceId = generateWorkspaceId(seededFill(41));
    const name = databaseNameFor(workspaceId, 1);
    kit.driver.seedPlaintext(name, db => db.run("CREATE TABLE secret (v); INSERT INTO secret VALUES ('x')"));
    fakeKeychain.items.set(metaServiceFor(workspaceId), { username: REFS_A.accountRef, password: REFS_A.companyRef });
    fakeKeychain.items.set(keyServiceFor(workspaceId, 1), { username: 'key', password: '0123456789abcdef'.repeat(4) });
    await kit.registry.put({ workspaceId, generation: 1, state: 'CREATING', unsyncedCount: 0, lastUsedAt: 1 });
    const before = filesState(kit);
    const failure = fail(await kit.manager.createWorkspace(REFS_A));
    expect(failure).toMatchObject({ reason: 'UNREADABLE', detail: 'PLAINTEXT_DETECTED', workspaceId });
    expect((await kit.registry.get(workspaceId, 1))!.state).toBe('UNREADABLE');
    expectFilesUnchanged(kit, before);
    expect(kit.driver.keyOf(name)).toBeNull();
  });
});

// ===========================================================================
describe('Nothing sensitive leaks through results, errors or registry; no delete API exists', () => {
  test('across every scenario, no result, error, registry row or service name holds a reference or a key', async () => {
    const kit = await createKit();
    const outputs: unknown[] = [];
    const record = (value: unknown) => outputs.push(value);

    const a = await kit.manager.createWorkspace(REFS_A);
    record(a);
    record(await kit.manager.createWorkspace(REFS_A));
    record(await kit.manager.createWorkspace(REFS_B));
    const unlocked = await kit.manager.unlock(REFS_A);
    record({ ok: unlocked.ok });
    record(await kit.manager.reconcile());
    await kit.manager.lock();
    record(await kit.manager.unlock(REFS_OTHER_ACCOUNT));
    kit.gate.decision = { allowed: false, reason: 'EXPIRED' };
    record(await kit.manager.unlock(REFS_A));
    kit.gate.decision = { allowed: true };
    const id = (a as { workspaceId: WorkspaceId }).workspaceId;
    const savedKey = fakeKeychain.items.get(keyServiceFor(id, 1))!;
    const hexes = allKeyHexes();
    fakeKeychain.items.delete(keyServiceFor(id, 1));
    record(await kit.manager.unlock(REFS_A));
    record(await kit.manager.startNewGeneration(REFS_A));
    fakeKeychain.mode = 'corrupted';
    record(await kit.manager.unlock(REFS_A));
    record(await kit.manager.createWorkspace(REFS_OTHER_ACCOUNT));
    fakeKeychain.mode = 'ok';
    fakeKeychain.items.set(keyServiceFor(id, 1), savedKey);
    const errors: string[] = [];
    for (const bad of [() => kit.manager.createWorkspace({ accountRef: REFS_A.accountRef + '\u0001', companyRef: REFS_A.companyRef })]) {
      try {
        await bad();
      } catch (error) {
        errors.push(String((error as Error).message), (error as Error).name);
      }
    }
    record(errors);
    record(await kit.manager.listWorkspaces());
    record([...fakeKeychain.items.keys()]);
    record([...kit.driver.files.keys()]);

    const secrets = [...hexes, ...allKeyHexes()];
    for (const output of outputs) {
      expectNoLeak(output, secrets);
    }
    expect(errors.join(' ')).not.toContain(REFS_A.accountRef);
  });

  test('no console, no Math.random, no key-store reset, no file deletion anywhere in the workspace layer', () => {
    const dir = path.join(__dirname, '..', 'src', 'services', 'workspace');
    const files = fs.readdirSync(dir, { withFileTypes: true }).filter(e => !e.isDirectory() && /\.ts$/.test(e.name));
    expect(files.length).toBeGreaterThanOrEqual(5);
    const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    for (const entry of files) {
      const code = strip(fs.readFileSync(path.join(dir, entry.name), 'utf8'));
      expect({ file: entry.name, hit: /\bconsole\s*\./.test(code) }).toEqual({ file: entry.name, hit: false });
      expect({ file: entry.name, hit: /Math\.random/.test(code) }).toEqual({ file: entry.name, hit: false });
      expect({ file: entry.name, hit: /resetGenericPassword|resetInternetCredentials/.test(code) }).toEqual({ file: entry.name, hit: false });
      expect({ file: entry.name, hit: /\b(unlink|unlinkSync|rmdir|rmSync|rimraf|removeItem|deleteDatabase|\.delete\s*\()/.test(code) }).toEqual({ file: entry.name, hit: false });
      expect({ file: entry.name, hit: /\bStorage\b|PreferencesStore|@op-engineering/.test(code) }).toEqual({ file: entry.name, hit: false });
    }
  });

  test('only KeychainKeyStore imports the native key-store module', () => {
    const dir = path.join(__dirname, '..', 'src', 'services', 'workspace');
    const importers = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter(e => !e.isDirectory() && /\.ts$/.test(e.name))
      .filter(e => /from\s+['"]react-native-keychain['"]/.test(fs.readFileSync(path.join(dir, e.name), 'utf8')))
      .map(e => e.name);
    expect(importers).toEqual(['KeychainKeyStore.ts']);
  });

  test('the manager and the key store expose no delete, reset, purge or overwrite operation', () => {
    for (const proto of [WorkspaceManager.prototype, KeychainKeyStore.prototype]) {
      expect(Object.getOwnPropertyNames(proto).filter(n => /delete|remove|reset|clear|purge|overwrite|replace|recreate/i.test(n))).toEqual([]);
    }
  });

  test('the registry port allows removing only an empty CREATING intent', () => {
    const ports = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'workspace', 'ports.ts'), 'utf8');
    const methods = [...ports.matchAll(/^\s+(\w+)\(.*\):/gm)].map(m => m[1]);
    expect(methods.filter(m => /remove|delete|clear/i.test(m))).toEqual(['removeCreatingIntent']);
  });

  test('the persistent registry is not pretended: the in-memory one lives only in test-utils', () => {
    const src = path.join(__dirname, '..', 'src');
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    const offenders = walk(src).filter(f => /InMemoryWorkspaceRegistry/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
