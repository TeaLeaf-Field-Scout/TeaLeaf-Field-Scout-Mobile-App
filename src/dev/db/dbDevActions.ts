// DEBUG ONLY (see debugRuntime.ts). Device-check actions for the local database foundation.
// Each action returns plain lines of text. Nothing here prints a key, a reference or SQL text.
import * as Keychain from 'react-native-keychain';
import type { LocalDatabase } from '../../services/storage/LocalDatabase';
import { generateDatabaseKey } from '../../services/storage/databaseKey';
import { sqliteCodeOf } from '../../services/storage/databaseErrors';
import { retainedHandleCount } from '../../services/storage/OpSqliteDriver';
import { SqlCipherDatabase } from '../../services/storage/SqlCipherDatabase';
import { databaseNameFor } from '../../services/workspace/workspaceTypes';
import type { WorkspaceManager } from '../../services/workspace/WorkspaceManager';
import type { WorkspaceRefs } from '../../services/workspace/workspaceTypes';
import { DEBUG_MIGRATION_REFS, DEBUG_REFS } from './debugRuntime';
import type { DebugRuntime } from './debugRuntime';

const short = (id: string) => `${id.slice(0, 4)}...`;
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const value = async (db: LocalDatabase, sql: string) => Object.values((await db.execute(sql)).rows[0] ?? { v: null })[0];

/** The database handed out by the last successful unlock; kept so "use while locked" can be shown. */
let lastDatabase: LocalDatabase | null = null;

async function ensureUnlocked(manager: WorkspaceManager, refs: WorkspaceRefs, lines: string[]): Promise<LocalDatabase | null> {
  let result = await manager.unlock(refs);
  if (!result.ok && result.reason === 'NO_WORKSPACE' && (result.blockers ?? []).length === 0) {
    const created = await manager.createWorkspace(refs);
    lines.push(created.ok ? `created (resumed=${created.resumed})` : `create failed: ${created.reason}`);
    if (created.ok) {
      result = await manager.unlock(refs);
    }
  }
  if (!result.ok) {
    lines.push(`unlock failed: ${result.reason}${result.detail ? ` (${result.detail})` : ''}`);
    return null;
  }
  lines.push(`unlocked: id ${short(result.workspaceId)} generation ${result.generation}`);
  if (refs === DEBUG_REFS) {
    lastDatabase = result.database;
  }
  return result.database;
}

export async function openWorkspace(rt: DebugRuntime): Promise<string[]> {
  const lines: string[] = [];
  try {
    const report = await rt.manager.reconcile();
    lines.push(`reconcile: store ${report.store}, blockers ${report.blockers.length}, resumable ${report.resumable.length}`);
  } catch {
    lines.push('reconcile: registry UNAVAILABLE');
    return lines;
  }
  await ensureUnlocked(rt.manager, DEBUG_REFS, lines);
  lines.push(`retained handles: ${retainedHandleCount()}`);
  return lines;
}

export async function status(rt: DebugRuntime): Promise<string[]> {
  const lines: string[] = [];
  const active = rt.manager.activeWorkspace();
  lines.push(active ? `active: id ${short(active.workspaceId)} generation ${active.generation}` : 'active: none (locked)');
  try {
    const all = await rt.manager.listWorkspaces();
    lines.push(`registry: ${all.length} record(s) ${all.map(r => `${short(r.workspaceId)}/g${r.generation}/${r.state}`).join(', ')}`);
  } catch {
    lines.push('registry: UNAVAILABLE');
  }
  lines.push(`retained handles: ${retainedHandleCount()}`);
  return lines;
}

/** Lock, show that the connection is refused but still open, then unlock again (reuse). */
export async function lockAndReuse(rt: DebugRuntime): Promise<string[]> {
  const lines: string[] = [];
  const before = retainedHandleCount();
  await rt.manager.lock();
  lines.push('locked');
  try {
    await lastDatabase?.execute('SELECT 1');
    lines.push('use while locked: ALLOWED (BAD)');
  } catch (error) {
    lines.push(`use while locked: refused (${(error as { code?: string }).code ?? 'error'})`);
  }
  const db = await ensureUnlocked(rt.manager, DEBUG_REFS, lines);
  lines.push(db ? `after unlock: ${String(await value(db, 'SELECT count(*) FROM db_identity'))} identity row(s)` : 'after unlock: no database');
  lines.push(`handles opened by lock and unlock: ${retainedHandleCount() - before} (0 = the open connection was reused)`);
  return lines;
}

/** Opens the real file with random wrong keys. The host compares the file hash before and after. */
export async function wrongKey(rt: DebugRuntime, attempts = 20): Promise<string[]> {
  const records = await rt.manager.listWorkspaces();
  const record = records.filter(r => r.state === 'ACTIVE').sort((a, b) => b.generation - a.generation)[0];
  if (!record) {
    return ['no ACTIVE workspace to test'];
  }
  const name = databaseNameFor(record.workspaceId, record.generation);
  const outcomes: Record<string, number> = {};
  for (let i = 0; i < attempts; i++) {
    const key = generateDatabaseKey();
    let outcome: string;
    try {
      const conn = rt.driver.openExisting(name, key.toSqlcipherRawKey());
      try {
        await conn.execute('SELECT count(*) FROM sqlite_master');
        outcome = 'READ (BAD)';
      } catch (error) {
        outcome = `fails code ${String(sqliteCodeOf(error))}`;
      } finally {
        conn.close();
      }
    } catch (error) {
      outcome = `open fails code ${String(sqliteCodeOf(error))}`;
    }
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  }
  return [`wrong-key attempts on id ${short(record.workspaceId)}: ${JSON.stringify(outcomes)}`, 'expected: every attempt fails with code 26'];
}

