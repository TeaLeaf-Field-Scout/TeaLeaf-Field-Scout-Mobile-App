// DEBUG ONLY (loaded through `require` inside `__DEV__`, see DbDevEntry and the device harness). Device hooks for the draft and photo
// stores (DB-2 step 10). Every action returns plain lines of text. Nothing here prints a key, a coordinate or SQL text, and nothing
// is sent anywhere. The actions work on the draft stores and the real workspace database that a sign-in opened.
import { loadStagingLister } from '../../services/camera/loadStagingList';
import { currentPhotoWorkspace } from '../../services/camera/photoFolder';
import { getDraftStore, getPhotoStore, setDraftStores } from '../../services/drafts/draftStoreHolder';
import type { DraftStore, PhotoStore } from '../../services/drafts/draftTypes';
import { SqlCipherDatabase } from '../../services/storage/SqlCipherDatabase';
import { getDraftAutosave, startDraftAutosave } from '../../features/observations/capture/draftPersistence';
import { dispatchCapture, getCaptureState, startCaptureSession } from '../../features/observations/capture/useCaptureSession';
import { getDebugRuntime } from './debugRuntime';

const value = async (sql: string) => {
  const db = getDebugRuntime().manager.activeDatabase();
  if (!db) throw new Error('locked');
  return Object.values((await db.execute(sql)).rows[0] ?? { v: null })[0];
};

/** What is stored: drafts, photo rows, rows whose file is marked missing, and the schema version. */
export async function counts(): Promise<string[]> {
  try {
    return [
      `drafts=${String(await value('SELECT count(*) FROM capture_draft'))}`,
      `photoRows=${String(await value('SELECT count(*) FROM observation_photo'))}`,
      `photoRowsMissing=${String(await value("SELECT count(*) FROM observation_photo WHERE file_state = 'missing'"))}`,
      `user_version=${String(await value('PRAGMA user_version'))}`,
    ];
  } catch {
    return ['counts: the database is locked or unavailable'];
  }
}

/** Starts a synthetic observation in memory, enters a note and waits until the autosave has COMMITTED it. */
export async function createDraft(note = 'synthetic draft'): Promise<string[]> {
  const autosave = startDraftAutosave();
  if (getCaptureState().kind !== 'active') {
    startCaptureSession();
  }
  dispatchCapture({ type: 'detailsChanged', patch: { notes: note }, now: Date.now() });
  await autosave.flush();
  const status = autosave.status();
  return [`autosave status: ${status.kind}`, ...(await counts())];
}

/**
 * 100 real autosaves: one accepted change, flushed, 100 times, on the observation in progress (one is started if there is none).
 * Reports how many committed, how long it took and whether the draft row and its photo set stayed consistent.
 */
export async function autosaves(times = 100): Promise<string[]> {
  const autosave = startDraftAutosave();
  if (getCaptureState().kind !== 'active') {
    startCaptureSession();
  }
  const before = Number(await value('SELECT count(*) FROM capture_draft'));
  let saved = 0;
  let other = 0;
  const started = Date.now();
  for (let i = 1; i <= times; i++) {
    dispatchCapture({ type: 'detailsChanged', patch: { notes: `synthetic autosave ${i}` }, now: Date.now() });
    await autosave.flush();
    if (autosave.status().kind === 'saved') saved++;
    else other++;
  }
  const state = getCaptureState();
  const sessionId = state.kind === 'active' ? state.session.id : null;
  const rows = sessionId ? Number(await value(`SELECT count(*) FROM capture_draft WHERE id = '${sessionId.replace(/[^A-Za-z0-9-]/g, '')}'`)) : -1;
  return [
    `autosaves asked=${times} committed=${saved} notCommitted=${other} ms=${Date.now() - started}`,
    `drafts before=${before} after=${String(await value('SELECT count(*) FROM capture_draft'))} rowsOfThisSession=${rows}`,
    `last status: ${autosave.status().kind}`,
  ];
}

/** The integrity and cipher checks of the open workspace database. */
export async function integrity(): Promise<string[]> {
  const db = getDebugRuntime().manager.activeDatabase();
  if (!db) return ['integrity: the database is locked or unavailable'];
  const lines: string[] = [];
  if (db instanceof SqlCipherDatabase) {
    const report = await db.integrityCheck();
    lines.push(`cipher_integrity_check problems=${report.cipherProblems} quick_check=${report.quickCheck} ok=${report.ok}`);
  } else {
    lines.push('cipher check: not a SQLCipher database object');
  }
  lines.push(`integrity_check=${String(await value('PRAGMA integrity_check'))}`);
  lines.push(`foreign_key_check rows=${String((await db.execute('PRAGMA foreign_key_check')).rows.length)}`);
  lines.push(`user_version=${String(await value('PRAGMA user_version'))}`);
  return lines;
}

let realStores: { drafts: DraftStore; photos: PhotoStore } | null = null;

/**
 * Injects "the disk is full" IN JAVASCRIPT: while on, every draft save answers `storageFull` and writes nothing (the stored draft
 * is untouched). `off` restores the real stores. It changes no file system and no database.
 */
export function storageFull(on: boolean): string[] {
  if (on) {
    if (realStores === null) realStores = { drafts: getDraftStore(), photos: getPhotoStore() };
    const real = realStores.drafts;
    setDraftStores({ drafts: { ...real, save: async () => ({ status: 'storageFull' }) }, photos: realStores.photos });
    return ['storage-full injection: ON (draft saves answer storageFull)'];
  }
  if (realStores !== null) {
    setDraftStores(realStores);
    realStores = null;
  }
  return ['storage-full injection: OFF (real stores restored)'];
}

/** The autosave status as a word (what the screens may say). */
export function saveStatus(): string[] {
  const autosave = getDraftAutosave();
  return [`autosave status: ${autosave ? autosave.status().kind : 'not started'}`];
}

/**
 * Photo rows against photo files: rows whose file is gone (a row pointing at nothing) and files nothing references (orphans), for the
 * workspace folder and the legacy staging folder. Counts and at most three names (a name is a time and a random id, never a place).
 * READ ONLY: it deletes and changes nothing.
 */
export async function photoConsistency(): Promise<string[]> {
  const referenced = await getPhotoStore().referencedFiles();
  if (referenced.status !== 'ok') return ['photo consistency: the database cannot answer'];
  const loaded = loadStagingLister();
  if (!loaded.ok) return ['photo consistency: the file system cannot be listed'];
  const entries = (await loaded.value.listStaging()).filter(entry => entry.isFile);
  const inWorkspace = new Set(entries.filter(entry => !entry.legacy).map(entry => entry.name));
  const rows = new Set(referenced.value);
  const rowsWithoutFile = [...rows].filter(name => !inWorkspace.has(name));
  const workspaceOrphans = [...inWorkspace].filter(name => !rows.has(name));
  const legacy = entries.filter(entry => entry.legacy);
  const names = (list: string[]) => (list.length === 0 ? '-' : list.slice(0, 3).join(','));
  return [
    `workspaceFolder=${currentPhotoWorkspace() === null ? 'none' : 'photos/<workspace_id>'} files=${inWorkspace.size} rowsReferencing=${rows.size}`,
    `rowsWithoutFile=${rowsWithoutFile.length} ${names(rowsWithoutFile)}`,
    `workspaceFilesWithoutRow=${workspaceOrphans.length} ${names(workspaceOrphans)}`,
    `legacyStagingFiles=${legacy.length} (reported only, never touched)`,
  ];
}
