import { isValidCapturedAt, PHOTO_FILE_NAME_PATTERN, PHOTO_ID_PATTERN } from '../camera/photoNames';

/**
 * Types and rules shared by every DraftStore and PhotoStore implementation (DB-2).
 *
 * A draft is one observation in progress, saved on the phone. It is keyed by the capture session id (a random UUID). Its
 * photos are rows that point at files by FILE NAME only (never bytes, never an absolute path). The saved session is an
 * opaque, versioned JSON string here: the stores neither read nor change it, so the capture rules stay in the reducer.
 *
 * Nothing in these types holds a minimum or maximum photo count: that rule is read when needed (`photoRequirementFor`), so
 * a contract change needs no migration.
 */

/** Bump when the saved session JSON changes shape. A draft with a NEWER version is listed as unreadable and kept. */
export const DRAFT_SESSION_VERSION = 1;

export type CaptureMode = 'normal' | 'specialized';
export type PhotoFileState = 'present' | 'missing';

export interface PersistedPhoto {
  id: string;
  /** 1, 2, 3 ... with no gap inside one draft. */
  position: number;
  /** The file name inside the workspace photo folder, for example `ph_abc_def.jpg`. */
  fileName: string;
  sizeBytes: number;
  width: number;
  height: number;
  mime: string;
  /** Epoch milliseconds. */
  capturedAt: number;
  orientation: number | null;
  qualityJson: string | null;
  manualCheckJson: string | null;
  fileState: PhotoFileState;
  /** Computed before submit (DB-3); NULL until then. */
  sha256: string | null;
  thumbName: string | null;
}

export type NewPhoto = Omit<PersistedPhoto, 'position'>;

export interface PersistedDraft {
  /** The capture session id: a random UUID. */
  id: string;
  step: string;
  captureMode: CaptureMode;
  assignmentId: string | null;
  /** The saved session, opaque to the stores. */
  sessionJson: string;
  sessionVersion: number;
  createdAt: number;
  updatedAt: number;
  /** The whole photo set of the draft, in order. A save replaces the stored set with this one. */
  photos: readonly PersistedPhoto[];
}

export interface DraftSummary {
  id: string;
  step: string;
  assignmentId: string | null;
  createdAt: number;
  updatedAt: number;
  photoCount: number;
}

/**
 * The outcome of a write. Four values, never collapsed:
 * - saved: committed (`removedFiles` lists files no row references any more; the CALLER deletes them, through
 *   `PhotoStore.deleteIfUnreferenced`, only after the commit);
 * - unavailable: no database (release build, locked workspace, no workspace). Nothing was written;
 * - storageFull: the disk is full. The transaction rolled back, so the old state is intact;
 * - failed: anything else (an invalid draft, a constraint, an I/O error). Nothing was written.
 */
export type WriteOutcome =
  | { status: 'saved'; removedFiles: readonly string[] }
  | { status: 'unavailable' }
  | { status: 'storageFull' }
  | { status: 'failed' };

export type ReadOutcome<T> = { status: 'ok'; value: T } | { status: 'unavailable' } | { status: 'failed' };

export type LoadOutcome =
  | { status: 'found'; draft: PersistedDraft }
  | { status: 'notFound' }
  /** The row exists but cannot be used (a newer session version or damaged JSON). It is KEPT. */
  | { status: 'unreadable'; reason: 'NEWER_VERSION' | 'DAMAGED' }
  | { status: 'unavailable' }
  | { status: 'failed' };

export type ListOutcome =
  | { status: 'loaded'; drafts: readonly DraftSummary[]; unreadable: readonly string[] }
  | { status: 'unavailable' }
  | { status: 'failed' };

export type RemovePhotoOutcome =
  | { status: 'saved'; fileName: string }
  | { status: 'notFound' }
  | { status: 'unavailable' }
  | { status: 'storageFull' }
  | { status: 'failed' };

/**
 * `kept`: a row still references the file, so it was NOT touched. `deleted`: no row referenced it and the delete ran and
 * confirmed. `notDeleted`: no row referenced it but the delete did not confirm (the file may remain: an orphan).
 * `unavailable`: the database could not answer, so NOTHING was deleted (rule R2).
 */
export type DeleteOutcome = { status: 'deleted' } | { status: 'kept' } | { status: 'notDeleted' } | { status: 'unavailable' };

