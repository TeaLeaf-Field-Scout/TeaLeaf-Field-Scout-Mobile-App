import { DatabaseError } from '../storage/databaseErrors';
import type { DatabaseRow, DatabaseTransaction, LocalDatabase } from '../storage/LocalDatabase';
import { DRAFT_SESSION_VERSION, draftProblem, photoProblem } from './draftTypes';
import type {
  DeleteOutcome,
  DraftStore,
  DraftSummary,
  ListOutcome,
  LoadOutcome,
  NewPhoto,
  PersistedDraft,
  PersistedPhoto,
  PhotoStore,
  ReadOutcome,
  RemovePhotoOutcome,
  WriteOutcome,
} from './draftTypes';

/**
 * DraftStore and PhotoStore on the encrypted workspace database (DB-2).
 *
 * - Every write is ONE transaction through the adapter's serial queue (`LocalDatabase.transaction`), so it is all or
 *   nothing, and a read inside the queue never sees half a write.
 * - It only ever uses `execute` and `transaction`; it never closes or re-opens anything (DB-0 containment).
 * - The database is looked up on every call (`getDatabase`): `null`, a locked workspace and a closed database all answer
 *   "unavailable", and then NOTHING happens, in particular nothing is deleted (rule R2).
 * - A full disk (SQLite code 13) is `storageFull`; the transaction rolled back, so the old state is intact. Any other
 *   failure is `failed`. Nothing is ever thrown to the caller, and no SQL, path or value is put in a result.
 */
const SQLITE_FULL = 13;
/** Positions are parked below this while a set is renumbered, so UNIQUE(draft_id, position) is never violated. */
const PARK = 1000;

type Failure = { status: 'unavailable' } | { status: 'storageFull' } | { status: 'failed' };

function classify(error: unknown): Failure {
  if (error instanceof DatabaseError) {
    if (error.code === 'NOT_OPEN' || error.code === 'LOCKED' || error.code === 'KEY_UNAVAILABLE') {
      return { status: 'unavailable' };
    }
    if (error.sqliteCode !== undefined && error.sqliteCode % 256 === SQLITE_FULL) {
      return { status: 'storageFull' };
    }
  }
  return { status: 'failed' };
}

/** A read cannot fill a disk: anything but "no database" is a plain failure. */
const readFailure = (failure: Failure): { status: 'unavailable' } | { status: 'failed' } =>
  failure.status === 'unavailable' ? failure : { status: 'failed' };

const text = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const num = (value: unknown): number => Number(value);

function photoFromRow(row: DatabaseRow): PersistedPhoto {
  return {
    id: String(row.id),
    position: num(row.position),
    fileName: String(row.file_name),
    sizeBytes: num(row.size_bytes),
    width: num(row.width),
    height: num(row.height),
    mime: String(row.mime),
    capturedAt: num(row.captured_at),
    orientation: row.orientation === null || row.orientation === undefined ? null : num(row.orientation),
    qualityJson: text(row.quality_json),
    manualCheckJson: text(row.manual_check_json),
    fileState: row.file_state === 'missing' ? 'missing' : 'present',
    sha256: text(row.sha256),
    thumbName: text(row.thumb_name),
  };
}

const PHOTO_COLUMNS =
  'id, draft_id, position, file_name, sha256, size_bytes, width, height, mime, captured_at, orientation, quality_json, manual_check_json, file_state, thumb_name';

const photoParams = (draftId: string, photo: PersistedPhoto) => [
  photo.id,
  draftId,
  photo.position,
  photo.fileName,
  photo.sha256,
  photo.sizeBytes,
  photo.width,
  photo.height,
  photo.mime,
  photo.capturedAt,
  photo.orientation,
  photo.qualityJson,
  photo.manualCheckJson,
  photo.fileState,
  photo.thumbName,
];

