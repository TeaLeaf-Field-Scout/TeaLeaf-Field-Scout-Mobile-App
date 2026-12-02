import { getPhotoStore } from '../drafts/draftStoreHolder';
import type { PhotoStore, WriteOutcome } from '../drafts/draftTypes';
import { isPersistenceEnabled } from '../drafts/persistenceFlag';
import type { CameraFs } from './cameraFs';
import { discardStagedPhoto, discardStagedPhotoByName, stagedNameFromUri } from './photoStaging';

/**
 * THE choke point for deleting a staged photo file (DB-2, rules R1, R2, R5).
 *
 * Every cleanup path (remove, retake, session end, sign-out, a failed or cancelled capture) deletes a staged photo file
 * here and nowhere else; a source-scan test enforces it (`photoFileDeletionScan.test.ts`).
 *
 * - Persistence flag OFF: the file is deleted at once (R5). No row can exist.
 * - Persistence flag ON: the file is deleted only through `PhotoStore.deleteIfUnreferenced`, which checks "no row
 *   references this file" and deletes inside the database queue (R1). If the database cannot answer (unavailable,
 *   locked, failing) nothing is deleted (R2): the file stays as an orphan and the start-up dry run reports it.
 *
 * It answers `true` only when the file is confirmed gone. `false` means "not confirmed": kept because a row references
 * it, not deletable, not a staged photo, or the database could not answer. It never throws.
 */
export interface PhotoFileDeps {
  persistenceEnabled?: () => boolean;
  photoStore?: () => PhotoStore;
}

export async function deleteStagedPhotoFile(fs: CameraFs, uri: string, deps: PhotoFileDeps = {}): Promise<boolean> {
  try {
    if (!(deps.persistenceEnabled ?? isPersistenceEnabled)()) {
      return await discardStagedPhoto(fs, uri); // R5
    }
    const name = stagedNameFromUri(fs, uri);
    if (name === null) {
      return false; // not a staged photo: never deleted
    }
    const outcome = await (deps.photoStore ?? getPhotoStore)().deleteIfUnreferenced(name, () => discardStagedPhoto(fs, uri));
    return outcome.status === 'deleted';
  } catch {
    return false;
  }
}

/** Counts of what `releaseRemovedFiles` did. */
export interface ReleaseResult {
  deleted: number;
  kept: number;
  notDeleted: number;
  unavailable: number;
}

/**
 * Rule R3, the second half: AFTER a draft save, photo removal or draft discard has committed (the row is gone), delete the
 * files that outcome names. Each file still goes through the database check, so a file another row references is kept. If
 * the write did not commit (`unavailable`, `storageFull`, `failed`) nothing is deleted. Never throws.
 */
export async function releaseRemovedFiles(fs: CameraFs, outcome: WriteOutcome, deps: PhotoFileDeps = {}): Promise<ReleaseResult> {
  const result: ReleaseResult = { deleted: 0, kept: 0, notDeleted: 0, unavailable: 0 };
  if (outcome.status !== 'saved') {
    return result;
  }
  for (const name of outcome.removedFiles) {
    try {
      const store = (deps.photoStore ?? getPhotoStore)();
      const answer = await store.deleteIfUnreferenced(name, () => discardStagedPhotoByName(fs, name));
      result[answer.status] += 1;
    } catch {
      result.notDeleted += 1;
    }
  }
  return result;
}
