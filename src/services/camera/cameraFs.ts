/**
 * File-system contract for the camera module (Camera module, phase C5.1). Types only: no native import,
 * so validation, staging and the capture pipeline stay testable with a fake. The real implementation is
 * wrapped over RNFS by `loadCameraFs.ts` (lazy, never throws at start-up).
 *
 * Paths are plain filesystem paths (no `file://`); the capture library and RNFS both use that form.
 * Absolute paths stay inside the camera services: nothing here is meant to be persisted.
 */
export interface FsLike {
  /** Whether a file or directory exists at the path. */
  exists(path: string): Promise<boolean>;
  /** The size in bytes; rejects when the file does not exist. */
  size(path: string): Promise<number>;
  /** Reads `length` bytes from `position`, returned base64 encoded; rejects when the file cannot be read. */
  readBase64(path: string, length: number, position: number): Promise<string>;
  /** Creates the directory and its parents (nothing happens when it already exists). */
  mkdir(path: string): Promise<void>;
  /** Moves a file (rename, or copy and delete). The destination must not exist. */
  moveFile(from: string, to: string): Promise<void>;
  /** Deletes a file; rejects when it cannot. */
  unlink(path: string): Promise<void>;
}

/** The file system plus the app-private root the camera module stores into (`photos/staging` goes under it). */
export interface CameraFs extends FsLike {
  /** The app-private files directory (RNFS `DocumentDirectoryPath`). */
  readonly privateRoot: string;
  /**
   * OPTIONAL read-only SHA-256 of a file (RNFS `hash(path, 'sha256')`), as lowercase hex. Added for the P0 manifest (slice 3). It is
   * UNVERIFIED on a device; when it is missing or rejects, the caller reports `hash_unavailable`. No JS hashing exists as a fallback.
   */
  sha256?(path: string): Promise<string>;
}
