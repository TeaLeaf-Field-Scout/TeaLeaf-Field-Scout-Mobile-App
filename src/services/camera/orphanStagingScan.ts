import { captureActivity } from './captureControllerRegistry';
import { STAGED_NAME } from './photoStaging';

/**
 * Orphaned staged photo DETECTION (BUG-03, dry run only).
 *
 * WHY. Staged photos are tracked only in memory (the capture session and the photo metadata store), so a photo from an earlier run
 * of the app, or one left behind by a kill or crash, has nothing referring to it and is never removed (`photoCleanup.ts`:
 * "does not sweep the staging folder at start-up"). This module only FINDS such files and reports them.
 *
 * IT CANNOT CHANGE ANYTHING. Its only file-system dependency is `listStaging`, a read-only listing function. It is not given a
 * file system, so it has no delete, move, rename, write or overwrite to call; it does not import the staging module's
 * deletion function; and the tests check both facts. A deletion mechanism, if one is ever approved, is a separate change.
 *
 * WHAT COUNTS AS AN ORPHAN CANDIDATE. A plain file directly in the staging folder, with a staged-photo name (`ph_<id>.jpg`), that
 * - is not referenced by the observation session in memory (`activePhotoUris`),
 * - is not younger than `minAgeMs` (the capture time is part of the name), so a photo saved a moment ago is never a candidate,
 * and only when NO capture is running and none started while the folder was being listed (the same guard the empty-temp-file
 * sweep uses), because a capture writes its file before the session knows about it.
 * Anything else in the folder (other names, sub-folders) is counted as `ignored` and is never a candidate.
 */
export interface StagingEntry {
  name: string;
  size: number;
  isFile: boolean;
  /** True for a file in the legacy `photos/staging` folder (before the workspace photo folder, DB-2 step 7). */
  legacy?: boolean;
}

export interface OrphanCandidate {
  /** The staged file name, e.g. `ph_mwrhfk2d_oivh5stq.jpg`. */
  name: string;
  sizeBytes: number;
  /** When the photo was taken (decoded from the name), ISO 8601 UTC; null when the name carries no usable time. */
  capturedAt: string | null;
  /** True when the file is in the legacy `photos/staging` folder. */
  legacy?: boolean;
}

export type OrphanScanResult =
  | {
      kind: 'scanned';
      /** Entries listed in the staging folder. */
      total: number;
      /** Staged photos the session still references. */
      active: number;
      /** Unreferenced photos younger than the minimum age: kept out of the candidates. */
      tooNew: number;
      /** Entries that are not staged-photo files (other names, folders). */
      ignored: number;
      orphans: OrphanCandidate[];
      orphanBytes: number;
    }
  | { kind: 'skipped'; reason: 'captureInFlight' | 'captureStarted' | 'databaseUnavailable' }
  | { kind: 'unavailable'; reason: 'listFailed' };

export interface OrphanScanDeps {
  /** READ-ONLY listing of the staging folder (an empty list when the folder does not exist). */
  listStaging: () => Promise<StagingEntry[]>;
  /** The `file://` uris of the photos the observation session in memory references. */
  activePhotoUris: () => ReadonlyArray<string>;
  /**
   * The file NAMES that saved drafts reference (photo rows), or null when the database cannot answer. Omit it when persistence is
   * off. A referenced file is never a candidate (it counts as active). When it answers null the scan is skipped, because it
   * could not tell a draft's file from an orphan.
   */
  referencedNames?: () => Promise<ReadonlySet<string> | null>;
  /** Whether a capture is running / how many have started. Default: the capture registry. */
  activity?: () => { inFlight: boolean; epoch: number };
  now?: () => number;
  /** Photos younger than this are never candidates. Default 60 s. */
  minAgeMs?: number;
}

export const DEFAULT_MIN_ORPHAN_AGE_MS = 60_000;

/** `ph_<Date.now() in base36>_<random>.jpg` -> the capture time in ms, or null when it is not a plausible time. */
export function capturedAtFromName(name: string, now: number): number | null {
  const match = /^ph_([0-9a-z]+)_/.exec(name);
  if (!match) {
    return null;
  }
  const ms = parseInt(match[1], 36);
  // Plausible: after 2020-01-01 and not more than a day in the future.
  return Number.isFinite(ms) && ms > 1_577_836_800_000 && ms < now + 86_400_000 ? ms : null;
}

function nameFromUri(uri: string): string | null {
  if (typeof uri !== 'string') {
    return null;
  }
  const slash = uri.lastIndexOf('/');
  return slash === -1 ? null : uri.slice(slash + 1);
}

/** Finds the staged photos nothing references. Reads only. Never throws. */
export async function scanOrphanedStagedPhotos(deps: OrphanScanDeps): Promise<OrphanScanResult> {
  const activity = deps.activity ?? captureActivity;
  const now = (deps.now ?? Date.now)();
  const minAgeMs = deps.minAgeMs ?? DEFAULT_MIN_ORPHAN_AGE_MS;
  try {
    const before = activity();
    if (before.inFlight) {
      return { kind: 'skipped', reason: 'captureInFlight' };
    }
    let entries: StagingEntry[];
    try {
      entries = await deps.listStaging();
    } catch {
      return { kind: 'unavailable', reason: 'listFailed' };
    }
    // A capture that started while the folder was being listed may have written a file the session does not know yet.
    const after = activity();
    if (after.inFlight || after.epoch !== before.epoch) {
      return { kind: 'skipped', reason: 'captureStarted' };
    }

    let referenced: ReadonlySet<string> = new Set<string>();
    if (deps.referencedNames) {
      const answer = await deps.referencedNames();
      if (answer === null) {
        return { kind: 'skipped', reason: 'databaseUnavailable' };
      }
      referenced = answer;
    }

    const activeNames = new Set<string>();
    for (const uri of deps.activePhotoUris()) {
      const name = nameFromUri(uri);
      if (name !== null) {
        activeNames.add(name);
      }
    }

    let active = 0;
    let tooNew = 0;
    let ignored = 0;
    const orphans: OrphanCandidate[] = [];
    for (const entry of entries) {
      if (!entry.isFile || !STAGED_NAME.test(entry.name)) {
        ignored += 1;
        continue;
      }
      if (activeNames.has(entry.name) || referenced.has(entry.name)) {
        active += 1;
        continue;
      }
      const takenAt = capturedAtFromName(entry.name, now);
      if (takenAt !== null && now - takenAt < minAgeMs) {
        tooNew += 1;
        continue;
      }
      orphans.push({
        name: entry.name,
        sizeBytes: Number.isFinite(entry.size) ? entry.size : 0,
        capturedAt: takenAt === null ? null : new Date(takenAt).toISOString(),
        ...(entry.legacy ? { legacy: true } : {}),
      });
    }
    orphans.sort((a, b) => (a.capturedAt ?? '').localeCompare(b.capturedAt ?? '') || a.name.localeCompare(b.name));
    return {
      kind: 'scanned',
      total: entries.length,
      active,
      tooNew,
      ignored,
      orphans,
      orphanBytes: orphans.reduce((sum, orphan) => sum + orphan.sizeBytes, 0),
    };
  } catch {
    return { kind: 'unavailable', reason: 'listFailed' };
  }
}