const INSERT_PHOTO = `INSERT INTO observation_photo(${PHOTO_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
const UPSERT_PHOTO = `${INSERT_PHOTO}
  ON CONFLICT(id) DO UPDATE SET position = excluded.position, file_name = excluded.file_name, sha256 = excluded.sha256,
    size_bytes = excluded.size_bytes, width = excluded.width, height = excluded.height, mime = excluded.mime,
    captured_at = excluded.captured_at, orientation = excluded.orientation, quality_json = excluded.quality_json,
    manual_check_json = excluded.manual_check_json, file_state = excluded.file_state, thumb_name = excluded.thumb_name`;

export class SqlDraftStores {
  constructor(
    private readonly getDatabase: () => LocalDatabase | null,
    private readonly now: () => number = Date.now,
  ) {}

  /** Runs one transaction. Anything that goes wrong becomes a Failure; nothing is thrown. */
  private async tx<T>(work: (tx: DatabaseTransaction) => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; failure: Failure }> {
    const db = this.getDatabase();
    if (!db) {
      return { ok: false, failure: { status: 'unavailable' } };
    }
    try {
      return { ok: true, value: await db.transaction(work) };
    } catch (error) {
      return { ok: false, failure: classify(error) };
    }
  }

  private async rows(sql: string, params: (string | number)[] = []): Promise<{ ok: true; rows: DatabaseRow[] } | { ok: false; failure: Failure }> {
    const db = this.getDatabase();
    if (!db) {
      return { ok: false, failure: { status: 'unavailable' } };
    }
    try {
      return { ok: true, rows: (await db.execute(sql, params)).rows };
    } catch (error) {
      return { ok: false, failure: classify(error) };
    }
  }

  readonly draftStore: DraftStore = {
    save: async (draft: PersistedDraft): Promise<WriteOutcome> => {
      if (draftProblem(draft) !== null) {
        return { status: 'failed' };
      }
      const done = await this.tx(async tx => {
        const before = (await tx.execute('SELECT id, file_name FROM observation_photo WHERE draft_id = ?', [draft.id])).rows;
        await tx.execute(
          `INSERT INTO capture_draft(id, step, capture_mode, assignment_id, session_json, session_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET step = excluded.step, capture_mode = excluded.capture_mode,
             assignment_id = excluded.assignment_id, session_json = excluded.session_json,
             session_version = excluded.session_version, updated_at = excluded.updated_at`,
          [draft.id, draft.step, draft.captureMode, draft.assignmentId, draft.sessionJson, draft.sessionVersion, draft.createdAt, draft.updatedAt],
        );
        const keepIds = new Set(draft.photos.map(p => p.id));
        const keepFiles = new Set(draft.photos.map(p => p.fileName));
        const removedFiles: string[] = [];
        for (const row of before) {
          if (!keepIds.has(String(row.id))) {
            await tx.execute('DELETE FROM observation_photo WHERE id = ?', [String(row.id)]);
          }
          if (!keepFiles.has(String(row.file_name))) {
            removedFiles.push(String(row.file_name));
          }
        }
        // Park the remaining positions out of the way, then write the new order: the unique (draft, position) rule holds throughout.
        await tx.execute('UPDATE observation_photo SET position = -position - ? WHERE draft_id = ?', [PARK, draft.id]);
        for (const photo of draft.photos) {
          await tx.execute(UPSERT_PHOTO, photoParams(draft.id, photo));
        }
        return removedFiles;
      });
      return done.ok ? { status: 'saved', removedFiles: done.value } : done.failure;
    },

    load: async (id: string): Promise<LoadOutcome> => {
      const draft = await this.rows(
        'SELECT id, step, capture_mode, assignment_id, session_json, session_version, created_at, updated_at FROM capture_draft WHERE id = ?',
        [id],
      );
      if (!draft.ok) {
        return readFailure(draft.failure);
      }
      const row = draft.rows[0];
      if (!row) {
        return { status: 'notFound' };
      }
      if (num(row.session_version) > DRAFT_SESSION_VERSION) {
        return { status: 'unreadable', reason: 'NEWER_VERSION' };
      }
      try {
        JSON.parse(String(row.session_json));
      } catch {
        return { status: 'unreadable', reason: 'DAMAGED' };
      }
      const photos = await this.rows(`SELECT ${PHOTO_COLUMNS} FROM observation_photo WHERE draft_id = ? ORDER BY position`, [id]);
      if (!photos.ok) {
        return readFailure(photos.failure);
      }
      // A photo row that is not a plain photo (a path in the name, a bad time, ...) makes the draft unreadable: it is KEPT and
      // reported, and nothing is built from it (the follow-up security review).
      if (photos.rows.some(photoRow => photoProblem(photoFromRow(photoRow)) !== null)) {
        return { status: 'unreadable', reason: 'DAMAGED' };
      }
      return {
        status: 'found',
        draft: {
          id: String(row.id),
          step: String(row.step),
          captureMode: row.capture_mode === 'normal' ? 'normal' : 'specialized',
          assignmentId: text(row.assignment_id),
          sessionJson: String(row.session_json),
          sessionVersion: num(row.session_version),
          createdAt: num(row.created_at),
          updatedAt: num(row.updated_at),
          photos: photos.rows.map(photoFromRow),
        },
      };
    },

    list: async (): Promise<ListOutcome> => {
      const out = await this.rows(
        `SELECT d.id, d.step, d.assignment_id, d.created_at, d.updated_at,
                (d.session_version > ${DRAFT_SESSION_VERSION} OR json_valid(d.session_json) = 0) AS unreadable,
                (SELECT count(*) FROM observation_photo p WHERE p.draft_id = d.id) AS photo_count
           FROM capture_draft d ORDER BY d.updated_at DESC, d.id`,
      );
      if (!out.ok) {
        return readFailure(out.failure);
      }
      const drafts: DraftSummary[] = [];
      const unreadable: string[] = [];
      for (const row of out.rows) {
        if (num(row.unreadable) === 1) {
          unreadable.push(String(row.id));
        } else {
          drafts.push({
            id: String(row.id),
            step: String(row.step),
            assignmentId: text(row.assignment_id),
            createdAt: num(row.created_at),
            updatedAt: num(row.updated_at),
            photoCount: num(row.photo_count),
          });
        }
      }
      return { status: 'loaded', drafts, unreadable };
    },

    discard: async (id: string): Promise<WriteOutcome> => {
      const done = await this.tx(async tx => {
        const files = (await tx.execute('SELECT file_name FROM observation_photo WHERE draft_id = ? ORDER BY position', [id])).rows.map(r => String(r.file_name));
        // Photo rows first (there is no cascade), then the draft row: one transaction.
        await tx.execute('DELETE FROM observation_photo WHERE draft_id = ?', [id]);
        await tx.execute('DELETE FROM capture_draft WHERE id = ?', [id]);
        return files;
      });
      return done.ok ? { status: 'saved', removedFiles: done.value } : done.failure;
    },
  };

  readonly photoStore: PhotoStore = {
    add: async (draftId: string, photo: NewPhoto): Promise<WriteOutcome> => {
      if (photoProblem(photo) !== null) {
        return { status: 'failed' };
      }
      const done = await this.tx(async tx => {
        const draft = (await tx.execute('SELECT 1 AS present FROM capture_draft WHERE id = ?', [draftId])).rows;
        if (draft.length === 0) {
          throw new DatabaseError('QUERY_FAILED', 'The draft does not exist.');
        }
        const count = num((await tx.execute('SELECT count(*) AS n FROM observation_photo WHERE draft_id = ?', [draftId])).rows[0]?.n);
        await tx.execute(INSERT_PHOTO, photoParams(draftId, { ...photo, position: count + 1 }));
        await tx.execute('UPDATE capture_draft SET updated_at = ? WHERE id = ?', [this.now(), draftId]);
      });
      return done.ok ? { status: 'saved', removedFiles: [] } : done.failure;
    },

    remove: async (photoId: string): Promise<RemovePhotoOutcome> => {
      const done = await this.tx(async tx => {
        const row = (await tx.execute('SELECT draft_id, position, file_name FROM observation_photo WHERE id = ?', [photoId])).rows[0];
        if (!row) {
          return null;
        }
        const draftId = text(row.draft_id);
        await tx.execute('DELETE FROM observation_photo WHERE id = ?', [photoId]);
        if (draftId !== null) {
          // Renumber the photos after the removed one: park them, then bring them back one place lower.
          await tx.execute('UPDATE observation_photo SET position = -position - ? WHERE draft_id = ? AND position > ?', [PARK, draftId, num(row.position)]);
          await tx.execute('UPDATE observation_photo SET position = -position - ? WHERE draft_id = ? AND position < ?', [PARK + 1, draftId, -PARK]);
          await tx.execute('UPDATE capture_draft SET updated_at = ? WHERE id = ?', [this.now(), draftId]);
        }
        return String(row.file_name);
      });
      if (!done.ok) {
        return done.failure;
      }
      return done.value === null ? { status: 'notFound' } : { status: 'saved', fileName: done.value };
    },

    markMissing: async (photoId: string): Promise<WriteOutcome> => {
      const done = await this.tx(async tx => {
        const changed = (await tx.execute("UPDATE observation_photo SET file_state = 'missing' WHERE id = ?", [photoId])).rowsAffected;
        if (changed === 0) {
          throw new DatabaseError('QUERY_FAILED', 'No such photo.');
        }
      });
      return done.ok ? { status: 'saved', removedFiles: [] } : done.failure;
    },

    listForDraft: async (draftId: string): Promise<ReadOutcome<readonly PersistedPhoto[]>> => {
      const out = await this.rows(`SELECT ${PHOTO_COLUMNS} FROM observation_photo WHERE draft_id = ? ORDER BY position`, [draftId]);
      return out.ok ? { status: 'ok', value: out.rows.map(photoFromRow) } : readFailure(out.failure);
    },

    referencedFiles: async (): Promise<ReadOutcome<readonly string[]>> => {
      const out = await this.rows('SELECT file_name FROM observation_photo ORDER BY file_name');
      return out.ok ? { status: 'ok', value: out.rows.map(r => String(r.file_name)) } : readFailure(out.failure);
    },

    /** The cleanup choke point (R1): the check and the delete run inside ONE transaction, in the database queue. */
    deleteIfUnreferenced: async (fileName: string, deleteFile: () => Promise<boolean>): Promise<DeleteOutcome> => {
      const done = await this.tx(async tx => {
        const referenced = num((await tx.execute('SELECT count(*) AS n FROM observation_photo WHERE file_name = ?', [fileName])).rows[0]?.n);
        if (referenced > 0) {
          return 'kept' as const;
        }
        try {
          return (await deleteFile()) ? ('deleted' as const) : ('notDeleted' as const);
        } catch {
          return 'notDeleted' as const;
        }
      });
      // If the database could not answer, the delete never ran (R2). Any failure reads as "unavailable".
      return done.ok ? { status: done.value } : { status: 'unavailable' };
    },
  };
}
