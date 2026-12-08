import type { FlashMode } from '../../features/observations/camera/cameraSettings';
import type { CameraFs } from './cameraFs';
import { buildPhotoMetadata } from './photoMetadata';
import { LEGACY_PHOTO_DIRECTORY, photoDirectoryName } from './photoFolder';
import { isSafePhotoId, PHOTO_FILE_NAME_PATTERN } from './photoNames';
import type { CapturedPhotoSource, StagedPhotoMetadata } from './photoMetadata';

/**
 * Photo staging (Camera module, phase C5.2). Moves a VALIDATED temporary photo into the app-private
 * photo directory (`<private root>/photos/<workspace_id>/` when a workspace is open, otherwise the legacy
 * `<private root>/photos/staging/`; see `photoFolder.ts`) and answers its public metadata, with a `file://` URI.
 *
 * - The absolute path stays in this file: callers get the URI and the metadata only.
 * - A photo is reported staged ONLY after the move succeeded and the destination was re-checked.
 * - It never overwrites: the destination name is checked free first, and a taken name is retried
 *   with a new id (a bounded number of times).
 * - Every failure path removes what it created (best effort) and reports whether the temporary file
 *   is gone, so the caller (the capture pipeline) knows whether anything is left behind.
 * - It never throws. Validation (`photoValidation`) happens BEFORE this; the size passed in is the
 *   validated size.
 *
 * Deleting staged photos later (user deletion, orphans) is a separate policy. Since DB-2 EVERY such deletion goes through
 * `photoFiles.deleteStagedPhotoFile` (draft-aware: a file a saved draft still references is never deleted). The only
 * delete left in this file besides the two low-level functions below (which only `photoFiles.ts` may call) is the
 * rollback of the file `stagePhoto` itself just created, which no row can reference yet.
 */
/** The LEGACY folder. New photos go to `photoDirectoryName()`; files already here stay and are only reported. */
export const STAGING_DIRECTORY = LEGACY_PHOTO_DIRECTORY;
export const MAX_NAME_ATTEMPTS = 5;

/** Photo ids become file names, so they are restricted to characters that are safe in a path. */
export const STAGED_NAME = PHOTO_FILE_NAME_PATTERN;

export interface StagingDeps {
  fs: CameraFs;
  /** Produces a fresh photo id; called again when a name is taken. */
  newId: () => string;
  /** Milliseconds since the epoch. */
  now: () => number;
}

export interface StagePhotoInput {
  source: CapturedPhotoSource;
  /** The size validated by `validatePhotoFile`. */
  sizeBytes: number;
  flash: FlashMode;
}

export type StagingFailure =
  | 'storageUnavailable' // the staging directory could not be prepared
  | 'invalidId' // the id generator produced an unsafe id
  | 'nameCollision' // every attempted name was already taken
  | 'moveFailed' // the file could not be moved
  | 'verifyFailed'; // after the move the destination was missing or the wrong size

export type StagePhotoResult =
  | { ok: true; photo: StagedPhotoMetadata }
  | {
      ok: false;
      reason: StagingFailure;
      /** True when the temporary file no longer exists (moved or deleted); false when it may remain. */
      tempRemoved: boolean;
    };

function stagingDirectory(fs: CameraFs): string {
  return `${fs.privateRoot.replace(/\/+$/, '')}/${photoDirectoryName()}`;
}

const toFileUri = (path: string): string => `file://${path}`;

/** Best effort delete that reports whether the file is gone afterwards. Never throws. */
async function removeFile(fs: CameraFs, path: string): Promise<boolean> {
  try {
    if (!(await fs.exists(path))) {
      return true;
    }
    await fs.unlink(path);
    return !(await fs.exists(path));
  } catch {
    return false;
  }
}

export async function stagePhoto(deps: StagingDeps, input: StagePhotoInput): Promise<StagePhotoResult> {
  const { fs } = deps;
  const tempPath = input.source.filePath;
  const fail = async (reason: StagingFailure, destination?: string): Promise<StagePhotoResult> => {
    // The destination is only ever a name this call verified FREE, so removing it cannot touch another photo.
    if (destination !== undefined) {
      await removeFile(fs, destination);
    }
    return { ok: false, reason, tempRemoved: await removeFile(fs, tempPath) };
  };

  try {
    const directory = stagingDirectory(fs);
    try {
      await fs.mkdir(directory);
    } catch {
      return fail('storageUnavailable');
    }

    let id = '';
    let destination = '';
    for (let attempt = 0; attempt < MAX_NAME_ATTEMPTS; attempt += 1) {
      const candidate = deps.newId();
      if (!isSafePhotoId(candidate)) {
        return fail('invalidId');
      }
      const path = `${directory}/${candidate}.jpg`;
      if (!(await fs.exists(path))) {
        id = candidate;
        destination = path;
        break;
      }
    }
    if (destination === '') {
      return fail('nameCollision');
    }

    try {
      await fs.moveFile(tempPath, destination);
    } catch {
      return fail('moveFailed', destination);
    }

    let verified = false;
    try {
      verified = (await fs.exists(destination)) && (await fs.size(destination)) === input.sizeBytes;
    } catch {
      verified = false;
    }
    if (!verified) {
      return fail('verifyFailed', destination);
    }

    // A move is a rename, or a copy then delete: make sure no temporary copy is left behind.
    await removeFile(fs, tempPath);

    return {
      ok: true,
      photo: buildPhotoMetadata({
        id,
        uri: toFileUri(destination),
        source: input.source,
        sizeBytes: input.sizeBytes,
        capturedAtMs: deps.now(),
        flash: input.flash,
      }),
    };
  } catch {
    // Anything unexpected (a failing clock, a faulty adapter): fail closed and clean up.
    return { ok: false, reason: 'storageUnavailable', tempRemoved: await removeFile(fs, tempPath) };
  }
}

/**
 * Removes a photo this module staged, by its `file://` URI (the pipeline's rollback). It refuses anything
 * that is not a photo file directly inside `photos/staging/`, so it can never delete another path.
 * Returns true when the file is gone afterwards.
 */
export async function discardStagedPhoto(fs: CameraFs, uri: string): Promise<boolean> {
  const name = stagedNameFromUri(fs, uri);
  return name === null ? false : removeFile(fs, `${stagingDirectory(fs)}/${name}`);
}

/** The file name of a staged photo given its `file://` uri, or null when the uri is not a photo file directly in the staging folder. */
export function stagedNameFromUri(fs: CameraFs, uri: string): string | null {
  const prefix = `${toFileUri(stagingDirectory(fs))}/`;
  if (typeof uri !== 'string' || !uri.startsWith(prefix)) {
    return null;
  }
  const name = uri.slice(prefix.length);
  return STAGED_NAME.test(name) ? name : null;
}

/** Same as `discardStagedPhoto`, for a file NAME (what a photo row stores). Refuses anything that is not a staged photo name. */
export async function discardStagedPhotoByName(fs: CameraFs, name: string): Promise<boolean> {
  return typeof name === 'string' && STAGED_NAME.test(name) ? removeFile(fs, `${stagingDirectory(fs)}/${name}`) : false;
}
