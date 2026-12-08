import type { CameraFs } from './cameraFs';
import { loadCameraFs } from './loadCameraFs';
import type { NativeLoad } from './loadCameraNative';
import { hasPhotoMetadata, removePhotoMetadata } from './photoMetadataStore';
import { deleteStagedPhotoFile } from './photoFiles';

/**
 * Photo cleanup (Camera module, phase C6.6): removes what a captured photo leaves behind (its metadata record and its
 * staged file) when the photo is removed, replaced by a retake, or its observation session is discarded.
 *
 * POLICY (decision D6, approved for C6.6): IMMEDIATE, BEST-EFFORT deletion while nothing is persisted. DB-2 makes it
 * DRAFT-AWARE through `photoFiles.deleteStagedPhotoFile`: with the persistence flag OFF a file is deleted at once, as
 * before; with it ON a file that a saved draft references is never deleted, and if the database cannot answer nothing is
 * deleted (rules R1, R2, R5; design 3.12). There is no grace period and no retry queue.
 *
 * WHAT IT NEVER DOES
 * - It never throws: every failure is a field of a typed result.
 * - It never deletes outside the staging folder: file deletion goes through `photoFiles.deleteStagedPhotoFile`, which
 *   refuses any uri that is not a photo file directly inside `photos/staging/`.
 * - It never touches the observation session (that is the caller's job; this file knows nothing of sessions).
 * - It does not sweep the staging folder at start-up (deferred to C8).
 *
 * LIMITATIONS (orphans). Deletion is best-effort, so a file can stay behind when the file system refuses the delete,
 * when the file system cannot be loaded, or when the app is killed mid-cleanup. Such a file is an orphan: it is
 * unreachable (nothing references it), it is not retried, and only the C8 cleanup policy will remove it. The same is
 * true of every staged file from an earlier run of the app (the session and the metadata live in memory only).
 */
export interface PhotoRef {
  id: string;
  /** The `file://` uri the session holds. Only a uri inside the staging folder is ever deleted. */
  uri: string;
}

export interface PhotoCleanupDeps {
  /** The file system. Default: the lazy RNFS loader. */
  loadFs?: () => NativeLoad<CameraFs>;
}

/**
 * What cleaning one photo achieved.
 * - `metadataRemoved`: the metadata record is GONE afterwards (true also when there never was one: removal is idempotent).
 * - `fileRemoved`: the staged file is confirmed gone. FALSE means "not confirmed": the delete failed, the file system
 *   was unavailable, or the uri is not a staged photo (a refused path is never deleted).
 */
export interface PhotoArtifactsCleanup {
  metadataRemoved: boolean;
  fileRemoved: boolean;
}

/** Removes one photo's metadata, then its staged file. Idempotent and safe to repeat. Never throws. */
export async function cleanupPhotoArtifacts(photo: PhotoRef, deps: PhotoCleanupDeps = {}): Promise<PhotoArtifactsCleanup> {
  let metadataRemoved = false;
  try {
    removePhotoMetadata(photo.id);
    metadataRemoved = !hasPhotoMetadata(photo.id);
  } catch {
    metadataRemoved = false;
  }
  let fileRemoved = false;
  try {
    const loaded = (deps.loadFs ?? loadCameraFs)();
    fileRemoved = loaded.ok ? await deleteStagedPhotoFile(loaded.value, photo.uri) : false;
  } catch {
    fileRemoved = false;
  }
  return { metadataRemoved, fileRemoved };
}

/** What cleaning every photo of one session achieved. */
export interface SessionPhotosCleanup {
  photos: number;
  metadataRemoved: number;
  filesRemoved: number;
  /** Files not confirmed gone: possible orphans (see the limitations above). */
  filesNotRemoved: number;
}