export interface DraftStore {
  /** Writes the draft row and replaces its photo set in ONE transaction. */
  save(draft: PersistedDraft): Promise<WriteOutcome>;
  load(id: string): Promise<LoadOutcome>;
  list(): Promise<ListOutcome>;
  /** Removes the draft and its photo rows in ONE transaction (row first; the caller deletes files afterwards). Idempotent. */
  discard(id: string): Promise<WriteOutcome>;
}

export interface PhotoStore {
  /** Appends a photo at the next position of an existing draft. */
  add(draftId: string, photo: NewPhoto): Promise<WriteOutcome>;
  /** Removes a photo row and renumbers the rest 1..n in the same transaction. */
  remove(photoId: string): Promise<RemovePhotoOutcome>;
  markMissing(photoId: string): Promise<WriteOutcome>;
  listForDraft(draftId: string): Promise<ReadOutcome<readonly PersistedPhoto[]>>;
  /** Every file name any photo row references (all drafts). */
  referencedFiles(): Promise<ReadOutcome<readonly string[]>>;
  /**
   * THE cleanup choke point (rule R1): inside the database queue, checks that no row references `fileName` and only then
   * runs `deleteFile`. Never throws; a `deleteFile` that throws counts as not deleted.
   */
  deleteIfUnreferenced(fileName: string, deleteFile: () => Promise<boolean>): Promise<DeleteOutcome>;
}

export const PHOTO_FILE_NAME = PHOTO_FILE_NAME_PATTERN;
const ID = /^[A-Za-z0-9-]{8,64}$/;
/** A photo id is whatever the capture pipeline made (`ph_<time>_<random>`), so underscores are allowed. */
const PHOTO_ID = PHOTO_ID_PATTERN;
const MAX_SESSION_JSON = 1_000_000;

const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);

/** Why a photo is not acceptable, or null. */
export function photoProblem(photo: PersistedPhoto | NewPhoto): string | null {
  if (typeof photo.id !== 'string' || !PHOTO_ID.test(photo.id)) return 'photo id';
  if (typeof photo.fileName !== 'string' || !PHOTO_FILE_NAME.test(photo.fileName)) return 'file name';
  if (!isInt(photo.sizeBytes) || photo.sizeBytes < 0) return 'size';
  if (!isInt(photo.width) || photo.width < 0 || !isInt(photo.height) || photo.height < 0) return 'dimensions';
  if (typeof photo.mime !== 'string' || photo.mime === '') return 'mime';
  if (!isValidCapturedAt(photo.capturedAt)) return 'capturedAt';
  if (photo.orientation !== null && !isInt(photo.orientation)) return 'orientation';
  if (photo.fileState !== 'present' && photo.fileState !== 'missing') return 'file state';
  for (const text of [photo.qualityJson, photo.manualCheckJson, photo.sha256, photo.thumbName]) {
    if (text !== null && typeof text !== 'string') return 'text field';
  }
  return null;
}

/** Why a draft is not acceptable to save (a programming or data error), or null. */
export function draftProblem(draft: PersistedDraft): string | null {
  if (typeof draft?.id !== 'string' || !ID.test(draft.id)) return 'id';
  if (typeof draft.step !== 'string' || draft.step === '' || draft.step.length > 40) return 'step';
  if (draft.captureMode !== 'normal' && draft.captureMode !== 'specialized') return 'capture mode';
  if (draft.assignmentId !== null && (typeof draft.assignmentId !== 'string' || draft.assignmentId === '' || draft.assignmentId.length > 128)) {
    return 'assignment id';
  }
  if (typeof draft.sessionJson !== 'string' || draft.sessionJson.length > MAX_SESSION_JSON) return 'session json';
  if (!isInt(draft.sessionVersion) || draft.sessionVersion < 1) return 'session version';
  if (!isInt(draft.createdAt) || draft.createdAt < 0 || !isInt(draft.updatedAt) || draft.updatedAt < draft.createdAt) return 'times';
  if (!Array.isArray(draft.photos)) return 'photos';
  const ids = new Set<string>();
  const files = new Set<string>();
  for (let index = 0; index < draft.photos.length; index++) {
    const photo = draft.photos[index];
    const problem = photoProblem(photo);
    if (problem) return `photo ${index + 1}: ${problem}`;
    if (photo.position !== index + 1) return `photo ${index + 1}: position`;
    if (ids.has(photo.id) || files.has(photo.fileName)) return `photo ${index + 1}: duplicate`;
    ids.add(photo.id);
    files.add(photo.fileName);
  }
  return null;
}