export async function keystoreLevel(): Promise<string[]> {
  try {
    const level = await Keychain.getSecurityLevel();
    return [`Keystore security level: ${level ?? 'unknown (null)'}`];
  } catch {
    return ['Keystore security level: unknown (not exposed)'];
  }
}

/** Synthetic migrations on a second synthetic workspace: raise the target and unlock again. */
export async function migrate(rt: DebugRuntime, target: number, addRow: boolean): Promise<string[]> {
  const lines: string[] = [];
  rt.setMigrationTarget(target);
  const db = await ensureUnlocked(rt.migrationManager, DEBUG_MIGRATION_REFS, lines);
  if (!db) {
    return lines;
  }
  lines.push(`user_version: ${String(await value(db, 'PRAGMA user_version'))} (target ${target})`);
  if (addRow && target >= 1) {
    const next = Number(await value(db, 'SELECT coalesce(max(id), 0) + 1 FROM dev_probe'));
    await db.execute('INSERT INTO dev_probe(id, note) VALUES (?, ?)', [next, 'synthetic row']);
  }
  if (target >= 1) {
    lines.push(`dev_probe rows: ${String(await value(db, 'SELECT count(*) FROM dev_probe'))}`);
  }
  return lines;
}

// ---- production-adapter soak ---------------------------------------------------------------------

const valueOf = (txn: number, idx: number) => (txn * 1000003 + idx * 7919) % 2147483647;
let stopSoak = false;
export function requestSoakStop() {
  stopSoak = true;
}

/**
 * The DB-0 ledger workload on the real adapter and the real workspace database: one connection, every
 * statement awaited, transactions through the adapter's queue. Lines starting with `DB1|` go to the log
 * for the host script.
 */
export async function soak(minutes: number, onLine: (line: string) => void): Promise<string[]> {
  const say = (line: string) => {
    onLine(line);
    console.log(`DB1|${line}`);
  };
  const db = lastDatabase;
  if (!db) {
    return ['open the workspace first'];
  }
  stopSoak = false;
  await db.execute('CREATE TABLE IF NOT EXISTS dev_head(id INTEGER PRIMARY KEY CHECK(id = 1), n INTEGER NOT NULL, total INTEGER NOT NULL)');
  await db.execute('CREATE TABLE IF NOT EXISTS dev_item(txn INTEGER NOT NULL, idx INTEGER NOT NULL, val INTEGER NOT NULL, PRIMARY KEY(txn, idx))');
  await db.execute('INSERT OR IGNORE INTO dev_head(id, n, total) VALUES (1, 0, 0)');
  const first = Number(await value(db, 'SELECT n FROM dev_head'));
  let n = first;
  let reads = 0;
  let errors = 0;
  let quick = 0;
  const started = Date.now();
  const end = started + minutes * 60000;
  let nextBeat = started + 30000;
  let nextCheck = started + 300000;
  say(`START minutes=${minutes} first=${first} handles=${retainedHandleCount()}`);
  while (Date.now() < end && !stopSoak) {
    const txn = n + 1;
    try {
      await db.transaction(async tx => {
        let sum = 0;
        for (let idx = 0; idx < 5; idx++) {
          const v = valueOf(txn, idx);
          sum += v;
          await tx.execute('INSERT INTO dev_item(txn, idx, val) VALUES (?, ?, ?)', [txn, idx, v]);
        }
        await tx.execute('UPDATE dev_head SET n = ?, total = total + ? WHERE id = 1', [txn, sum]);
      });
      n = txn;
    } catch {
      errors++;
    }
    for (let r = 0; r < 3 && n > 0; r++) {
      const pick = 1 + Math.floor(Math.random() * n);
      const row = (await db.execute('SELECT count(*) AS c, total(val) AS s FROM dev_item WHERE txn = ?', [pick])).rows[0];
      let expected = 0;
      for (let idx = 0; idx < 5; idx++) {
        expected += valueOf(pick, idx);
      }
      reads++;
      if (Number(row.c) !== 5 || Number(row.s) !== expected) {
        errors++;
      }
    }
    if (Date.now() >= nextBeat) {
      nextBeat += 30000;
      say(`beat min=${((Date.now() - started) / 60000).toFixed(1)} txns=${n - first} reads=${reads} errors=${errors} quick=${quick}`);
    }
    if (Date.now() >= nextCheck) {
      nextCheck += 300000;
      quick++;
      const q = String(await value(db, 'PRAGMA quick_check'));
      if (q !== 'ok') {
        errors++;
      }
      say(`quick_check=${q}`);
    }
    await sleep(15);
  }
  const head = Number(await value(db, 'SELECT n FROM dev_head'));
  const items = Number(await value(db, 'SELECT count(*) FROM dev_item'));
  const distinct = Number(await value(db, 'SELECT count(DISTINCT txn) FROM dev_item'));
  const partial = Number(await value(db, 'SELECT count(*) FROM (SELECT txn FROM dev_item GROUP BY txn HAVING count(*) <> 5)'));
  const totalsMatch = Number(await value(db, 'SELECT total(val) FROM dev_item')) === Number(await value(db, 'SELECT total FROM dev_head'));
  const integrity = db instanceof SqlCipherDatabase ? await db.integrityCheck() : null;
  const pass = errors === 0 && head === n && items === n * 5 && distinct === n && partial === 0 && totalsMatch && integrity?.ok === true;
  const summary = `DONE pass=${pass} txns=${n - first} counter=${head} items=${items} partial=${partial} totalsMatch=${totalsMatch} errors=${errors} quick=${quick} cipherProblems=${integrity?.cipherProblems ?? 'n/a'} integrity=${integrity?.quickCheck ?? 'n/a'} stopped=${stopSoak} handles=${retainedHandleCount()}`;
  say(summary);
  return [summary];
}
