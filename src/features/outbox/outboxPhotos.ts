import { loadCameraFs } from '../../services/camera/loadCameraFs';
import type { CameraFs } from '../../services/camera/cameraFs';
import type { NativeLoad } from '../../services/camera/loadCameraNative';
import { releaseRemovedFiles } from '../../services/camera/photoFiles';
import { photoDirectoryName } from '../../services/camera/photoFolder';
import type { LocalDatabase } from '../../services/storage/LocalDatabase';
import type { OutboxEntry } from './outboxTypes';

/**
 * The photo of an outbox entry (slice O4). After the hand-off the photo row belongs to the entry (`observation_id` = entry id).
 *
 * - `warm` finds the file of each entry's photo and keeps its uri for the runner (the operation store reads it synchronously).
 * - `release` is the ONLY removal of an outbox photo (besides an explicit, confirmed discard, which comes with the outbox screen):
 *   after the entry is `done` (a confirmed finalized receipt) it deletes the photo ROW first, and only after that commit the FILE,
 *   through the draft-aware choke point `releaseRemovedFiles`. The entry row stays as local proof (retention sweeps are slice O7).
 *   It is idempotent: with no row there is nothing to do.
 *
 * Draft cleanup and the orphan scan never delete an outbox photo: both ask the photo table (every owner's rows), and this row is
 * still there until `release` removes it. Nothing here throws, logs, or puts a path in a result.
 */
export interface OutboxPhotosDeps {
  getDatabase: () => LocalDatabase | null;
  loadFs?: () => NativeLoad<CameraFs>;
}

export type ReleaseOutcome = 'released' | 'nothing' | 'failed';

export interface OutboxPhotos {
  warm(entries: readonly OutboxEntry[]): Promise<void>;
  /** The file uri of an entry's photo, or null when it is not known (the precheck then reports `file_missing`). */
  resolve(photoId: string): string | null;
  release(entry: Pick<OutboxEntry, 'id' | 'photoId' | 'state'>): Promise<ReleaseOutcome>;
}

export function createOutboxPhotos(deps: OutboxPhotosDeps): OutboxPhotos {
  const uris = new Map<string, string>();
  const loadFs = deps.loadFs ?? loadCameraFs;

  return {
    async warm(entries) {
      try {
        const db = deps.getDatabase();
        const fs = loadFs();
        if (!db || !fs.ok) return;
        const folder = `${fs.value.privateRoot.replace(/\/+$/, '')}/${photoDirectoryName()}`;
        for (const entry of entries) {
          const rows = (await db.execute('SELECT file_name FROM observation_photo WHERE id = ? AND observation_id = ?', [entry.photoId, entry.id])).rows;
          if (rows[0]) uris.set(entry.photoId, `file://${folder}/${String(rows[0].file_name)}`);
        }
      } catch {
        // Unknown uris stay unknown; the send then reports a missing file instead of guessing.
      }
    },

    resolve: photoId => uris.get(photoId) ?? null,

    async release(entry) {
      // Only a finished entry gives up its photo.
      if (entry.state !== 'done') return 'nothing';
      try {
        const db = deps.getDatabase();
        if (!db) return 'failed';
        const name = await db.transaction(async tx => {
          const rows = (await tx.execute('SELECT file_name FROM observation_photo WHERE id = ? AND observation_id = ?', [entry.photoId, entry.id])).rows;
          if (!rows[0]) return null;
          await tx.execute('DELETE FROM observation_photo WHERE id = ? AND observation_id = ?', [entry.photoId, entry.id]);
          return String(rows[0].file_name);
        });
        uris.delete(entry.photoId);
        if (name === null) return 'nothing';
        const fs = loadFs();
        if (!fs.ok) return 'failed'; // the row is gone; the file is an orphan that the start-up scan reports
        const outcome = await releaseRemovedFiles(fs.value, { status: 'saved', removedFiles: [name] });
        return outcome.deleted === 1 ? 'released' : 'failed';
      } catch {
        return 'failed';
      }
    },
  };
}