/** Cleans the given photos one after the other. Idempotent. Never throws. */
export async function cleanupSessionPhotos(photos: readonly PhotoRef[], deps: PhotoCleanupDeps = {}): Promise<SessionPhotosCleanup> {
  const total: SessionPhotosCleanup = { photos: photos.length, metadataRemoved: 0, filesRemoved: 0, filesNotRemoved: 0 };
  for (const photo of photos) {
    const result = await cleanupPhotoArtifacts(photo, deps);
    if (result.metadataRemoved) total.metadataRemoved += 1;
    if (result.fileRemoved) total.filesRemoved += 1;
    else total.filesNotRemoved += 1;
  }
  return total;
}

// ---------------------------------------------------------------------------------------------------------------------
// Discard / reset cleanup
// ---------------------------------------------------------------------------------------------------------------------

/** The photos of the observation session that is active, as the watcher sees it. `sessionId` is null when none is. */
export interface SessionPhotoSnapshot {
  sessionId: string | null;
  photos: readonly PhotoRef[];
}

export interface SessionCleanupWatcherDeps {
  /** Subscribes to EVERY change of the observation session store; returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
  /** Reads the active session's photos right now. */
  snapshot: () => SessionPhotoSnapshot;
  /** Cleans the photos of a session that ended. Default: `cleanupSessionPhotos`. */
  cleanup?: (photos: readonly PhotoRef[]) => unknown;
}

export interface SessionCleanupWatcher {
  /** Starts watching (idempotent). It takes a snapshot first, so photos that already exist are covered. */
  start(): void;
  stop(): void;
  isRunning(): boolean;
  /** Resolves when every cleanup this watcher has started so far has finished (sign-out waits for it before it locks the workspace). Never rejects. */
  settled(): Promise<void>;
}

/**
 * Cleans up a session's photos when that session ENDS (discarded or reset), whichever code path ended it.
 *
 * HOW IT GETS THE PHOTOS. The store only keeps its current state: after a discard the photos are already gone from it,
 * and listeners are told nothing about the previous state. But the store notifies listeners synchronously after EVERY
 * accepted change. So this watcher keeps a snapshot of the active session's photos, refreshed on every notification;
 * when a notification shows that the session it holds is no longer the active one, the snapshot it took one change
 * earlier IS the list of that session's photos from before it ended. The cleanup runs on that list only, so a
 * replacement session (a different id) is never touched, and a repeated notification cannot clean anything twice.
 *
 * It never throws into the store: a listener that threw would stop the other listeners and surface in the code that
 * discarded the session. Cleanup runs asynchronously and its failures are swallowed (best-effort, documented above).
 */
export function createSessionPhotoCleanupWatcher(deps: SessionCleanupWatcherDeps): SessionCleanupWatcher {
  let unsubscribe: (() => void) | null = null;
  let last: SessionPhotoSnapshot = { sessionId: null, photos: [] };
  const running = new Set<Promise<unknown>>();

  const runCleanup = (photos: readonly PhotoRef[]) => {
    const job: Promise<unknown> = Promise.resolve()
      .then(() => (deps.cleanup ?? ((list: readonly PhotoRef[]) => cleanupSessionPhotos(list)))(photos))
      .catch(() => undefined)
      .then(() => {
        running.delete(job);
      });
    running.add(job);
  };

  const onChange = () => {
    try {
      const next = deps.snapshot();
      const ended = last.sessionId !== null && next.sessionId !== last.sessionId;
      const endedPhotos = ended ? last.photos : [];
      last = next;
      if (endedPhotos.length > 0) {
        runCleanup(endedPhotos);
      }
    } catch {
      // never let a cleanup problem reach the session store
    }
  };

  return {
    start() {
      if (unsubscribe !== null) {
        return;
      }
      try {
        last = deps.snapshot();
        unsubscribe = deps.subscribe(onChange);
      } catch {
        unsubscribe = null;
      }
    },
    stop() {
      unsubscribe?.();
      unsubscribe = null;
    },
    isRunning: () => unsubscribe !== null,
    settled: async () => {
      while (running.size > 0) {
        await Promise.all([...running]);
      }
    },
  };
}
